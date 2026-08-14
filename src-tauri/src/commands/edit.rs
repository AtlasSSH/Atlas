use std::path::Path;
use std::process::Command as StdCommand;
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

use notify::{EventKind, RecommendedWatcher, RecursiveMode, Watcher};
use serde::Serialize;
use tauri::{AppHandle, Manager};
use tauri_plugin_opener::OpenerExt;
use tokio::sync::mpsc;
use uuid::Uuid;

use crate::domain::files::edit_session::EditSession;
use crate::domain::files::provider::FileProvider;
use crate::domain::transfers::manager::TransferManager;
use crate::domain::transfers::models::TransferDirection;
use crate::error::ipc::IpcError;
use crate::events;
use crate::infrastructure::database::settings_repo;
use crate::infrastructure::sftp::file_provider::SftpFileProvider;
use crate::state::AppState;

fn get_pool(app: &AppHandle) -> Result<sqlx::SqlitePool, IpcError> {
    let state = app.state::<std::sync::Mutex<AppState>>();
    let s = state.lock().map_err(|e| IpcError::new("LOCK_ERROR", e.to_string()))?;
    s.db_clone()
}

fn get_session_manager(app: &AppHandle) -> Result<Arc<crate::state::SessionManager>, IpcError> {
    let state = app.state::<std::sync::Mutex<AppState>>();
    let s = state.lock().map_err(|e| IpcError::new("LOCK_ERROR", e.to_string()))?;
    Ok(s.session_manager.clone())
}

fn get_transfer_manager(app: &AppHandle) -> Result<Arc<TransferManager>, IpcError> {
    let state = app.state::<std::sync::Mutex<AppState>>();
    let s = state.lock().map_err(|e| IpcError::new("LOCK_ERROR", e.to_string()))?;
    let guard = s.transfer_manager.lock().map_err(|e| IpcError::new("LOCK_ERROR", e.to_string()))?;
    guard.clone().ok_or_else(|| IpcError::new("NOT_INITIALIZED", "Transfer manager not initialized"))
}

async fn ensure_provider(
    app: &AppHandle,
    session_id: Uuid,
) -> Result<SftpFileProvider, IpcError> {
    let sm = get_session_manager(app)?;
    if sm.get_sftp_session(session_id).await.is_none() {
        sm.open_sftp_for_session(session_id)
            .await
            .map_err(|e| IpcError::new("SFTP_ERROR", e.to_string()))?;
    }
    let session = sm
        .get_sftp_session(session_id)
        .await
        .ok_or_else(|| IpcError::new("SFTP_ERROR", "SFTP session not available"))?;
    Ok(SftpFileProvider::new(session))
}

fn domain_to_ipc(e: crate::error::domain::DomainError) -> IpcError {
    match &e {
        crate::error::domain::DomainError::FileNotFound(_) => {
            IpcError::new("FILE_NOT_FOUND", e.to_string())
        }
        crate::error::domain::DomainError::Sftp(_) => IpcError::new("SFTP_ERROR", e.to_string()),
        _ => IpcError::new("INTERNAL", e.to_string()),
    }
}

fn temp_file_path(remote_path: &str) -> std::path::PathBuf {
    let ext = Path::new(remote_path)
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("");
    let id = Uuid::new_v4().simple().to_string();
    let filename = if ext.is_empty() {
        format!("klyra-edit-{}", id)
    } else {
        format!("klyra-edit-{}.{}", id, ext)
    };
    std::env::temp_dir().join(filename)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EditResult {
    pub edit_id: String,
    pub download_transfer_id: String,
}

#[tauri::command]
pub async fn edit_remote_file(
    app: AppHandle,
    session_id: String,
    remote_path: String,
) -> Result<EditResult, IpcError> {
    if remote_path.contains('\0') {
        return Err(IpcError::new(
            "PATH_TRAVERSAL",
            "Remote path contains null byte",
        ));
    }

    let sid = Uuid::parse_str(&session_id)
        .map_err(|e| IpcError::new("INVALID_INPUT", e.to_string()))?;

    // Duplicate check: if same file is already being edited, force-cancel the old session
    // and proceed with a fresh edit. This handles both cases:
    //   - Editor still open (cancel == false): force-cancel, no unsaved upload
    //   - Editor exited but session not cleaned up (cancel == true): stale, remove it
    let mut upload_tid_to_cancel = None;
    let mut old_temp_path = None;
    {
        let state = app.state::<std::sync::Mutex<AppState>>();
        let s = state.lock().map_err(|e| IpcError::new("LOCK_ERROR", e.to_string()))?;
        let mut sessions = s
            .edit_sessions
            .lock()
            .map_err(|e| IpcError::new("LOCK_ERROR", e.to_string()))?;
        let mut to_remove = None;
        for (key, existing) in sessions.iter() {
            if existing.session_id == sid && existing.remote_path == remote_path {
                // Force-cancel the old session
                existing.cancel.store(true, Ordering::Relaxed);
                existing.force_stopped.store(true, Ordering::Relaxed);
                // Extract any ongoing upload transfer ID for cancellation outside the lock
                if let Ok(mut tid) = existing.current_upload_transfer_id.lock() {
                    upload_tid_to_cancel = tid.take();
                }
                old_temp_path = Some(existing.temp_path.clone());
                to_remove = Some(*key);
                break;
            }
        }
        if let Some(key) = to_remove {
            sessions.remove(&key);
        }
    }

    // Cancel any ongoing upload transfer (outside the lock to avoid non-Send issues)
    if let Some(upload_tid) = upload_tid_to_cancel {
        if let Ok(tm) = get_transfer_manager(&app) {
            let _ = tm.cancel_transfer(upload_tid).await;
        }
    }

    // Delete old temp file to prevent stale watcher from uploading it
    if let Some(old_path) = old_temp_path {
        if old_path.exists() {
            let _ = std::fs::remove_file(&old_path);
        }
    }

    // Stat the remote file to ensure it's not a directory
    let provider = ensure_provider(&app, sid).await?;
    let stat = provider.stat(&remote_path).await.map_err(domain_to_ipc)?;
    if stat.is_dir {
        return Err(IpcError::new(
            "INVALID_INPUT",
            "Cannot edit a directory",
        ));
    }

    // Read editor path from settings
    let pool = get_pool(&app)?;
    let editor_path = settings_repo::get_setting(&pool, "sftp_external_editor_path")
        .await
        .ok()
        .flatten()
        .unwrap_or_default();

    tracing::info!(editor_path = %editor_path, "Edit remote file: editor path from settings");

    // Create temp file path
    let temp_path = temp_file_path(&remote_path);

    // Derive label for transfer panel
    let filename = remote_path.rsplit('/').next().unwrap_or(&remote_path);
    let label = format!("Edit: {}", filename);

    // Start download via TransferManager (appears in transfer panel with progress)
    let tm = get_transfer_manager(&app)?;
    let download_transfer_id = tm
        .start_transfer(
            sid,
            TransferDirection::Download,
            temp_path.to_string_lossy().to_string(),
            remote_path.clone(),
            Some(label.clone()),
        )
        .await
        .map_err(|e| IpcError::new("TRANSFER_FAILED", e.to_string()))?;

    let edit_id = Uuid::new_v4();
    let download_tid = download_transfer_id;

    // Spawn background task: wait for download, then launch editor + start watcher
    let app_handle = app.clone();
    let remote_path_clone = remote_path.clone();
    let temp_path_clone = temp_path.clone();
    let editor_path_clone = editor_path.clone();
    let label_clone = label.clone();

    tokio::spawn(async move {
        // Wait for download to complete
        if let Err(e) = tm.wait_for_completion(download_tid).await {
            tracing::warn!(error = %e, remote = %remote_path_clone, "Edit download failed");
            events::emit_edit_error(
                &app_handle,
                edit_id,
                sid,
                &remote_path_clone,
                &format!("Download failed: {}", e),
            );
            // Clean up temp file if it exists
            let _ = tokio::fs::remove_file(&temp_path_clone).await;
            return;
        }

        // Launch editor
        let child = if !editor_path_clone.is_empty() {
            match StdCommand::new(&editor_path_clone)
                .arg(&temp_path_clone)
                .spawn()
            {
                Ok(c) => Some(c),
                Err(e) => {
                    tracing::error!(error = %e, editor = %editor_path_clone, "Failed to launch editor");
                    events::emit_edit_error(
                        &app_handle,
                        edit_id,
                        sid,
                        &remote_path_clone,
                        &format!("Failed to launch editor '{}': {}", editor_path_clone, e),
                    );
                    let _ = tokio::fs::remove_file(&temp_path_clone).await;
                    return;
                }
            }
        } else {
            match app_handle.opener().open_path(
                temp_path_clone.to_string_lossy().as_ref(),
                None::<&str>,
            ) {
                Ok(()) => None,
                Err(e) => {
                    tracing::error!(error = %e, "Failed to open system editor");
                    events::emit_edit_error(
                        &app_handle,
                        edit_id,
                        sid,
                        &remote_path_clone,
                        &format!("Failed to open system editor: {}", e),
                    );
                    let _ = tokio::fs::remove_file(&temp_path_clone).await;
                    return;
                }
            }
        };

        // Register edit session
        let cancel = Arc::new(AtomicBool::new(false));
        let force_stopped = Arc::new(AtomicBool::new(false));
        let session = EditSession {
            edit_id,
            session_id: sid,
            remote_path: remote_path_clone.clone(),
            temp_path: temp_path_clone.clone(),
            cancel: cancel.clone(),
            force_stopped: force_stopped.clone(),
            current_upload_transfer_id: std::sync::Mutex::new(None),
        };

        {
            let state = app_handle.state::<std::sync::Mutex<AppState>>();
            if let Ok(s) = state.lock() {
                if let Ok(mut sessions) = s.edit_sessions.lock() {
                    sessions.insert(edit_id, session);
                }
            };
        }

        // Notify frontend that a new edit session is active
        events::emit_edit_session_started(
            &app_handle,
            edit_id,
            sid,
            &remote_path_clone,
            &temp_path_clone.to_string_lossy(),
        );

        // Start watcher
        run_watcher(
            app_handle,
            edit_id,
            sid,
            remote_path_clone,
            temp_path_clone,
            cancel,
            force_stopped,
            child,
            label_clone,
        )
        .await;
    });

    Ok(EditResult {
        edit_id: edit_id.to_string(),
        download_transfer_id: download_transfer_id.to_string(),
    })
}

async fn run_watcher(
    app: AppHandle,
    edit_id: Uuid,
    session_id: Uuid,
    remote_path: String,
    temp_path: std::path::PathBuf,
    cancel: Arc<AtomicBool>,
    force_stopped: Arc<AtomicBool>,
    child: Option<std::process::Child>,
    label: String,
) {
    let parent_dir = temp_path.parent().map(|p| p.to_path_buf());
    let parent_dir = match parent_dir {
        Some(d) => d,
        None => {
            tracing::error!(?temp_path, "Cannot determine parent directory for watcher");
            return;
        }
    };

    // Clone temp_path for the watcher closure (the original is used in the main loop)
    let temp_path_for_watcher = temp_path.clone();

    // Set up notify watcher on parent directory
    let (tx, mut rx) = mpsc::channel::<()>(32);

    let mut watcher = match RecommendedWatcher::new(
        move |res: Result<notify::Event, notify::Error>| {
            if let Ok(event) = res {
                if !matches!(event.kind, EventKind::Modify(_)) {
                    return;
                }
                let matches_our_file = event.paths.iter().any(|p| p == &temp_path_for_watcher);
                if matches_our_file {
                    let _ = tx.blocking_send(());
                }
            }
        },
        notify::Config::default(),
    ) {
        Ok(w) => w,
        Err(e) => {
            tracing::error!(error = %e, "Failed to create file watcher");
            events::emit_edit_error(&app, edit_id, session_id, &remote_path, &format!("Watcher error: {}", e));
            return;
        }
    };

    if let Err(e) = watcher.watch(&parent_dir, RecursiveMode::NonRecursive) {
        tracing::error!(error = %e, "Failed to watch directory");
        events::emit_edit_error(&app, edit_id, session_id, &remote_path, &format!("Watcher error: {}", e));
        return;
    }

    // If we have a child process, spawn a blocking task to wait for it
    let child_wait_task = if let Some(mut child_handle) = child {
        let cancel_for_wait = cancel.clone();
        Some(tokio::task::spawn_blocking(move || {
            let status = child_handle.wait();
            cancel_for_wait.store(true, Ordering::Relaxed);
            status
        }))
    } else {
        None
    };

    // Main watcher loop with debounce
    let mut debounce: Option<std::pin::Pin<Box<tokio::time::Sleep>>> = None;

    loop {
        if cancel.load(Ordering::Relaxed) {
            break;
        }

        tokio::select! {
            _ = rx.recv() => {
                // File modified — reset debounce
                debounce = Some(Box::pin(tokio::time::sleep(Duration::from_millis(500))));
            }
            _ = async {
                if let Some(sleep) = debounce.as_mut() {
                    sleep.as_mut().await;
                } else {
                    std::future::pending::<()>().await;
                }
            } => {
                // Debounce elapsed — perform upload (unless cancelled)
                debounce = None;
                if !cancel.load(Ordering::Relaxed) {
                    perform_upload(&app, edit_id, session_id, &remote_path, &temp_path, &label).await;
                }
            }
            _ = tokio::time::sleep(Duration::from_millis(200)) => {
                // Periodic check for cancel flag (child exit sets it)
            }
        }
    }

    // Wait for child wait task with a short timeout.
    // If the editor exited normally, the task completes immediately.
    // If the editor is still running (force-cancel), timeout and move on
    // — the spawn_blocking task continues harmlessly in the background.
    let mut editor_exited_normally = true;
    if let Some(task) = child_wait_task {
        match tokio::time::timeout(Duration::from_millis(500), task).await {
            Ok(_) => {}
            Err(_) => {
                editor_exited_normally = false;
            }
        }
    }

    // Remove session from state BEFORE final upload to avoid stale session blocking re-editing
    {
        let state = app.state::<std::sync::Mutex<AppState>>();
        if let Ok(s) = state.lock() {
            if let Ok(mut sessions) = s.edit_sessions.lock() {
                sessions.remove(&edit_id);
            }
        };
    }

    // Final upload only if the editor exited normally and was not force-stopped.
    // When force-cancelled/stopped, we discard unsaved changes — the temp file is deleted below.
    if editor_exited_normally && !force_stopped.load(Ordering::Relaxed) && temp_path.exists() {
        perform_upload(&app, edit_id, session_id, &remote_path, &temp_path, &label).await;
    }

    // Clean up temp file
    if temp_path.exists() {
        if let Err(e) = std::fs::remove_file(&temp_path) {
            tracing::warn!(error = %e, ?temp_path, "Failed to remove temp file");
        }
    }

    // Drop watcher to stop watching
    drop(watcher);

    events::emit_edit_stopped(&app, edit_id, session_id, &remote_path);
}

async fn perform_upload(
    app: &AppHandle,
    edit_id: Uuid,
    session_id: Uuid,
    remote_path: &str,
    temp_path: &std::path::Path,
    label: &str,
) {
    if !temp_path.exists() {
        tracing::info!("Temp file no longer exists, skipping upload");
        return;
    }

    let tm = match get_transfer_manager(app) {
        Ok(tm) => tm,
        Err(e) => {
            tracing::warn!(error = e.message, "Failed to get transfer manager for edit upload");
            events::emit_edit_error(app, edit_id, session_id, remote_path, &e.message);
            return;
        }
    };

    let upload_transfer_id = match tm
        .start_transfer(
            session_id,
            TransferDirection::Upload,
            temp_path.to_string_lossy().to_string(),
            remote_path.to_string(),
            Some(label.to_string()),
        )
        .await
    {
        Ok(id) => id,
        Err(e) => {
            let msg = e.to_string();
            tracing::warn!(error = %msg, remote = %remote_path, "Failed to start edit upload transfer");
            events::emit_edit_error(app, edit_id, session_id, remote_path, &msg);
            return;
        }
    };

    // Store the upload transfer_id in the edit session so stop_edit_file can cancel it
    {
        let state = app.state::<std::sync::Mutex<AppState>>();
        if let Ok(s) = state.lock() {
            if let Ok(sessions) = s.edit_sessions.lock() {
                if let Some(session) = sessions.get(&edit_id) {
                    if let Ok(mut tid) = session.current_upload_transfer_id.lock() {
                        *tid = Some(upload_transfer_id);
                    }
                }
            }
        };
    }

    // Emit edit:transfer_started so frontend can add the upload to the transfer panel
    events::emit_edit_transfer_started(
        app,
        edit_id,
        session_id,
        upload_transfer_id,
        "upload",
        remote_path,
        label,
    );

    // Wait for upload with timeout
    match tokio::time::timeout(
        Duration::from_secs(30),
        tm.wait_for_completion(upload_transfer_id),
    )
    .await
    {
        Ok(Ok(())) => {
            tracing::info!(remote = %remote_path, "Edit re-upload complete");
            events::emit_edit_uploaded(app, edit_id, session_id, remote_path);
        }
        Ok(Err(e)) => {
            let msg = e.to_string();
            tracing::warn!(error = %msg, remote = %remote_path, "Edit re-upload failed");
            events::emit_edit_error(app, edit_id, session_id, remote_path, &msg);
        }
        Err(_) => {
            tracing::warn!(remote = %remote_path, "Edit re-upload timed out after 30s");
            events::emit_edit_error(app, edit_id, session_id, remote_path, "Upload timed out");
            let _ = tm.cancel_transfer(upload_transfer_id).await;
        }
    }

    // Clear the upload transfer_id from the session
    {
        let state = app.state::<std::sync::Mutex<AppState>>();
        if let Ok(s) = state.lock() {
            if let Ok(sessions) = s.edit_sessions.lock() {
                if let Some(session) = sessions.get(&edit_id) {
                    if let Ok(mut tid) = session.current_upload_transfer_id.lock() {
                        *tid = None;
                    }
                }
            }
        };
    }
}

#[tauri::command]
pub async fn stop_edit_file(
    app: AppHandle,
    edit_id: String,
) -> Result<(), IpcError> {
    let eid = Uuid::parse_str(&edit_id)
        .map_err(|e| IpcError::new("INVALID_INPUT", e.to_string()))?;

    let upload_tid = {
        let state = app.state::<std::sync::Mutex<AppState>>();
        let s = state.lock().map_err(|e| IpcError::new("LOCK_ERROR", e.to_string()))?;
        let sessions = s
            .edit_sessions
            .lock()
            .map_err(|e| IpcError::new("LOCK_ERROR", e.to_string()))?;

        if let Some(session) = sessions.get(&eid) {
            session.cancel.store(true, Ordering::Relaxed);
            session.force_stopped.store(true, Ordering::Relaxed);
            session
                .current_upload_transfer_id
                .lock()
                .ok()
                .and_then(|mut tid| tid.take())
        } else {
            None
        }
    };

    // Cancel any ongoing upload transfer
    if let Some(tid) = upload_tid {
        if let Ok(tm) = get_transfer_manager(&app) {
            let _ = tm.cancel_transfer(tid).await;
        }
    }

    Ok(())
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EditSessionInfo {
    pub edit_id: String,
    pub session_id: String,
    pub remote_path: String,
    pub temp_path: String,
    pub editor_running: bool,
}

#[tauri::command]
pub async fn list_edit_sessions(
    app: AppHandle,
    session_id: String,
) -> Result<Vec<EditSessionInfo>, IpcError> {
    let sid = Uuid::parse_str(&session_id)
        .map_err(|e| IpcError::new("INVALID_INPUT", e.to_string()))?;

    let state = app.state::<std::sync::Mutex<AppState>>();
    let s = state.lock().map_err(|e| IpcError::new("LOCK_ERROR", e.to_string()))?;
    let sessions = s
        .edit_sessions
        .lock()
        .map_err(|e| IpcError::new("LOCK_ERROR", e.to_string()))?;

    let result = sessions
        .iter()
        .filter(|(_, session)| session.session_id == sid)
        .map(|(_, session)| EditSessionInfo {
            edit_id: session.edit_id.to_string(),
            session_id: session.session_id.to_string(),
            remote_path: session.remote_path.clone(),
            temp_path: session.temp_path.to_string_lossy().to_string(),
            editor_running: !session.cancel.load(Ordering::Relaxed),
        })
        .collect();

    Ok(result)
}

#[tauri::command]
pub async fn reopen_edit_file(
    app: AppHandle,
    edit_id: String,
) -> Result<(), IpcError> {
    let eid = Uuid::parse_str(&edit_id)
        .map_err(|e| IpcError::new("INVALID_INPUT", e.to_string()))?;

    let temp_path = {
        let state = app.state::<std::sync::Mutex<AppState>>();
        let s = state.lock().map_err(|e| IpcError::new("LOCK_ERROR", e.to_string()))?;
        let sessions = s
            .edit_sessions
            .lock()
            .map_err(|e| IpcError::new("LOCK_ERROR", e.to_string()))?;
        sessions
            .get(&eid)
            .map(|session| session.temp_path.clone())
            .ok_or_else(|| IpcError::new("NOT_FOUND", "Edit session not found"))?
    };

    let pool = get_pool(&app)?;
    let editor_path = settings_repo::get_setting(&pool, "sftp_external_editor_path")
        .await
        .ok()
        .flatten()
        .unwrap_or_default();

    if !editor_path.is_empty() {
        StdCommand::new(&editor_path)
            .arg(&temp_path)
            .spawn()
            .map_err(|e| IpcError::new("EDITOR_LAUNCH_FAILED", format!("Failed to launch editor '{}': {}", editor_path, e)))?;
    } else {
        app.opener()
            .open_path(temp_path.to_string_lossy().as_ref(), None::<&str>)
            .map_err(|e| IpcError::new("EDITOR_LAUNCH_FAILED", format!("Failed to open system editor: {}", e)))?;
    }

    Ok(())
}
