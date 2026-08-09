use crate::error::ipc::IpcError;

#[tauri::command]
pub async fn cancel_transfer(_transfer_id: String) -> Result<(), IpcError> {
    Err(IpcError::new("NOT_IMPLEMENTED", "Transfer management will be available in Phase 7"))
}

#[tauri::command]
pub async fn retry_transfer(_transfer_id: String) -> Result<(), IpcError> {
    Err(IpcError::new("NOT_IMPLEMENTED", "Transfer management will be available in Phase 7"))
}

#[tauri::command]
pub async fn clear_completed_transfers() -> Result<(), IpcError> {
    Ok(())
}
