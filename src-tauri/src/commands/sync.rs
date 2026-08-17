use crate::error::ipc::IpcError;
use crate::error::sync::SyncError;
use crate::state::AppState;
use crate::application::sync_service::SyncService;
use crate::infrastructure::config::SyncFileConfig;
use crate::infrastructure::credentials::keyring_store::CachedKeyringStore;
use serde::Serialize;
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Manager};

fn get_pool(app: &AppHandle) -> Result<sqlx::SqlitePool, IpcError> {
    let state = app.state::<Mutex<AppState>>();
    let s = state.lock().map_err(|e| IpcError::new("LOCK_ERROR", e.to_string()))?;
    s.db_clone()
}

fn get_app_data_dir(app: &AppHandle) -> Result<std::path::PathBuf, IpcError> {
    let state = app.state::<Mutex<AppState>>();
    let s = state.lock().map_err(|e| IpcError::new("LOCK_ERROR", e.to_string()))?;
    s.app_data_dir
        .clone()
        .ok_or_else(|| IpcError::new("DIR_NOT_INITIALIZED", "App data dir is not initialized"))
}

fn get_sync_credential_store(app: &AppHandle) -> Result<Arc<CachedKeyringStore>, IpcError> {
    let state = app.state::<Mutex<AppState>>();
    let s = state.lock().map_err(|e| IpcError::new("LOCK_ERROR", e.to_string()))?;
    Ok(s.sync_credential_store.clone())
}

fn sync_error_to_ipc(e: SyncError) -> IpcError {
    let code = match e {
        SyncError::S3(_) => "SYNC_S3_ERROR",
        SyncError::Encryption(_) | SyncError::Decryption(_) => "SYNC_CRYPTO_ERROR",
        SyncError::Serialization(_) | SyncError::Deserialization(_) => "SYNC_SERIALIZE_ERROR",
        SyncError::Database(_) => "SYNC_DB_ERROR",
        SyncError::Config(_) => "SYNC_CONFIG_ERROR",
        SyncError::CredentialsMissing => "SYNC_CREDENTIALS_MISSING",
        SyncError::PassphraseMissing => "SYNC_PASSPHRASE_MISSING",
        SyncError::NotConfigured => "SYNC_NOT_CONFIGURED",
        SyncError::RemoteNotFound => "SYNC_REMOTE_NOT_FOUND",
        SyncError::Io(_) => "SYNC_IO_ERROR",
    };
    IpcError::new(code, e.to_string())
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncConfigResponse {
    pub enabled: bool,
    pub endpoint: Option<String>,
    pub region: String,
    pub bucket: String,
    pub object_key: Option<String>,
    pub auto_push: Option<bool>,
    pub pull_interval_secs: Option<u32>,
    pub has_credentials: bool,
}

#[tauri::command]
pub async fn get_sync_config(app: AppHandle) -> Result<SyncConfigResponse, IpcError> {
    let pool = get_pool(&app)?;
    let app_data_dir = get_app_data_dir(&app)?;
    let sync_service = SyncService::new(pool, &app_data_dir, get_sync_credential_store(&app)?);

    let config = sync_service.get_config();
    let has_credentials = sync_service.has_credentials().await;

    match config {
        Some(c) => Ok(SyncConfigResponse {
            enabled: c.enabled,
            endpoint: c.endpoint,
            region: c.region,
            bucket: c.bucket,
            object_key: c.object_key,
            auto_push: c.auto_push,
            pull_interval_secs: c.pull_interval_secs,
            has_credentials,
        }),
        None => Ok(SyncConfigResponse {
            enabled: false,
            endpoint: None,
            region: "us-east-1".to_string(),
            bucket: String::new(),
            object_key: None,
            auto_push: None,
            pull_interval_secs: None,
            has_credentials,
        }),
    }
}

#[tauri::command]
pub async fn set_sync_config(
    app: AppHandle,
    config: SyncFileConfig,
) -> Result<(), IpcError> {
    let pool = get_pool(&app)?;
    let app_data_dir = get_app_data_dir(&app)?;
    let sync_service = SyncService::new(pool, &app_data_dir, get_sync_credential_store(&app)?);

    sync_service
        .save_config(&config)
        .await
        .map_err(sync_error_to_ipc)
}

#[tauri::command]
pub async fn set_sync_credentials(
    app: AppHandle,
    access_key: String,
    secret_key: String,
    passphrase: String,
) -> Result<(), IpcError> {
    let pool = get_pool(&app)?;
    let app_data_dir = get_app_data_dir(&app)?;
    let sync_service = SyncService::new(pool, &app_data_dir, get_sync_credential_store(&app)?);

    sync_service
        .store_credentials(&access_key, &secret_key, &passphrase)
        .await
        .map_err(sync_error_to_ipc)
}

#[tauri::command]
pub async fn clear_sync_credentials(app: AppHandle) -> Result<(), IpcError> {
    let pool = get_pool(&app)?;
    let app_data_dir = get_app_data_dir(&app)?;
    let sync_service = SyncService::new(pool, &app_data_dir, get_sync_credential_store(&app)?);

    sync_service
        .clear_credentials()
        .await
        .map_err(sync_error_to_ipc)
}

#[tauri::command]
pub async fn test_sync_connection(app: AppHandle) -> Result<(), IpcError> {
    let pool = get_pool(&app)?;
    let app_data_dir = get_app_data_dir(&app)?;
    let sync_service = SyncService::new(pool, &app_data_dir, get_sync_credential_store(&app)?);

    sync_service
        .test_connection()
        .await
        .map_err(sync_error_to_ipc)
}

#[tauri::command]
pub async fn sync_now(app: AppHandle) -> Result<bool, IpcError> {
    let pool = get_pool(&app)?;
    let app_data_dir = get_app_data_dir(&app)?;
    let sync_service = SyncService::new(pool, &app_data_dir, get_sync_credential_store(&app)?);

    crate::events::emit_sync_started(&app, "both");

    let has_changes = sync_service
        .sync_now()
        .await
        .map_err(sync_error_to_ipc)?;

    crate::events::emit_sync_pull_complete(&app, has_changes);
    crate::events::emit_sync_push_complete(&app);

    Ok(has_changes)
}

#[tauri::command]
pub async fn sync_pull(app: AppHandle) -> Result<bool, IpcError> {
    let pool = get_pool(&app)?;
    let app_data_dir = get_app_data_dir(&app)?;
    let sync_service = SyncService::new(pool, &app_data_dir, get_sync_credential_store(&app)?);

    crate::events::emit_sync_started(&app, "pull");

    let has_changes = sync_service
        .pull()
        .await
        .map_err(sync_error_to_ipc)?;

    crate::events::emit_sync_pull_complete(&app, has_changes);

    Ok(has_changes)
}

#[tauri::command]
pub async fn sync_push(app: AppHandle) -> Result<(), IpcError> {
    let pool = get_pool(&app)?;
    let app_data_dir = get_app_data_dir(&app)?;
    let sync_service = SyncService::new(pool, &app_data_dir, get_sync_credential_store(&app)?);

    crate::events::emit_sync_started(&app, "push");

    sync_service
        .push()
        .await
        .map_err(sync_error_to_ipc)?;

    crate::events::emit_sync_push_complete(&app);

    Ok(())
}
