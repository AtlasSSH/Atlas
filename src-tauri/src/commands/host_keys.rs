use crate::error::ipc::IpcError;

#[tauri::command]
pub async fn confirm_host_key(_request_id: String, _action: String) -> Result<(), IpcError> {
    Err(IpcError::new("NOT_IMPLEMENTED", "Host key verification will be available in Phase 4"))
}

#[tauri::command]
pub async fn accept_new_host_key(_request_id: String, _action: String) -> Result<(), IpcError> {
    Err(IpcError::new("NOT_IMPLEMENTED", "Host key verification will be available in Phase 4"))
}
