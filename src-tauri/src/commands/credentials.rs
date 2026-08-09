use crate::error::ipc::IpcError;
use crate::state::AppState;
use crate::infrastructure::credentials::keyring_store::KeyringStore;
use crate::domain::credentials::store::CredentialStore;
use std::sync::Mutex;
use tauri::{AppHandle, Manager};

#[tauri::command]
pub async fn store_credential(_app: AppHandle, credential_id: String, secret: String) -> Result<(), IpcError> {
    let store = KeyringStore::new();
    store.store_credential(&credential_id, &secret).await.map_err(|e| IpcError::new("CREDENTIAL_STORE_FAILED", e.to_string()))
}

#[tauri::command]
pub async fn delete_credential(_app: AppHandle, credential_id: String) -> Result<(), IpcError> {
    let store = KeyringStore::new();
    store.delete_credential(&credential_id).await.map_err(|e| IpcError::new("CREDENTIAL_DELETE_FAILED", e.to_string()))
}

#[tauri::command]
pub async fn has_credential(_app: AppHandle, credential_id: String) -> Result<bool, IpcError> {
    let store = KeyringStore::new();
    store.has_credential(&credential_id).await.map_err(|e| IpcError::new("CREDENTIAL_CHECK_FAILED", e.to_string()))
}

#[tauri::command]
pub async fn clear_session_credentials(app: AppHandle) -> Result<(), IpcError> {
    let state = app.state::<Mutex<AppState>>();
    let s = state.lock().map_err(|e| IpcError::new("LOCK_ERROR", e.to_string()))?;
    s.credential_service.clear_session_credentials();
    Ok(())
}

#[tauri::command]
pub async fn forget_cached_passphrase(app: AppHandle, key_path: String) -> Result<(), IpcError> {
    let state = app.state::<Mutex<AppState>>();
    let s = state.lock().map_err(|e| IpcError::new("LOCK_ERROR", e.to_string()))?;
    s.credential_service.forget_cached_passphrase(&key_path);
    Ok(())
}
