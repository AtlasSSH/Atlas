use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, RwLock};
use std::time::Duration;

use regex::Regex;

use axum::{
    extract::{Query, State},
    response::{
        sse::{Event, KeepAlive, Sse},
        IntoResponse,
    },
    routing::{get, post},
    Json, Router,
};
use axum::http::StatusCode;
use futures::stream::{self, Stream};
use serde::Deserialize;
use serde_json::{json, Value};
use std::pin::Pin;
use std::task::{Context, Poll};
use tokio::sync::{mpsc, Mutex};
use tokio_stream::wrappers::ReceiverStream;
use tokio_stream::StreamExt;

use crate::infrastructure::mcp::consent::ConsentManager;
use crate::infrastructure::mcp::protocol::*;
use crate::infrastructure::mcp::tools;
use crate::state::SessionManager;
use sqlx::SqlitePool;
use tauri::AppHandle;

pub struct McpServerState {
    pub app: AppHandle,
    pub session_manager: Arc<SessionManager>,
    pub consent_manager: Arc<ConsentManager>,
    pub sessions: Mutex<HashMap<String, mpsc::Sender<String>>>,
    pub session_locks: Mutex<HashMap<String, Arc<Mutex<()>>>>,
    pub pool: SqlitePool,
    pub yolo_mode: Arc<AtomicBool>,
    pub command_allowlist: Arc<RwLock<Vec<Regex>>>,
}

#[derive(Deserialize)]
pub struct MessageQuery {
    session_id: String,
}

pub fn create_router(state: Arc<McpServerState>) -> Router {
    Router::new()
        .route("/sse", get(sse_handler))
        .route("/messages", post(message_handler))
        .with_state(state)
}

async fn sse_handler(
    State(state): State<Arc<McpServerState>>,
) -> Sse<impl Stream<Item = Result<Event, std::io::Error>>> {
    let session_id = uuid::Uuid::new_v4().to_string();
    let (tx, rx) = mpsc::channel::<String>(32);

    state.sessions.lock().await.insert(session_id.clone(), tx);

    let endpoint = format!("/messages?session_id={}", session_id);

    let init_stream = stream::once(async move {
        Ok::<Event, std::io::Error>(
            Event::default()
                .event("endpoint")
                .data(endpoint)
        )
    });

    let keepalive_stream = stream::unfold((), |()| async move {
        tokio::time::sleep(Duration::from_secs(15)).await;
        Some((Ok::<Event, std::io::Error>(Event::default().comment("keepalive")), ()))
    });

    let msg_stream = ReceiverStream::new(rx).map(|msg| {
        Ok::<Event, std::io::Error>(
            Event::default()
                .event("message")
                .data(msg)
        )
    });

    let combined = init_stream.chain(keepalive_stream.merge(msg_stream));

    let combined_with_cleanup = SessionCleanupStream {
        inner: combined,
        session_id: session_id.clone(),
        state: state.clone(),
    };

    Sse::new(combined_with_cleanup).keep_alive(KeepAlive::default())
}

async fn message_handler(
    State(state): State<Arc<McpServerState>>,
    Query(query): Query<MessageQuery>,
    Json(request): Json<JsonRpcRequest>,
) -> impl IntoResponse {
    let response = handle_request(&state, &request).await;

    // Only send a response via the SSE channel for requests, not notifications.
    // JSON-RPC 2.0: notifications (no id) must not receive a response.
    if request.id.is_some() {
        let json = serde_json::to_string(&response).unwrap_or_else(|_| {
            serde_json::to_string(&JsonRpcResponse::error(
                request.id.clone(),
                INTERNAL_ERROR,
                "Failed to serialize response",
            ))
            .unwrap()
        });

        if let Some(tx) = state.sessions.lock().await.get(&query.session_id) {
            let _ = tx.send(json).await;
        }
    }

    // Spec: POST responses must have an empty body (202 Accepted).
    // The actual response flows through the SSE message channel.
    StatusCode::ACCEPTED
}

struct SessionCleanupStream<S> {
    inner: S,
    session_id: String,
    state: Arc<McpServerState>,
}

impl<S: Stream> Stream for SessionCleanupStream<S> {
    type Item = <S as Stream>::Item;

    fn poll_next(self: Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<Option<Self::Item>> {
        let inner = unsafe { self.map_unchecked_mut(|this| &mut this.inner) };
        inner.poll_next(cx)
    }
}

impl<S> Drop for SessionCleanupStream<S> {
    fn drop(&mut self) {
        if let Ok(mut sessions) = self.state.sessions.try_lock() {
            sessions.remove(&self.session_id);
            tracing::info!("Cleaned up MCP SSE session: {}", self.session_id);
        }
    }
}

async fn handle_request(
    state: &McpServerState,
    request: &JsonRpcRequest,
) -> JsonRpcResponse {
    match request.method.as_str() {
        "initialize" => {
            let result = InitializeResult {
                protocol_version: "2024-11-05".to_string(),
                capabilities: ServerCapabilities {
                    tools: ToolsCapability { list_changed: false },
                },
                server_info: ServerInfo {
                    name: "atlas-mcp".to_string(),
                    version: "0.1.0".to_string(),
                },
            };
            let result_val = serde_json::to_value(&result).unwrap_or(Value::Null);
            JsonRpcResponse::success(request.id.clone(), result_val)
        }

        "ping" => {
            JsonRpcResponse::success(request.id.clone(), json!({}))
        }

        "tools/list" => {
            let tools = tools::tool_definitions();
            let result = ToolsListResult { tools };
            let result_val = serde_json::to_value(&result).unwrap_or(Value::Null);
            JsonRpcResponse::success(request.id.clone(), result_val)
        }

        "tools/call" => {
            let params = request.params.as_ref().and_then(|p| p.as_object());
            let tool_name = params
                .and_then(|p| p.get("name"))
                .and_then(|v| v.as_str())
                .unwrap_or("");

            let args = params
                .and_then(|p| p.get("arguments"))
                .cloned()
                .unwrap_or(json!({}));

            if tool_name.is_empty() {
                return JsonRpcResponse::error(
                    request.id.clone(),
                    INVALID_PARAMS,
                    "Missing tool name",
                );
            }

            tracing::info!(tool = %tool_name, "MCP tool call");

            let command_allowlist = state
                .command_allowlist
                .read()
                .map(|allowlist| allowlist.clone())
                .unwrap_or_default();

            let session_id = args
                .get("sessionId")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string());

            if let Some(sid) = session_id {
                let lock = {
                    let mut locks = state.session_locks.lock().await;
                    locks
                        .entry(sid)
                        .or_insert_with(|| Arc::new(Mutex::new(())))
                        .clone()
                };
                let _guard = lock.lock().await;

                let result = tools::handle_tool_call(
                    &state.app,
                    &state.session_manager,
                    &state.consent_manager,
                    &state.pool,
                    state.yolo_mode.load(Ordering::Relaxed),
                    &command_allowlist,
                    tool_name,
                    &args,
                )
                .await;

                let result_val = serde_json::to_value(&result).unwrap_or(Value::Null);
                JsonRpcResponse::success(request.id.clone(), result_val)
            } else {
                let result = tools::handle_tool_call(
                    &state.app,
                    &state.session_manager,
                    &state.consent_manager,
                    &state.pool,
                    state.yolo_mode.load(Ordering::Relaxed),
                    &command_allowlist,
                    tool_name,
                    &args,
                )
                .await;

                let result_val = serde_json::to_value(&result).unwrap_or(Value::Null);
                JsonRpcResponse::success(request.id.clone(), result_val)
            }
        }

        _ => {
            JsonRpcResponse::error(
                request.id.clone(),
                METHOD_NOT_FOUND,
                &format!("Unknown method: {}", request.method),
            )
        }
    }
}
