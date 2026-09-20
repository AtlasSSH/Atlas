use crate::application::environment_service::{Environment, EnvironmentService};
use crate::error::ipc::IpcError;
use crate::state::AppState;
use std::sync::Mutex;
use tauri::{AppHandle, Manager};

fn get_pool(app: &AppHandle) -> Result<sqlx::SqlitePool, IpcError> {
    let state = app.state::<Mutex<AppState>>();
    let s = state.lock().map_err(|e| IpcError::new("LOCK_ERROR", e.to_string()))?;
    s.db_clone()
}

fn trigger_sync_push(app: &AppHandle) {
    let state = app.state::<Mutex<AppState>>();
    if let Ok(s) = state.lock() {
        if let (Some(pool), Some(dir)) = (&s.db, &s.app_data_dir) {
            crate::application::sync_service::trigger_debounced_push(
                pool.clone(),
                dir,
                app.clone(),
                s.sync_credential_store.clone(),
            );
        }
    };
}

#[tauri::command]
pub async fn list_environments(app: AppHandle) -> Result<Vec<Environment>, IpcError> {
    let pool = get_pool(&app)?;
    EnvironmentService::get_all(&pool)
        .await
        .map_err(|e| IpcError::new("DB_ERROR", e.to_string()))
}

#[tauri::command]
pub async fn create_environment(app: AppHandle, name: String) -> Result<Environment, IpcError> {
    let pool = get_pool(&app)?;
    let env = EnvironmentService::create(&pool, &name)
        .await
        .map_err(|e| IpcError::new("DB_ERROR", e.to_string()))?;
    trigger_sync_push(&app);
    Ok(env)
}

#[tauri::command]
pub async fn rename_environment(
    app: AppHandle,
    id: String,
    name: String,
) -> Result<Environment, IpcError> {
    let pool = get_pool(&app)?;
    let env = EnvironmentService::rename(&pool, &id, &name)
        .await
        .map_err(|e| IpcError::new("DB_ERROR", e.to_string()))?;
    trigger_sync_push(&app);
    Ok(env)
}

#[tauri::command]
pub async fn delete_environment(app: AppHandle, id: String) -> Result<(), IpcError> {
    let pool = get_pool(&app)?;
    EnvironmentService::delete(&pool, &id)
        .await
        .map_err(|e| IpcError::new("DB_ERROR", e.to_string()))?;
    trigger_sync_push(&app);
    Ok(())
}
