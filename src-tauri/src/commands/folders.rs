use crate::error::ipc::IpcError;
use crate::domain::connection::models::Folder;
use crate::application::folder_service::{FolderService, MoveFolderError};
use crate::state::AppState;
use std::sync::Mutex;
use tauri::{AppHandle, Manager};
use uuid::Uuid;

fn get_pool(app: &AppHandle) -> Result<sqlx::SqlitePool, IpcError> {
    let state = app.state::<Mutex<AppState>>();
    let s = state.lock().map_err(|e| IpcError::new("LOCK_ERROR", e.to_string()))?;
    s.db_clone()
}

fn trigger_sync_push(app: &AppHandle) {
    let state = app.state::<Mutex<AppState>>();
    if let Ok(s) = state.lock() {
        if let (Some(pool), Some(dir)) = (&s.db, &s.app_data_dir) {
            crate::application::sync_service::trigger_debounced_push(pool.clone(), dir, app.clone(), s.sync_credential_store.clone());
        }
    };
}

#[tauri::command]
pub async fn get_folders(app: AppHandle) -> Result<Vec<Folder>, IpcError> {
    let pool = get_pool(&app)?;
    FolderService::get_all_folders(&pool)
        .await
        .map_err(|e| IpcError::new("DB_ERROR", e.to_string()))
}

#[tauri::command]
pub async fn create_folder(app: AppHandle, name: String, parent_id: Option<String>, icon_color: Option<String>) -> Result<Folder, IpcError> {
    let parent_uuid = match parent_id {
        Some(ref id) if !id.is_empty() => {
            Some(Uuid::parse_str(id).map_err(|e| IpcError::new("INVALID_INPUT", e.to_string()))?)
        }
        _ => None,
    };
    let pool = get_pool(&app)?;
    let result = FolderService::create_folder(&pool, &name, parent_uuid, icon_color.as_deref())
        .await
        .map_err(|e| IpcError::new("DB_ERROR", e.to_string()))?;
    trigger_sync_push(&app);
    Ok(result)
}

#[tauri::command]
pub async fn update_folder(app: AppHandle, id: String, name: String, icon_color: Option<String>) -> Result<Folder, IpcError> {
    let pool = get_pool(&app)?;
    let result = FolderService::update_folder(&pool, &id, &name, icon_color.as_deref())
        .await
        .map_err(|e| IpcError::new("DB_ERROR", e.to_string()))?;
    trigger_sync_push(&app);
    Ok(result)
}

#[tauri::command]
pub async fn delete_folder(app: AppHandle, id: String) -> Result<(), IpcError> {
    let pool = get_pool(&app)?;
    FolderService::delete_folder(&pool, &id)
        .await
        .map_err(|e| IpcError::new("DB_ERROR", e.to_string()))?;
    trigger_sync_push(&app);
    Ok(())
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
        .map_err(|e| IpcError::new("DB_ERROR", e.to_string()))?;
    trigger_sync_push(&app);
    Ok(())
}

#[tauri::command]
pub async fn move_folder(
    app: AppHandle,
    id: String,
    parent_id: Option<String>,
) -> Result<(), IpcError> {
    let parent_uuid = match parent_id {
        Some(ref pid) if !pid.is_empty() => {
            Some(Uuid::parse_str(pid).map_err(|e| IpcError::new("INVALID_INPUT", e.to_string()))?)
        }
        _ => None,
    };
    let pool = get_pool(&app)?;
    FolderService::move_folder(&pool, &id, parent_uuid)
        .await
        .map_err(|e| match e {
            MoveFolderError::NotFound => IpcError::new("NOT_FOUND", "Folder not found"),
            MoveFolderError::InvalidMove => IpcError::new("INVALID_MOVE", "Cannot move a folder into itself or a descendant"),
            MoveFolderError::Db(e) => IpcError::new("DB_ERROR", e.to_string()),
        })?;
    trigger_sync_push(&app);
    Ok(())
}

#[tauri::command]
pub async fn reorder_folder(
    app: AppHandle,
    id: String,
    parent_id: Option<String>,
    sort_order: i32,
) -> Result<(), IpcError> {
    let parent_uuid = match parent_id {
        Some(ref pid) if !pid.is_empty() => {
            Some(Uuid::parse_str(pid).map_err(|e| IpcError::new("INVALID_INPUT", e.to_string()))?)
        }
        _ => None,
    };
    let pool = get_pool(&app)?;
    FolderService::reorder_folder(&pool, &id, parent_uuid, sort_order)
        .await
        .map_err(|e| match e {
            MoveFolderError::NotFound => IpcError::new("NOT_FOUND", "Folder not found"),
            MoveFolderError::InvalidMove => IpcError::new("INVALID_MOVE", "Cannot move a folder into itself or a descendant"),
            MoveFolderError::Db(e) => IpcError::new("DB_ERROR", e.to_string()),
        })?;
    trigger_sync_push(&app);
    Ok(())
}

#[tauri::command]
pub async fn reorder_profile(
    app: AppHandle,
    id: String,
    folder_id: Option<String>,
    sort_order: i32,
) -> Result<(), IpcError> {
    let folder_uuid = match folder_id {
        Some(ref id) if !id.is_empty() => {
            Some(Uuid::parse_str(id).map_err(|e| IpcError::new("INVALID_INPUT", e.to_string()))?)
        }
        _ => None,
    };
    let pool = get_pool(&app)?;
    FolderService::reorder_profile(&pool, &id, folder_uuid, sort_order)
        .await
        .map_err(|e| IpcError::new("DB_ERROR", e.to_string()))?;
    trigger_sync_push(&app);
    Ok(())
}
