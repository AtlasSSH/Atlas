use tauri::AppHandle;
use tauri_plugin_dialog::DialogExt;

use crate::error::ipc::IpcError;

#[tauri::command]
pub async fn pick_local_file(app: AppHandle) -> Result<Option<String>, IpcError> {
    let file_path = app
        .dialog()
        .file()
        .blocking_pick_file();

    Ok(file_path.map(|p| p.to_string()))
}

#[tauri::command]
pub async fn pick_local_folder(app: AppHandle) -> Result<Option<String>, IpcError> {
    let folder_path = app
        .dialog()
        .file()
        .blocking_pick_folder();

    Ok(folder_path.map(|p| p.to_string()))
}

#[tauri::command]
pub async fn get_home_directory() -> Result<String, IpcError> {
    dirs::home_dir()
        .map(|p| p.to_string_lossy().to_string())
        .ok_or_else(|| IpcError::new("NOT_FOUND", "Could not determine home directory"))
}