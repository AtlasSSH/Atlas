use crate::error::ipc::IpcError;
use crate::application::terminal_service::TerminalService;
use crate::state::AppState;
use std::sync::{Arc, Mutex};
use tauri::ipc::Channel;
use tauri::{AppHandle, Manager};
use uuid::Uuid;

fn get_session_manager(app: &AppHandle) -> Result<Arc<crate::state::SessionManager>, IpcError> {
    let state = app.state::<Mutex<AppState>>();
    let s = state.lock().map_err(|e| IpcError::new("LOCK_ERROR", e.to_string()))?;
    Ok(s.session_manager.clone())
}

#[tauri::command]
pub async fn create_local_terminal(_shell: Option<String>) -> Result<String, IpcError> {
    Err(IpcError::new("NOT_IMPLEMENTED", "Local terminals will be available in a future update"))
}

#[tauri::command]
pub async fn create_wsl_terminal(_distribution: Option<String>) -> Result<String, IpcError> {
    Err(IpcError::new("NOT_IMPLEMENTED", "WSL terminals will be available in a future update"))
}

#[tauri::command]
pub async fn write_terminal(app: AppHandle, session_id: String, data: String) -> Result<(), IpcError> {
    let sid = Uuid::parse_str(&session_id)
        .map_err(|e| IpcError::new("INVALID_INPUT", format!("Invalid session ID: {}", e)))?;
    let session_manager = get_session_manager(&app)?;
    TerminalService::write(&session_manager, sid, &data)
        .await
        .map_err(IpcError::from)
}

#[tauri::command]
pub async fn resize_terminal(app: AppHandle, session_id: String, cols: u16, rows: u16) -> Result<(), IpcError> {
    let sid = Uuid::parse_str(&session_id)
        .map_err(|e| IpcError::new("INVALID_INPUT", format!("Invalid session ID: {}", e)))?;
    let session_manager = get_session_manager(&app)?;
    TerminalService::resize(&session_manager, sid, cols, rows)
        .await
        .map_err(IpcError::from)
}

#[tauri::command]
pub async fn close_terminal(app: AppHandle, session_id: String) -> Result<(), IpcError> {
    let sid = Uuid::parse_str(&session_id)
        .map_err(|e| IpcError::new("INVALID_INPUT", format!("Invalid session ID: {}", e)))?;
    let session_manager = get_session_manager(&app)?;
    TerminalService::close(&session_manager, sid)
        .await
        .map_err(IpcError::from)
}

#[tauri::command]
pub async fn register_terminal_channel(
    app: AppHandle,
    session_id: String,
    on_data: Channel<String>,
) -> Result<String, IpcError> {
    let sid = Uuid::parse_str(&session_id)
        .map_err(|e| IpcError::new("INVALID_INPUT", format!("Invalid session ID: {}", e)))?;
    let session_manager = get_session_manager(&app)?;
    let scrollback = session_manager.register_terminal_channel(sid, on_data).await;
    Ok(scrollback)
}

#[tauri::command]
pub async fn unregister_terminal_channel(
    app: AppHandle,
    session_id: String,
) -> Result<(), IpcError> {
    let sid = Uuid::parse_str(&session_id)
        .map_err(|e| IpcError::new("INVALID_INPUT", format!("Invalid session ID: {}", e)))?;
    let session_manager = get_session_manager(&app)?;
    session_manager.remove_terminal_channel(sid).await;
    Ok(())
}

#[tauri::command]
pub async fn search_terminal(
    _session_id: String,
    _query: String,
) -> Result<SearchResult, IpcError> {
    Err(IpcError::new("NOT_IMPLEMENTED", "Terminal search will be available in a future update"))
}

#[derive(serde::Serialize)]
pub struct SearchResult {
    pub found: bool,
    pub row: Option<u32>,
    pub col: Option<u32>,
}
