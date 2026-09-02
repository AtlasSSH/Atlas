use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Manager};
use uuid::Uuid;

use crate::domain::transfers::models::Transfer;
use crate::domain::transfers::manager::TransferManager;
use crate::error::ipc::IpcError;
use crate::state::AppState;

fn get_transfer_manager(app: &AppHandle) -> Result<Arc<TransferManager>, IpcError> {
    let state = app.state::<Mutex<AppState>>();
    let s = state
        .lock()
        .map_err(|e| IpcError::new("LOCK_ERROR", e.to_string()))?;
    let guard = s.transfer_manager
        .lock()
        .map_err(|e| IpcError::new("LOCK_ERROR", e.to_string()))?;
    guard
        .clone()
        .ok_or_else(|| IpcError::new("NOT_INITIALIZED", "Transfer manager not initialized"))
}

#[tauri::command]
pub async fn cancel_transfer(app: AppHandle, transfer_id: String) -> Result<(), IpcError> {
    let tid = Uuid::parse_str(&transfer_id)
        .map_err(|e| IpcError::new("INVALID_INPUT", e.to_string()))?;

    #[cfg(target_os = "macos")]
    {
        use crate::infrastructure::platform::drag_drop::cancel_drag_transfer;
        if cancel_drag_transfer(&app, tid) {
            return Ok(());
        }
    }

    let tm = get_transfer_manager(&app)?;
    tm.cancel_transfer(tid).await.map_err(|e| IpcError::new("TRANSFER_FAILED", e.to_string()))
}

#[tauri::command]
pub async fn retry_transfer(app: AppHandle, transfer_id: String) -> Result<(), IpcError> {
    let tid = Uuid::parse_str(&transfer_id)
        .map_err(|e| IpcError::new("INVALID_INPUT", e.to_string()))?;
    let tm = get_transfer_manager(&app)?;
    tm.retry_transfer(tid).await.map_err(|e| IpcError::new("TRANSFER_FAILED", e.to_string()))
}

#[tauri::command]
pub async fn clear_completed_transfers(app: AppHandle) -> Result<(), IpcError> {
    let tm = get_transfer_manager(&app)?;
    tm.clear_completed().await;
    Ok(())
}

#[tauri::command]
pub async fn list_transfers(
    app: AppHandle,
    session_id: Option<String>,
) -> Result<Vec<Transfer>, IpcError> {
    let tm = get_transfer_manager(&app)?;
    let sid = session_id
        .map(|s| Uuid::parse_str(&s))
        .transpose()
        .map_err(|e| IpcError::new("INVALID_INPUT", e.to_string()))?;
    Ok(tm.list_transfers(sid).await)
}