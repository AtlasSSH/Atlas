use crate::error::ipc::IpcError;
use crate::infrastructure::ssh::host_keys::HostKeyAction;
use crate::state::AppState;
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Manager};

fn get_session_manager(app: &AppHandle) -> Result<Arc<crate::state::SessionManager>, IpcError> {
    let state = app.state::<Mutex<AppState>>();
    let s = state.lock().map_err(|e| IpcError::new("LOCK_ERROR", e.to_string()))?;
    Ok(s.session_manager.clone())
}

fn parse_action(action: &str) -> Result<HostKeyAction, IpcError> {
    match action {
        "accept" => Ok(HostKeyAction::Accept),
        "accept_once" => Ok(HostKeyAction::AcceptOnce),
        "reject" => Ok(HostKeyAction::Reject),
        _ => Err(IpcError::new("INVALID_INPUT", format!("Unknown host key action: {}", action))),
    }
}

#[tauri::command]
pub async fn confirm_host_key(app: AppHandle, request_id: String, action: String) -> Result<(), IpcError> {
    let session_manager = get_session_manager(&app)?;
    let host_action = parse_action(&action)?;
    let resolved = session_manager.host_key_handle().resolve(&request_id, host_action);
    if resolved {
        Ok(())
    } else {
        Err(IpcError::new("HOST_KEY_NOT_FOUND", "No pending host key request with that ID"))
    }
}

#[tauri::command]
pub async fn accept_new_host_key(app: AppHandle, request_id: String, action: String) -> Result<(), IpcError> {
    confirm_host_key(app, request_id, action).await
}
