use std::sync::Mutex;
use tauri::{AppHandle, Manager};
use uuid::Uuid;

use crate::domain::files::models::FileEntry;
use crate::domain::files::provider::FileProvider;
use crate::domain::transfers::models::TransferDirection;
use crate::error::domain::DomainError;
use crate::error::ipc::IpcError;
use crate::domain::transfers::manager::TransferManager;
use crate::infrastructure::sftp::file_provider::SftpFileProvider;
use crate::state::{AppState, SessionManager};
use std::sync::Arc;

fn get_session_manager(app: &AppHandle) -> Result<Arc<SessionManager>, IpcError> {
    let state = app.state::<Mutex<AppState>>();
    let s = state
        .lock()
        .map_err(|e| IpcError::new("LOCK_ERROR", e.to_string()))?;
    Ok(s.session_manager.clone())
}

fn get_transfer_manager(app: &AppHandle) -> Result<Arc<TransferManager>, IpcError> {
    let state = app.state::<Mutex<AppState>>();
    let s = state
        .lock()
        .map_err(|e| IpcError::new("LOCK_ERROR", e.to_string()))?;
    let guard = s.transfer_manager
        .lock()
        .map_err(|e| IpcError::new("LOCK_ERROR", e.to_string()))?;
    guard
        .clone()
        .ok_or_else(|| IpcError::new("NOT_INITIALIZED", "Transfer manager not initialized"))
}

fn validate_remote_path(path: &str) -> Result<(), IpcError> {
    if path.contains('\0') {
        return Err(IpcError::new(
            "PATH_TRAVERSAL",
            "Remote path contains null byte",
        ));
    }
    Ok(())
}

async fn ensure_provider(
    session_manager: &SessionManager,
    session_id: &str,
) -> Result<SftpFileProvider, IpcError> {
    let sid = Uuid::parse_str(session_id)
        .map_err(|e| IpcError::new("INVALID_INPUT", e.to_string()))?;

    if session_manager.get_sftp_session(sid).await.is_none() {
        session_manager
            .open_sftp_for_session(sid)
            .await
            .map_err(|e| IpcError::new("SFTP_ERROR", e.to_string()))?;
    }

    let session = session_manager
        .get_sftp_session(sid)
        .await
        .ok_or_else(|| IpcError::new("SFTP_ERROR", "SFTP session not available"))?;

    Ok(SftpFileProvider::new(session))
}

fn domain_to_ipc(e: DomainError) -> IpcError {
    match &e {
        DomainError::FileNotFound(_) => IpcError::new("FILE_NOT_FOUND", e.to_string()),
        DomainError::Sftp(_) => IpcError::new("SFTP_ERROR", e.to_string()),
        _ => IpcError::new("INTERNAL", e.to_string()),
    }
}

#[tauri::command]
pub async fn get_sftp_home_directory(
    app: AppHandle,
    session_id: String,
) -> Result<String, IpcError> {
    let sid = Uuid::parse_str(&session_id)
        .map_err(|e| IpcError::new("INVALID_INPUT", e.to_string()))?;
    let sm = get_session_manager(&app)?;

    if let Some(cached) = sm.get_cached_home_dir(sid).await {
        tracing::debug!(session_id = %session_id, home_dir = %cached, "Returning cached home dir");
        return Ok(cached);
    }

    match ensure_provider(&sm, &session_id).await {
        Ok(provider) => match provider.canonicalize(".").await {
            Ok(path) => {
                tracing::debug!(session_id = %session_id, home_dir = %path, "Resolved remote home dir");
                sm.set_home_dir(sid, path.clone()).await;
                Ok(path)
            }
            Err(e) => {
                tracing::warn!(session_id = %session_id, error = %e, "Failed to canonicalize home dir, falling back to /");
                Ok("/".to_string())
            }
        },
        Err(e) => {
            tracing::warn!(session_id = %session_id, error = e.message, "Failed to open SFTP provider for home dir, falling back to /");
            Ok("/".to_string())
        }
    }
}

#[tauri::command]
pub async fn list_sftp_directory(
    app: AppHandle,
    session_id: String,
    path: String,
) -> Result<Vec<FileEntry>, IpcError> {
    validate_remote_path(&path)?;
    let sm = get_session_manager(&app)?;
    let provider = ensure_provider(&sm, &session_id).await?;
    provider.list_dir(&path).await.map_err(domain_to_ipc)
}

#[tauri::command]
pub async fn stat_remote_file(
    app: AppHandle,
    session_id: String,
    path: String,
) -> Result<FileEntry, IpcError> {
    validate_remote_path(&path)?;
    let sm = get_session_manager(&app)?;
    let provider = ensure_provider(&sm, &session_id).await?;
    provider.stat(&path).await.map_err(domain_to_ipc)
}

#[tauri::command]
pub async fn create_remote_directory(
    app: AppHandle,
    session_id: String,
    path: String,
) -> Result<(), IpcError> {
    validate_remote_path(&path)?;
    let sm = get_session_manager(&app)?;
    let provider = ensure_provider(&sm, &session_id).await?;
    provider.mkdir(&path).await.map_err(domain_to_ipc)
}

#[tauri::command]
pub async fn delete_remote_file(
    app: AppHandle,
    session_id: String,
    path: String,
) -> Result<(), IpcError> {
    validate_remote_path(&path)?;
    let sm = get_session_manager(&app)?;
    let provider = ensure_provider(&sm, &session_id).await?;
    provider.remove_file(&path).await.map_err(domain_to_ipc)
}

#[tauri::command]
pub async fn delete_remote_directory(
    app: AppHandle,
    session_id: String,
    path: String,
) -> Result<(), IpcError> {
    validate_remote_path(&path)?;
    let sm = get_session_manager(&app)?;
    let provider = ensure_provider(&sm, &session_id).await?;
    provider.remove_dir(&path).await.map_err(domain_to_ipc)
}

#[tauri::command]
pub async fn delete_remote_paths(
    app: AppHandle,
    session_id: String,
    paths: Vec<String>,
) -> Result<(), IpcError> {
    let sm = get_session_manager(&app)?;
    let provider = ensure_provider(&sm, &session_id).await?;

    tracing::info!(session_id = %session_id, count = paths.len(), "Batch deleting remote paths");

    let mut first_error: Option<IpcError> = None;

    for path in &paths {
        if let Err(e) = validate_remote_path(path) {
            if first_error.is_none() {
                first_error = Some(e);
            }
            continue;
        }

        let is_dir = match provider.stat(path).await {
            Ok(entry) => entry.is_dir,
            Err(e) => {
                tracing::warn!(path = %path, error = %e, "Failed to stat path during batch delete");
                if first_error.is_none() {
                    first_error = Some(domain_to_ipc(e));
                }
                continue;
            }
        };

        let result = if is_dir {
            provider.remove_dir_recursive(path).await
        } else {
            provider.remove_file(path).await
        };

        if let Err(e) = result {
            tracing::warn!(path = %path, error = %e, "Failed to delete path during batch delete");
            if first_error.is_none() {
                first_error = Some(domain_to_ipc(e));
            }
        }
    }

    if let Some(e) = first_error {
        Err(e)
    } else {
        Ok(())
    }
}

#[tauri::command]
pub async fn rename_remote_file(
    app: AppHandle,
    session_id: String,
    from: String,
    to: String,
) -> Result<(), IpcError> {
    validate_remote_path(&from)?;
    validate_remote_path(&to)?;
    let sm = get_session_manager(&app)?;
    let provider = ensure_provider(&sm, &session_id).await?;
    provider.rename(&from, &to).await.map_err(domain_to_ipc)
}

#[tauri::command]
pub async fn upload_file(
    app: AppHandle,
    session_id: String,
    local_path: String,
    remote_path: String,
) -> Result<String, IpcError> {
    validate_remote_path(&remote_path)?;
    let sid = Uuid::parse_str(&session_id)
        .map_err(|e| IpcError::new("INVALID_INPUT", e.to_string()))?;

    let sm = get_session_manager(&app)?;
    if sm.get_sftp_session(sid).await.is_none() {
        sm.open_sftp_for_session(sid)
            .await
            .map_err(|e| IpcError::new("SFTP_ERROR", e.to_string()))?;
    }

    let tm = get_transfer_manager(&app)?;
    let transfer_id = tm
        .start_transfer(sid, TransferDirection::Upload, local_path, remote_path)
        .await
        .map_err(|e| IpcError::new("TRANSFER_FAILED", e.to_string()))?;

    Ok(transfer_id.to_string())
}

#[tauri::command]
pub async fn download_file(
    app: AppHandle,
    session_id: String,
    remote_path: String,
    local_path: String,
) -> Result<String, IpcError> {
    validate_remote_path(&remote_path)?;
    let sid = Uuid::parse_str(&session_id)
        .map_err(|e| IpcError::new("INVALID_INPUT", e.to_string()))?;

    let sm = get_session_manager(&app)?;
    if sm.get_sftp_session(sid).await.is_none() {
        sm.open_sftp_for_session(sid)
            .await
            .map_err(|e| IpcError::new("SFTP_ERROR", e.to_string()))?;
    }

    let tm = get_transfer_manager(&app)?;
    let transfer_id = tm
        .start_transfer(sid, TransferDirection::Download, remote_path, local_path)
        .await
        .map_err(|e| IpcError::new("TRANSFER_FAILED", e.to_string()))?;

    Ok(transfer_id.to_string())
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PrepareDragResult {
    pub temp_dir: String,
    pub local_paths: Vec<String>,
}

#[tauri::command]
pub async fn prepare_drag_download(
    app: AppHandle,
    session_id: String,
    remote_paths: Vec<String>,
) -> Result<PrepareDragResult, IpcError> {
    for path in &remote_paths {
        validate_remote_path(path)?;
    }

    let sm = get_session_manager(&app)?;
    let provider = ensure_provider(&sm, &session_id).await?;

    let temp_id = uuid::Uuid::new_v4();
    let temp_dir = std::env::temp_dir().join(format!("klyra-drag-{}", temp_id));
    let temp_dir_str = temp_dir.to_string_lossy().to_string();

    tokio::fs::create_dir_all(&temp_dir)
        .await
        .map_err(|e| IpcError::new("IO_ERROR", format!("failed to create temp dir: {}", e)))?;

    tracing::info!(session_id = %session_id, temp_dir = %temp_dir_str, count = remote_paths.len(), "Preparing drag download");

    let mut local_paths: Vec<String> = Vec::new();

    for remote_path in &remote_paths {
        let entry = provider.stat(remote_path).await.map_err(|e| {
            let _ = tokio::fs::remove_dir_all(&temp_dir);
            domain_to_ipc(e)
        })?;

        let file_name = std::path::Path::new(remote_path)
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("file")
            .to_string();

        let local_child = temp_dir.join(&file_name);
        let local_child_str = local_child.to_string_lossy().to_string();

        if entry.is_dir {
            provider
                .download_dir_recursive(remote_path, &local_child_str, Box::new(|_, _| {}))
                .await
                .map_err(|e| {
                    let _ = tokio::fs::remove_dir_all(&temp_dir);
                    domain_to_ipc(e)
                })?;
        } else {
            provider
                .download(remote_path, &local_child_str, Box::new(|_, _| {}))
                .await
                .map_err(|e| {
                    let _ = tokio::fs::remove_dir_all(&temp_dir);
                    domain_to_ipc(e)
                })?;
        }

        local_paths.push(local_child_str);
    }

    tracing::info!(temp_dir = %temp_dir_str, count = local_paths.len(), "Drag download prepared");

    Ok(PrepareDragResult {
        temp_dir: temp_dir_str,
        local_paths,
    })
}

#[tauri::command]
pub async fn cleanup_drag_temp(temp_dir: String) -> Result<(), IpcError> {
    tracing::debug!(temp_dir = %temp_dir, "Cleaning up drag temp directory");
    match tokio::fs::remove_dir_all(&temp_dir).await {
        Ok(()) => tracing::debug!(temp_dir = %temp_dir, "Drag temp cleaned up"),
        Err(e) => tracing::warn!(temp_dir = %temp_dir, error = %e, "Failed to clean up drag temp"),
    }
    Ok(())
}