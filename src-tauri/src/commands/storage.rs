use serde::Serialize;
use std::path::PathBuf;
use tauri::{AppHandle, Manager};
use tauri_plugin_opener::OpenerExt;

use crate::error::ipc::IpcError;
use crate::infrastructure::config;
use crate::state::AppState;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DbInfo {
    pub path: String,
    pub size_bytes: u64,
}

fn get_app_data_dir(state: &std::sync::Mutex<AppState>) -> Result<PathBuf, IpcError> {
    let s = state
        .lock()
        .map_err(|e| IpcError::new("STATE_LOCK_ERROR", format!("Failed to lock app state: {}", e)))?;
    s.app_data_dir
        .clone()
        .ok_or_else(|| IpcError::new("APP_DATA_DIR_NOT_SET", "Application data directory is not initialized"))
}

#[tauri::command]
pub async fn get_db_info(app: AppHandle) -> Result<DbInfo, IpcError> {
    let state = app.state::<std::sync::Mutex<AppState>>();
    let app_data_dir = get_app_data_dir(&state)?;

    let db_path = config::get_db_path(&app_data_dir);
    let path_str = db_path.to_string_lossy().into_owned();

    let size_bytes = match std::fs::metadata(&db_path) {
        Ok(meta) => meta.len(),
        Err(_) => 0,
    };

    Ok(DbInfo {
        path: path_str,
        size_bytes,
    })
}

#[tauri::command]
pub async fn open_db_folder(app: AppHandle) -> Result<(), IpcError> {
    let state = app.state::<std::sync::Mutex<AppState>>();
    let app_data_dir = get_app_data_dir(&state)?;

    let db_path = config::get_db_path(&app_data_dir);
    let parent = db_path
        .parent()
        .ok_or_else(|| IpcError::new("INVALID_PATH", "Cannot determine parent directory of database file"))?;

    app.opener()
        .open_path(parent.to_string_lossy().as_ref(), None::<&str>)
        .map_err(|e| IpcError::new("OPEN_FOLDER_FAILED", format!("Failed to open folder: {}", e)))?;

    Ok(())
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ErrorLogInfo {
    pub path: String,
    pub size_bytes: u64,
}

#[tauri::command]
pub async fn get_error_log_info(app: AppHandle) -> Result<ErrorLogInfo, IpcError> {
    let state = app.state::<std::sync::Mutex<AppState>>();
    let app_data_dir = get_app_data_dir(&state)?;

    let log_path = config::get_error_log_path(&app_data_dir);
    let path_str = log_path.to_string_lossy().into_owned();

    let size_bytes = match std::fs::metadata(&log_path) {
        Ok(meta) => meta.len(),
        Err(_) => 0,
    };

    Ok(ErrorLogInfo {
        path: path_str,
        size_bytes,
    })
}

#[tauri::command]
pub async fn open_error_log_folder(app: AppHandle) -> Result<(), IpcError> {
    let state = app.state::<std::sync::Mutex<AppState>>();
    let app_data_dir = get_app_data_dir(&state)?;

    let log_path = config::get_error_log_path(&app_data_dir);
    let parent = log_path
        .parent()
        .ok_or_else(|| IpcError::new("INVALID_PATH", "Cannot determine parent directory of error log file"))?;

    app.opener()
        .open_path(parent.to_string_lossy().as_ref(), None::<&str>)
        .map_err(|e| IpcError::new("OPEN_FOLDER_FAILED", format!("Failed to open folder: {}", e)))?;

    Ok(())
}
