use crate::error::ipc::IpcError;
use crate::domain::files::models::FileEntry;

#[tauri::command]
pub async fn list_sftp_directory(_session_id: String, _path: String) -> Result<Vec<FileEntry>, IpcError> {
    Err(IpcError::new("NOT_IMPLEMENTED", "SFTP will be available in Phase 6"))
}

#[tauri::command]
pub async fn stat_remote_file(_session_id: String, _path: String) -> Result<FileEntry, IpcError> {
    Err(IpcError::new("NOT_IMPLEMENTED", "SFTP will be available in Phase 6"))
}

#[tauri::command]
pub async fn create_remote_directory(_session_id: String, _path: String) -> Result<(), IpcError> {
    Err(IpcError::new("NOT_IMPLEMENTED", "SFTP will be available in Phase 6"))
}

#[tauri::command]
pub async fn delete_remote_file(_session_id: String, _path: String) -> Result<(), IpcError> {
    Err(IpcError::new("NOT_IMPLEMENTED", "SFTP will be available in Phase 6"))
}

#[tauri::command]
pub async fn delete_remote_directory(_session_id: String, _path: String) -> Result<(), IpcError> {
    Err(IpcError::new("NOT_IMPLEMENTED", "SFTP will be available in Phase 6"))
}

#[tauri::command]
pub async fn rename_remote_file(_session_id: String, _from: String, _to: String) -> Result<(), IpcError> {
    Err(IpcError::new("NOT_IMPLEMENTED", "SFTP will be available in Phase 6"))
}

#[tauri::command]
pub async fn upload_file(_session_id: String, _local_path: String, _remote_path: String) -> Result<String, IpcError> {
    Err(IpcError::new("NOT_IMPLEMENTED", "File transfers will be available in Phase 7"))
}

#[tauri::command]
pub async fn download_file(_session_id: String, _remote_path: String, _local_path: String) -> Result<String, IpcError> {
    Err(IpcError::new("NOT_IMPLEMENTED", "File transfers will be available in Phase 7"))
}
