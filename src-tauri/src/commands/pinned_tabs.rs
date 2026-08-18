use crate::application::pinned_tab_service::{PinnedTab, PinnedTabService};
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
pub async fn get_pinned_tabs(app: AppHandle) -> Result<Vec<PinnedTab>, IpcError> {
    let pool = get_pool(&app)?;
    PinnedTabService::get_all(&pool)
        .await
        .map_err(|e| IpcError::new("DB_ERROR", e.to_string()))
}

#[tauri::command]
pub async fn upsert_pinned_tab(app: AppHandle, tab: PinnedTab) -> Result<(), IpcError> {
    let pool = get_pool(&app)?;
    PinnedTabService::upsert(&pool, &tab)
        .await
        .map_err(|e| IpcError::new("DB_ERROR", e.to_string()))?;
    trigger_sync_push(&app);
    Ok(())
}

#[tauri::command]
pub async fn delete_pinned_tab(app: AppHandle, id: String) -> Result<(), IpcError> {
    let pool = get_pool(&app)?;
    PinnedTabService::delete(&pool, &id)
        .await
        .map_err(|e| IpcError::new("DB_ERROR", e.to_string()))?;
    trigger_sync_push(&app);
    Ok(())
}
