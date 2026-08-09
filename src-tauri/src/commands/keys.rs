use std::path::PathBuf;
use crate::error::ipc::IpcError;
use crate::domain::credentials::models::KeyMetadata;
use crate::application::credential_service::CredentialService;
use crate::state::AppState;
use std::sync::Mutex;
use tauri::{AppHandle, Manager};
use tauri_plugin_dialog::DialogExt;

fn get_pool(app: &AppHandle) -> Result<Option<sqlx::SqlitePool>, IpcError> {
    let state = app.state::<Mutex<AppState>>();
    let s = state.lock().map_err(|e| IpcError::new("LOCK_ERROR", e.to_string()))?;
    Ok(s.db_clone().ok())
}

#[tauri::command]
pub async fn import_key(app: AppHandle) -> Result<KeyMetadata, IpcError> {
    let file_path = app.dialog()
        .file()
        .add_filter("SSH Private Key", &["pem", "key", "id_*", "ppk"])
        .blocking_pick_file();

    let file_path = match file_path {
        Some(path) => path.to_string(),
        None => return Err(IpcError::new("CANCELLED", "File selection was cancelled")),
    };

    import_key_from_path(app, file_path).await
}

#[tauri::command]
pub async fn import_key_from_path(app: AppHandle, file_path: String) -> Result<KeyMetadata, IpcError> {
    let source = PathBuf::from(&file_path);

    if !source.exists() {
        return Err(IpcError::new("FILE_NOT_FOUND", format!("Key file not found: {}", file_path)));
    }

    let pool = get_pool(&app)?;
    let svc = CredentialService::new();
    let keys_dir = svc.get_keys_dir(pool.as_ref()).await;

    svc.import_key_from_path(&source, &keys_dir)
        .map_err(|e| IpcError::new("KEY_IMPORT_FAILED", e))
}

#[tauri::command]
pub async fn list_managed_keys(app: AppHandle) -> Result<Vec<KeyMetadata>, IpcError> {
    let pool = get_pool(&app)?;
    let svc = CredentialService::new();
    let keys_dir = svc.get_keys_dir(pool.as_ref()).await;

    svc.list_managed_keys(&keys_dir)
        .map_err(|e| IpcError::new("KEY_LIST_FAILED", e))
}

#[tauri::command]
pub async fn get_key_metadata(_app: AppHandle, key_path: String) -> Result<KeyMetadata, IpcError> {
    let svc = CredentialService::new();
    svc.get_key_metadata(&PathBuf::from(key_path))
        .map_err(|e| IpcError::new("KEY_PARSE_FAILED", e))
}

#[tauri::command]
pub async fn delete_managed_key(app: AppHandle, key_path: String) -> Result<(), IpcError> {
    let pool = get_pool(&app)?;
    let svc = CredentialService::new();
    let keys_dir = svc.get_keys_dir(pool.as_ref()).await;

    svc.delete_managed_key(&PathBuf::from(key_path), &keys_dir)
        .map_err(|e| IpcError::new("KEY_DELETE_FAILED", e))
}

#[tauri::command]
pub async fn get_key_directory(app: AppHandle) -> Result<String, IpcError> {
    let pool = get_pool(&app)?;
    let svc = CredentialService::new();
    let dir = svc.get_keys_dir(pool.as_ref()).await;
    Ok(dir.to_string_lossy().to_string())
}

#[tauri::command]
pub async fn set_key_directory(app: AppHandle, path: String) -> Result<(), IpcError> {
    let pool = get_pool(&app)?
        .ok_or_else(|| IpcError::new("DB_NOT_INITIALIZED", "Database is not initialized"))?;
    let svc = CredentialService::new();
    svc.set_keys_dir(&pool, &path)
        .await
        .map_err(|e| IpcError::new("KEY_DIR_SET_FAILED", e))
}
