use std::collections::HashMap;
use std::time::Duration;

use serde::Serialize;
use tauri::{AppHandle, Emitter};
use tokio::sync::{oneshot, Mutex};
use uuid::Uuid;

pub const MCP_CONSENT_REQUEST: &str = "mcp:consent-request";
pub const MCP_ACTIVITY: &str = "mcp:activity";

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConsentRequest {
    pub request_id: String,
    pub tool_name: String,
    pub session_id: String,
    pub session_name: String,
    pub params: serde_json::Value,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ActivityEvent {
    pub tool_name: String,
    pub session_id: String,
    pub session_name: String,
    pub success: bool,
    pub message: String,
}

pub struct ConsentManager {
    pending: Mutex<HashMap<String, oneshot::Sender<bool>>>,
}

impl ConsentManager {
    pub fn new() -> Self {
        Self {
            pending: Mutex::new(HashMap::new()),
        }
    }

    pub async fn request_consent(
        &self,
        app: &AppHandle,
        request: ConsentRequest,
    ) -> Result<bool, String> {
        let (tx, rx) = oneshot::channel();
        let request_id = request.request_id.clone();

        self.pending.lock().await.insert(request_id.clone(), tx);

        let _ = app.emit(MCP_CONSENT_REQUEST, request);
        crate::infrastructure::platform::notify_pending_consent(app);

        match tokio::time::timeout(Duration::from_secs(60), rx).await {
            Ok(Ok(approved)) => Ok(approved),
            Ok(Err(_)) => {
                self.pending.lock().await.remove(&request_id);
                Err("Consent channel closed".to_string())
            }
            Err(_) => {
                self.pending.lock().await.remove(&request_id);
                Err("Consent request timed out".to_string())
            }
        }
    }

    pub async fn respond(&self, request_id: &str, approved: bool) -> Result<(), String> {
        let mut pending = self.pending.lock().await;
        if let Some(tx) = pending.remove(request_id) {
            let _ = tx.send(approved);
            Ok(())
        } else {
            Err("No pending consent request with that ID".to_string())
        }
    }
}

impl Default for ConsentManager {
    fn default() -> Self {
        Self::new()
    }
}

pub fn emit_activity(
    app: &AppHandle,
    tool_name: &str,
    session_id: &str,
    session_name: &str,
    success: bool,
    message: &str,
) {
    let _ = app.emit(
        MCP_ACTIVITY,
        ActivityEvent {
            tool_name: tool_name.to_string(),
            session_id: session_id.to_string(),
            session_name: session_name.to_string(),
            success,
            message: message.to_string(),
        },
    );
}

pub fn new_request_id() -> String {
    Uuid::new_v4().to_string()
}
