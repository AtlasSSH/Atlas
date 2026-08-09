use crate::error::ipc::IpcError;
use crate::domain::connection::models::Folder;
use crate::application::folder_service::FolderService;
use crate::state::AppState;
use std::sync::Mutex;
use tauri::{AppHandle, Manager};
use uuid::Uuid;

fn get_pool(app: &AppHandle) -> Result<sqlx::SqlitePool, IpcError> {
    let state = app.state::<Mutex<AppState>>();
    let s = state.lock().map_err(|e| IpcError::new("LOCK_ERROR", e.to_string()))?;
    s.db_clone()
}

#[tauri::command]
pub async fn get_folders(app: AppHandle) -> Result<Vec<Folder>, IpcError> {
    let pool = get_pool(&app)?;
    FolderService::get_all_folders(&pool)
        .await
        .map_err(|e| IpcError::new("DB_ERROR", e.to_string()))
}

#[tauri::command]
pub async fn create_folder(app: AppHandle, name: String, parent_id: Option<String>) -> Result<Folder, IpcError> {
    let parent_uuid = match parent_id {
        Some(ref id) if !id.is_empty() => {
            Some(Uuid::parse_str(id).map_err(|e| IpcError::new("INVALID_INPUT", e.to_string()))?)
        }
        _ => None,
    };
    let pool = get_pool(&app)?;
    FolderService::create_folder(&pool, &name, parent_uuid)
        .await
        .map_err(|e| IpcError::new("DB_ERROR", e.to_string()))
}

#[tauri::command]
pub async fn update_folder(app: AppHandle, id: String, name: String) -> Result<Folder, IpcError> {
    let pool = get_pool(&app)?;
    FolderService::update_folder(&pool, &id, &name)
        .await
        .map_err(|e| IpcError::new("DB_ERROR", e.to_string()))
}

#[tauri::command]
pub async fn delete_folder(app: AppHandle, id: String) -> Result<(), IpcError> {
    let pool = get_pool(&app)?;
    FolderService::delete_folder(&pool, &id)
        .await
        .map_err(|e| IpcError::new("DB_ERROR", e.to_string()))
}

#[tauri::command]
pub async fn move_profile_to_folder(
    app: AppHandle,
    profile_id: String,
    folder_id: Option<String>,
) -> Result<(), IpcError> {
    let folder_uuid = match folder_id {
        Some(ref id) if !id.is_empty() => {
            Some(Uuid::parse_str(id).map_err(|e| IpcError::new("INVALID_INPUT", e.to_string()))?)
        }
        _ => None,
    };
    let pool = get_pool(&app)?;
    FolderService::move_profile_to_folder(&pool, &profile_id, folder_uuid)
        .await
        .map_err(|e| IpcError::new("DB_ERROR", e.to_string()))
}
