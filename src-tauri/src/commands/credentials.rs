use crate::error::ipc::IpcError;
use crate::state::AppState;
use crate::domain::credentials::store::CredentialStore;
use crate::infrastructure::ssh::auth::PassphraseResponse;
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Manager};

fn get_session_manager(app: &AppHandle) -> Result<Arc<crate::state::SessionManager>, IpcError> {
    let state = app.state::<Mutex<AppState>>();
    let s = state.lock().map_err(|e| IpcError::new("LOCK_ERROR", e.to_string()))?;
    Ok(s.session_manager.clone())
}

fn get_credential_store(app: &AppHandle) -> Result<Arc<crate::infrastructure::credentials::keyring_store::CachedKeyringStore>, IpcError> {
    let state = app.state::<Mutex<AppState>>();
    let s = state.lock().map_err(|e| IpcError::new("LOCK_ERROR", e.to_string()))?;
    Ok(s.sync_credential_store.clone())
}

#[tauri::command]
pub async fn store_credential(app: AppHandle, credential_id: String, secret: String) -> Result<(), IpcError> {
    let store = get_credential_store(&app)?;
    store.store_credential(&credential_id, &secret).await.map_err(|e| IpcError::new("CREDENTIAL_STORE_FAILED", e.to_string()))
}

#[tauri::command]
pub async fn delete_credential(app: AppHandle, credential_id: String) -> Result<(), IpcError> {
    let store = get_credential_store(&app)?;
    store.delete_credential(&credential_id).await.map_err(|e| IpcError::new("CREDENTIAL_DELETE_FAILED", e.to_string()))
}

#[tauri::command]
pub async fn has_credential(app: AppHandle, credential_id: String) -> Result<bool, IpcError> {
    let store = get_credential_store(&app)?;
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

#[tauri::command]
pub async fn confirm_passphrase(
    app: AppHandle,
    request_id: String,
    passphrase: Option<String>,
    remember: bool,
) -> Result<(), IpcError> {
    let session_manager = get_session_manager(&app)?;
    let response = match passphrase {
        Some(p) => PassphraseResponse::Passphrase { passphrase: p, remember },
        None => PassphraseResponse::Cancelled,
    };
    let resolved = session_manager.passphrase_handle().resolve(&request_id, response);
    if resolved {
        Ok(())
    } else {
        Err(IpcError::new("PASSPHRASE_NOT_FOUND", "No pending passphrase request with that ID"))
    }
}
