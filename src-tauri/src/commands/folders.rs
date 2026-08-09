use crate::error::ipc::IpcError;
use crate::domain::connection::models::Folder;

#[tauri::command]
pub async fn get_folders() -> Result<Vec<Folder>, IpcError> {
    Ok(Vec::new())
}

#[tauri::command]
pub async fn create_folder(_name: String, _parent_id: Option<String>) -> Result<Folder, IpcError> {
    Err(IpcError::new("NOT_IMPLEMENTED", "Folder management will be available in Phase 5"))
}

#[tauri::command]
pub async fn update_folder(_id: String, _name: String) -> Result<Folder, IpcError> {
    Err(IpcError::new("NOT_IMPLEMENTED", "Folder management will be available in Phase 5"))
}

#[tauri::command]
pub async fn delete_folder(_id: String) -> Result<(), IpcError> {
    Err(IpcError::new("NOT_IMPLEMENTED", "Folder management will be available in Phase 5"))
}
