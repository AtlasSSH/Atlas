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

fn shell_quote(s: &str) -> String {
    format!("'{}'", s.replace('\'', "'\\''"))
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
pub async fn create_remote_file(
    app: AppHandle,
    session_id: String,
    path: String,
) -> Result<(), IpcError> {
    validate_remote_path(&path)?;
    let sm = get_session_manager(&app)?;
    let provider = ensure_provider(&sm, &session_id).await?;
    if provider.stat(&path).await.is_ok() {
        return Err(IpcError::new("FILE_EXISTS", "File already exists"));
    }
    provider.create_file(&path).await.map_err(domain_to_ipc)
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

    tracing::info!(session_id = %session_id, count = paths.len(), "Batch deleting remote paths");

    // Fast path: try rm -rf via SSH exec (single round-trip, server-side).
    // Falls back to SFTP per-path deletion if exec fails (e.g. Windows OpenSSH).
    let sid = Uuid::parse_str(&session_id)
        .map_err(|e| IpcError::new("INVALID_INPUT", e.to_string()))?;

    let quoted: Vec<String> = paths.iter().map(|p| shell_quote(p)).collect();
    let command = format!("rm -rf {}", quoted.join(" "));

    match sm.exec_for_session(sid, &command).await {
        Ok((_stdout, _stderr, exit_code)) if exit_code == 0 => {
            tracing::info!(session_id = %session_id, "Batch delete via rm -rf succeeded");
            return Ok(());
        }
        Ok((_, stderr, exit_code)) => {
            tracing::warn!(session_id = %session_id, exit_code, stderr = %stderr, "rm -rf failed, falling back to SFTP per-path deletion");
        }
        Err(e) => {
            tracing::warn!(session_id = %session_id, error = %e, "SSH exec failed, falling back to SFTP per-path deletion");
        }
    }

    // Fallback: SFTP per-path deletion with cancellation support.
    let provider = ensure_provider(&sm, &session_id).await?;

    let cancel_token = tokio_util::sync::CancellationToken::new();
    sm.register_delete_cancel(sid, cancel_token.clone()).await;

    let mut first_error: Option<IpcError> = None;

    for path in &paths {
        if cancel_token.is_cancelled() {
            tracing::info!(session_id = %session_id, "Delete operation cancelled by user");
            break;
        }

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
            provider.remove_dir_recursive_cancellable(path, &cancel_token).await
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

    sm.remove_delete_cancel(sid).await;

    if let Some(e) = first_error {
        Err(e)
    } else {
        Ok(())
    }
}

#[tauri::command]
pub async fn cancel_delete_operation(
    app: AppHandle,
    session_id: String,
) -> Result<(), IpcError> {
    let sid = Uuid::parse_str(&session_id)
        .map_err(|e| IpcError::new("INVALID_INPUT", e.to_string()))?;
    let sm = get_session_manager(&app)?;
    sm.cancel_delete(sid).await;
    Ok(())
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
        .start_transfer(sid, TransferDirection::Upload, local_path, remote_path, None)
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
        .start_transfer(sid, TransferDirection::Download, local_path, remote_path, None)
        .await
        .map_err(|e| IpcError::new("TRANSFER_FAILED", e.to_string()))?;

    Ok(transfer_id.to_string())
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SftpDragItem {
    pub remote_path: String,
    pub name: String,
    pub is_dir: bool,
    pub size: Option<u64>,
}

#[tauri::command]
pub async fn start_sftp_drag(
    app: AppHandle,
    session_id: String,
    items: Vec<SftpDragItem>,
    transfer_ids: Vec<String>,
) -> Result<(), IpcError> {
    for item in &items {
        validate_remote_path(&item.remote_path)?;
    }

    if items.is_empty() {
        return Ok(());
    }

    let sm = get_session_manager(&app)?;

    let sid = Uuid::parse_str(&session_id)
        .map_err(|e| IpcError::new("INVALID_INPUT", e.to_string()))?;

    let sftp = sm
        .get_sftp_session(sid)
        .await
        .ok_or_else(|| IpcError::new("SFTP_ERROR", "SFTP session not available"))?;

    #[cfg(any(windows, target_os = "macos"))]
    let has_dirs = items.iter().any(|item| item.is_dir);

    #[cfg(any(windows, target_os = "macos"))]
    let parsed_transfer_ids: Vec<Option<Uuid>> = transfer_ids
        .iter()
        .map(|id| Uuid::parse_str(id).ok())
        .collect();

    #[cfg(windows)]
    let mut drag_files: Vec<crate::infrastructure::platform::DragFileInfo> = Vec::new();

    #[cfg(windows)]
    if has_dirs {
        let provider = ensure_provider(&sm, &session_id).await?;
        for item in &items {
            if item.is_dir {
                flatten_directory(
                    &provider,
                    &item.remote_path,
                    &item.name,
                    &mut drag_files,
                )
                .await
                .map_err(domain_to_ipc)?;
            } else {
                let tid = parsed_transfer_ids.get(drag_files.len()).copied().flatten();
                drag_files.push(
                    crate::infrastructure::platform::DragFileInfo {
                        remote_path: item.remote_path.clone(),
                        display_name: item.name.clone(),
                        size: item.size.unwrap_or(0),
                        modified: None,
                        transfer_id: tid,
                    },
                );
            }
        }
    } else {
        for (i, item) in items.iter().enumerate() {
            let tid = parsed_transfer_ids.get(i).copied().flatten();
            drag_files.push(
                crate::infrastructure::platform::DragFileInfo {
                    remote_path: item.remote_path.clone(),
                    display_name: item.name.clone(),
                    size: item.size.unwrap_or(0),
                    modified: None,
                    transfer_id: tid,
                },
            );
        }
    }

    tracing::info!(session_id = %session_id, count = items.len(), "Starting SFTP drag-out");

    let window = app
        .get_webview_window("main")
        .ok_or_else(|| IpcError::new("WINDOW_ERROR", "main window not found"))?;

    #[cfg(windows)]
    {
        let hwnd = window
            .hwnd()
            .map_err(|e| IpcError::new("WINDOW_ERROR", e.to_string()))?;

        let runtime = tokio::runtime::Handle::current();

        let drag_ended_items: Vec<crate::events::DragEndedItem> = items
            .iter()
            .map(|item| crate::events::DragEndedItem {
                remote_path: item.remote_path.clone(),
                name: item.name.clone(),
                is_dir: item.is_dir,
            })
            .collect();

        crate::infrastructure::platform::drag_drop::run_drag_on_sta_thread(
            hwnd.0 as *mut std::ffi::c_void,
            drag_files,
            sftp,
            runtime,
            app.clone(),
            sid,
            drag_ended_items,
        )
        .map_err(|e| IpcError::new("DRAG_FAILED", e))?;
    }

    #[cfg(target_os = "macos")]
    {
        use crate::infrastructure::platform::drag_drop::{
            download_files_to_temp, DragDownloadItem,
        };
        use std::sync::mpsc;

        let provider = if has_dirs {
            Some(ensure_provider(&sm, &session_id).await?)
        } else {
            None
        };

        let mut groups: Vec<DragDownloadItem> = Vec::with_capacity(items.len());
        for (i, item) in items.iter().enumerate() {
            let tid = parsed_transfer_ids.get(i).copied().flatten();
            if item.is_dir {
                let provider = provider
                    .as_ref()
                    .expect("provider present when dragging directories");
                let mut children = Vec::new();
                flatten_directory(provider, &item.remote_path, &item.name, &mut children)
                    .await
                    .map_err(domain_to_ipc)?;
                groups.push(DragDownloadItem {
                    display_name: item.name.clone(),
                    is_dir: true,
                    transfer_id: tid,
                    files: children,
                });
            } else {
                groups.push(DragDownloadItem {
                    display_name: item.name.clone(),
                    is_dir: false,
                    transfer_id: tid,
                    files: vec![crate::infrastructure::platform::DragFileInfo {
                        remote_path: item.remote_path.clone(),
                        display_name: item.name.clone(),
                        size: item.size.unwrap_or(0),
                        modified: None,
                        transfer_id: tid,
                    }],
                });
            }
        }

        let promise_mode = std::env::var_os("ATLAS_DRAG_PROMISES")
            .map(|v| v != "0")
            .unwrap_or(true);

        if promise_mode {
            let prefetch = crate::infrastructure::platform::drag_drop::create_prefetch(
                &groups, &sftp, &app, sid,
            )
            .map_err(|e| IpcError::new("DRAG_FAILED", e))?;

            let (tx, rx) = mpsc::channel();
            let prefetch_for_drag = prefetch.clone();

            let webview_result = window.with_webview(move |webview| {
                let ns_window_ptr = webview.ns_window();
                let result = crate::infrastructure::platform::drag_drop::run_promises_drag_on_main_thread(
                    ns_window_ptr,
                    groups,
                    prefetch_for_drag,
                    app.clone(),
                    sid,
                );
                let _ = tx.send(result);
            });

            if let Err(e) = webview_result {
                prefetch.cancel.cancel();
                let _ = std::fs::remove_dir_all(&prefetch.temp_dir);
                return Err(IpcError::new("DRAG_FAILED", e.to_string()));
            }

            match rx.recv() {
                Ok(Ok(())) => {}
                Ok(Err(e)) => {
                    prefetch.cancel.cancel();
                    let _ = std::fs::remove_dir_all(&prefetch.temp_dir);
                    return Err(IpcError::new("DRAG_FAILED", e));
                }
                Err(e) => {
                    prefetch.cancel.cancel();
                    let _ = std::fs::remove_dir_all(&prefetch.temp_dir);
                    return Err(IpcError::new("DRAG_FAILED", e.to_string()));
                }
            }
        } else {
            let outcome = download_files_to_temp(&groups, &sftp, &app, sid)
                .await
                .map_err(|e| IpcError::new("DRAG_FAILED", e))?;

            let (tx, rx) = mpsc::channel();
            let temp_dir = outcome.temp_dir.clone();

            window
                .with_webview(move |webview| {
                    let ns_window_ptr = webview.ns_window();
                    let result = crate::infrastructure::platform::drag_drop::run_drag_on_main_thread(
                        ns_window_ptr,
                        outcome.drag_paths,
                        outcome.temp_dir,
                        app.clone(),
                    );
                    if result.is_err() {
                        let _ = std::fs::remove_dir_all(&temp_dir);
                    }
                    let _ = tx.send(result);
                })
                .map_err(|e| IpcError::new("DRAG_FAILED", e.to_string()))?;

            rx.recv()
                .map_err(|e| IpcError::new("DRAG_FAILED", e.to_string()))?
                .map_err(|e| IpcError::new("DRAG_FAILED", e))?;
        }
    }

    #[cfg(not(any(windows, target_os = "macos")))]
    {
        let _ = (window, sftp, app, sid, transfer_ids);
        tracing::warn!("SFTP drag-out is not supported on this platform");
    }

    Ok(())
}

#[cfg(any(windows, target_os = "macos"))]
async fn flatten_directory(
    provider: &SftpFileProvider,
    remote_path: &str,
    display_prefix: &str,
    out: &mut Vec<crate::infrastructure::platform::DragFileInfo>,
) -> Result<(), DomainError> {
    let entries = provider.list_dir(remote_path).await?;

    for entry in &entries {
        if entry.is_symlink {
            continue;
        }

        let child_display = format!("{}/{}", display_prefix, entry.name);

        if entry.is_dir {
            Box::pin(flatten_directory(provider, &entry.path, &child_display, out)).await?;
        } else {
            out.push(
                crate::infrastructure::platform::DragFileInfo {
                    remote_path: entry.path.clone(),
                    display_name: child_display,
                    size: entry.size.unwrap_or(0),
                    modified: entry.modified,
                    transfer_id: None,
                },
            );
        }
    }

    Ok(())
}