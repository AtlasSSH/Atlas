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

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MigrationResult {
    pub success: bool,
    pub message: String,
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
pub async fn migrate_database(app: AppHandle, new_path: String) -> Result<MigrationResult, IpcError> {
    let state = app.state::<std::sync::Mutex<AppState>>();
    let app_data_dir = get_app_data_dir(&state)?;

    let new_db_path = PathBuf::from(&new_path);

    if new_db_path.extension().and_then(|e| e.to_str()) != Some("db") {
        return Ok(MigrationResult {
            success: false,
            message: "The target path must end with a .db extension.".into(),
        });
    }

    if new_db_path.exists() {
        return Ok(MigrationResult {
            success: false,
            message: "Target file already exists. Choose a different location or remove the existing file first.".into(),
        });
    }

    if let Some(parent) = new_db_path.parent() {
        if let Err(e) = std::fs::create_dir_all(parent) {
            return Ok(MigrationResult {
                success: false,
                message: format!("Failed to create target directory: {}", e),
            });
        }
    }

    let current_db_path = config::get_db_path(&app_data_dir);

    let pool = {
        let s = state
            .lock()
            .map_err(|e| IpcError::new("STATE_LOCK_ERROR", format!("Failed to lock app state: {}", e)))?;
        s.db_clone()?
    };

    tracing::info!("Running WAL checkpoint before migration");
    sqlx::query("PRAGMA wal_checkpoint(TRUNCATE)")
        .execute(&pool)
        .await
        .map_err(|e| IpcError::new("WAL_CHECKPOINT_FAILED", format!("Failed to checkpoint WAL: {}", e)))?;

    tracing::info!("Closing database pool before migration");
    pool.close().await;

    {
        if let Ok(mut s) = state.lock() {
            s.db = None;
        }
    }

    let copy_result = copy_db_files(&current_db_path, &new_db_path);
    if let Err(e) = copy_result {
        tracing::error!(error = %e, "Failed to copy database files");
        let _ = std::fs::remove_file(&new_db_path);
        let _ = std::fs::remove_file(new_db_path.with_extension("db-wal"));
        let _ = std::fs::remove_file(new_db_path.with_extension("db-shm"));
        return Ok(MigrationResult {
            success: false,
            message: format!("Failed to copy database: {}", e),
        });
    }

    tracing::info!(new_path = %new_db_path.display(), "Database copied to new location");

    if let Err(e) = config::set_db_path(&app_data_dir, &new_db_path) {
        tracing::error!(error = %e, "Failed to update config file after migration");
        return Ok(MigrationResult {
            success: false,
            message: format!(
                "Database was copied to {} but the config file could not be updated: {}. \
                 The app will continue using the old database location after restart.",
                new_db_path.display(),
                e
            ),
        });
    }

    tracing::info!("Config updated with new database path");

    Ok(MigrationResult {
        success: true,
        message: "Database migrated successfully. Restarting...".into(),
    })
}

fn copy_db_files(src: &std::path::Path, dst: &std::path::Path) -> Result<(), String> {
    std::fs::copy(src, dst).map_err(|e| format!("Failed to copy main DB file: {}", e))?;

    let wal_src = src.with_extension("db-wal");
    let wal_dst = dst.with_extension("db-wal");
    if wal_src.exists() {
        std::fs::copy(&wal_src, &wal_dst)
            .map_err(|e| format!("Failed to copy WAL file: {}", e))?;
    }

    let shm_src = src.with_extension("db-shm");
    let shm_dst = dst.with_extension("db-shm");
    if shm_src.exists() {
        std::fs::copy(&shm_src, &shm_dst)
            .map_err(|e| format!("Failed to copy SHM file: {}", e))?;
    }

    Ok(())
}

#[tauri::command]
pub async fn reset_db_location(app: AppHandle) -> Result<MigrationResult, IpcError> {
    let state = app.state::<std::sync::Mutex<AppState>>();
    let app_data_dir = get_app_data_dir(&state)?;

    let pool = {
        let s = state
            .lock()
            .map_err(|e| IpcError::new("STATE_LOCK_ERROR", format!("Failed to lock app state: {}", e)))?;
        s.db_clone()?
    };

    tracing::info!("Running WAL checkpoint before reset");
    sqlx::query("PRAGMA wal_checkpoint(TRUNCATE)")
        .execute(&pool)
        .await
        .map_err(|e| IpcError::new("WAL_CHECKPOINT_FAILED", format!("Failed to checkpoint WAL: {}", e)))?;

    tracing::info!("Closing database pool before reset");
    pool.close().await;

    {
        if let Ok(mut s) = state.lock() {
            s.db = None;
        }
    }

    if let Err(e) = config::reset_db_path(&app_data_dir) {
        tracing::error!(error = %e, "Failed to reset db_path in config");
        return Ok(MigrationResult {
            success: false,
            message: format!("Failed to reset database location: {}", e),
        });
    }

    tracing::info!("Database location reset to default");

    Ok(MigrationResult {
        success: true,
        message: "Database location reset to default. Restarting...".into(),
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
pub async fn set_error_log_location(app: AppHandle, new_path: String) -> Result<MigrationResult, IpcError> {
    let state = app.state::<std::sync::Mutex<AppState>>();
    let app_data_dir = get_app_data_dir(&state)?;

    let new_log_path = PathBuf::from(&new_path);

    if new_log_path.extension().and_then(|e| e.to_str()) != Some("log") {
        return Ok(MigrationResult {
            success: false,
            message: "The target path must end with a .log extension.".into(),
        });
    }

    if let Some(parent) = new_log_path.parent() {
        if let Err(e) = std::fs::create_dir_all(parent) {
            return Ok(MigrationResult {
                success: false,
                message: format!("Failed to create target directory: {}", e),
            });
        }
    }

    if let Err(e) = config::set_error_log_path(&app_data_dir, &new_log_path) {
        tracing::error!(error = %e, "Failed to update error log path in config");
        return Ok(MigrationResult {
            success: false,
            message: format!("Failed to set error log location: {}", e),
        });
    }

    tracing::info!(new_path = %new_log_path.display(), "Error log location updated");

    Ok(MigrationResult {
        success: true,
        message: "Error log location updated. Restarting...".into(),
    })
}

#[tauri::command]
pub async fn reset_error_log_location(app: AppHandle) -> Result<MigrationResult, IpcError> {
    let state = app.state::<std::sync::Mutex<AppState>>();
    let app_data_dir = get_app_data_dir(&state)?;

    if let Err(e) = config::reset_error_log_path(&app_data_dir) {
        tracing::error!(error = %e, "Failed to reset error log path in config");
        return Ok(MigrationResult {
            success: false,
            message: format!("Failed to reset error log location: {}", e),
        });
    }

    tracing::info!("Error log location reset to default");

    Ok(MigrationResult {
        success: true,
        message: "Error log location reset to default. Restarting...".into(),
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
