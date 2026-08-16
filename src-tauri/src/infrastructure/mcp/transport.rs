use std::collections::HashMap;
use std::sync::Arc;
use std::time::Duration;

use axum::{
    extract::{Query, State},
    response::{
        sse::{Event, KeepAlive, Sse},
        IntoResponse,
    },
    routing::{get, post},
    Json, Router,
};
use futures::stream::{self, Stream};
use serde::Deserialize;
use serde_json::{json, Value};
use tokio::sync::{mpsc, Mutex};
use tokio_stream::wrappers::ReceiverStream;
use tokio_stream::StreamExt;

use crate::infrastructure::mcp::consent::ConsentManager;
use crate::infrastructure::mcp::protocol::*;
use crate::infrastructure::mcp::tools;
use crate::state::SessionManager;
use tauri::AppHandle;

pub struct McpServerState {
    pub app: AppHandle,
    pub session_manager: Arc<SessionManager>,
    pub consent_manager: Arc<ConsentManager>,
    pub sessions: Mutex<HashMap<String, mpsc::Sender<String>>>,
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

    Sse::new(combined).keep_alive(KeepAlive::default())
}

async fn message_handler(
    State(state): State<Arc<McpServerState>>,
    Query(query): Query<MessageQuery>,
    Json(request): Json<JsonRpcRequest>,
) -> impl IntoResponse {
    let response = handle_request(&state, &request).await;

    let json = serde_json::to_string(&response).unwrap_or_else(|_| {
        serde_json::to_string(&JsonRpcResponse::error(
            request.id,
            INTERNAL_ERROR,
            "Failed to serialize response",
        ))
        .unwrap()
    });

    if let Some(tx) = state.sessions.lock().await.get(&query.session_id) {
        let _ = tx.send(json.clone()).await;
    }

    Json(json)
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
                    name: "klyra-mcp".to_string(),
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

            let result = tools::handle_tool_call(
                &state.app,
                &state.session_manager,
                &state.consent_manager,
                tool_name,
                &args,
            )
            .await;

            let result_val = serde_json::to_value(&result).unwrap_or(Value::Null);
            JsonRpcResponse::success(request.id.clone(), result_val)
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
