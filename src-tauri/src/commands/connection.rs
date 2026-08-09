use crate::error::ipc::IpcError;

#[tauri::command]
pub async fn connect_ssh(_profile_id: String) -> Result<String, IpcError> {
    Err(IpcError::new("NOT_IMPLEMENTED", "SSH connections will be available in Phase 4"))
}

#[tauri::command]
pub async fn connect_ssh_inline(
    _hostname: String,
    _port: u16,
    _username: String,
    _auth_type: String,
    _private_key_path: Option<String>,
) -> Result<String, IpcError> {
    Err(IpcError::new("NOT_IMPLEMENTED", "SSH connections will be available in Phase 4"))
}

#[tauri::command]
pub async fn disconnect_session(_session_id: String) -> Result<(), IpcError> {
    Err(IpcError::new("NOT_IMPLEMENTED", "Session management will be available in Phase 4"))
}

#[tauri::command]
pub async fn reconnect_session(_session_id: String) -> Result<(), IpcError> {
    Err(IpcError::new("NOT_IMPLEMENTED", "Session reconnection will be available in Phase 4"))
}
