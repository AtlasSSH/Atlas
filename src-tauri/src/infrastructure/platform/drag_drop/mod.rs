#[cfg(windows)]
mod windows;

#[cfg(windows)]
pub use windows::run_drag_on_sta_thread;

#[cfg(target_os = "macos")]
mod macos;

#[cfg(target_os = "macos")]
pub use macos::{cancel_drag_transfer, run_drag_on_main_thread, run_promises_drag_on_main_thread};

#[cfg(target_os = "macos")]
use std::path::{Path, PathBuf};
#[cfg(target_os = "macos")]
use std::sync::Arc;
#[cfg(target_os = "macos")]
use russh_sftp::client::SftpSession;
#[cfg(target_os = "macos")]
use tauri::AppHandle;
#[cfg(target_os = "macos")]
use tokio::io::{AsyncReadExt, AsyncWriteExt};
#[cfg(target_os = "macos")]
use tokio_util::sync::CancellationToken;
#[cfg(target_os = "macos")]
use uuid::Uuid;
#[cfg(target_os = "macos")]
use std::collections::HashMap;
#[cfg(target_os = "macos")]
use std::sync::atomic::{AtomicBool, AtomicU64, AtomicU8, Ordering};
#[cfg(target_os = "macos")]
use std::sync::Mutex;

#[cfg(target_os = "macos")]
use super::DragFileInfo;

#[cfg(target_os = "macos")]
const STAGING_PREFIX: &str = "atlas-drag-";

/// Removes all drag staging directories. Only safe when no drag or
/// destination-side copy can be in flight (app startup).
#[cfg(target_os = "macos")]
pub fn sweep_staging_dirs() {
    sweep_staging_dirs_inner(None, None);
}

/// Removes staging directories older than one hour, skipping `except`.
/// The age margin keeps a just-finished drag's files alive while the
/// destination's copy engine may still be reading them asynchronously.
#[cfg(target_os = "macos")]
pub fn sweep_old_staging_dirs(except: &Path) {
    sweep_staging_dirs_inner(Some(std::time::Duration::from_secs(3600)), Some(except));
}

#[cfg(target_os = "macos")]
fn sweep_staging_dirs_inner(older_than: Option<std::time::Duration>, except: Option<&Path>) {
    let temp = std::env::temp_dir();
    let entries = match std::fs::read_dir(&temp) {
        Ok(e) => e,
        Err(_) => return,
    };
    for entry in entries.flatten() {
        let name = entry.file_name();
        if !name.to_string_lossy().starts_with(STAGING_PREFIX) {
            continue;
        }
        let path = entry.path();
        if except.is_some_and(|e| e == path) {
            continue;
        }
        if let Some(max_age) = older_than {
            let too_new = entry
                .metadata()
                .and_then(|m| m.modified())
                .map(|m| m.elapsed().map(|age| age < max_age).unwrap_or(true))
                .unwrap_or(true);
            if too_new {
                continue;
            }
        }
        let _ = std::fs::remove_dir_all(&path);
    }
}

/// A top-level item selected for drag-out, with its flattened file list.
#[cfg(target_os = "macos")]
pub struct DragDownloadItem {
    pub display_name: String,
    pub is_dir: bool,
    pub transfer_id: Option<Uuid>,
    pub files: Vec<DragFileInfo>,
}

/// Files staged for a drag-out, ready to be handed to the native drag session.
#[cfg(target_os = "macos")]
pub struct DragTempOutcome {
    pub temp_dir: PathBuf,
    pub drag_paths: Vec<PathBuf>,
}

#[cfg(target_os = "macos")]
pub fn sanitize_relative(rel: &str) -> Option<PathBuf> {
    let mut out = PathBuf::new();
    for component in rel.split('/') {
        match component {
            "" | "." => {}
            ".." => return None,
            c => out.push(c),
        }
    }
    if out.as_os_str().is_empty() {
        None
    } else {
        Some(out)
    }
}

#[cfg(target_os = "macos")]
fn unique_path(dir: &Path, rel: &Path) -> PathBuf {
    let candidate = dir.join(rel);
    if !candidate.exists() {
        return candidate;
    }
    let stem = rel
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("file")
        .to_string();
    let ext = rel.extension().and_then(|e| e.to_str()).unwrap_or("");
    for i in 2..1000 {
        let name = if ext.is_empty() {
            format!("{stem}-{i}")
        } else {
            format!("{stem}-{i}.{ext}")
        };
        let candidate = dir.join(rel.with_file_name(name));
        if !candidate.exists() {
            return candidate;
        }
    }
    candidate
}

#[cfg(target_os = "macos")]
async fn download_one(
    sftp: &SftpSession,
    file: &DragFileInfo,
    dest: &Path,
    app: &AppHandle,
    session_id: Uuid,
    report_progress: bool,
) -> Result<(), String> {
    if let Some(parent) = dest.parent() {
        tokio::fs::create_dir_all(parent)
            .await
            .map_err(|e| format!("Failed to create temp dir: {e}"))?;
    }

    let mut reader = sftp
        .open(&file.remote_path)
        .await
        .map_err(|e| format!("Failed to open remote file {}: {e}", file.remote_path))?;
    let mut writer = tokio::fs::File::create(dest)
        .await
        .map_err(|e| format!("Failed to create temp file: {e}"))?;

    let mut buf = vec![0u8; 64 * 1024];
    let mut transferred: u64 = 0;

    loop {
        let n = reader
            .read(&mut buf)
            .await
            .map_err(|e| format!("SFTP read error on {}: {e}", file.remote_path))?;
        if n == 0 {
            break;
        }
        writer
            .write_all(&buf[..n])
            .await
            .map_err(|e| format!("Temp file write error: {e}"))?;
        transferred += n as u64;

        if report_progress {
            if let Some(tid) = file.transfer_id {
                crate::events::emit_transfer_progress(
                    app,
                    tid,
                    session_id,
                    transferred,
                    if file.size > 0 { Some(file.size) } else { None },
                    None,
                    None,
                );
            }
        }
    }

    writer
        .flush()
        .await
        .map_err(|e| format!("Temp file flush error: {e}"))?;

    if let Some(modified) = &file.modified {
        let _ = std::fs::File::open(dest)
            .and_then(|f| f.set_modified(std::time::SystemTime::from(*modified)));
    }

    Ok(())
}

#[cfg(target_os = "macos")]
async fn stage_all(
    items: &[DragDownloadItem],
    sftp: &SftpSession,
    app: &AppHandle,
    session_id: Uuid,
    temp_dir: &Path,
) -> Result<Vec<PathBuf>, String> {
    let mut drag_paths = Vec::with_capacity(items.len());

    for item in items {
        let top_rel = sanitize_relative(&item.display_name)
            .ok_or_else(|| format!("Invalid file name: {}", item.display_name))?;
        let top_dest = unique_path(temp_dir, &top_rel);

        if item.is_dir {
            tokio::fs::create_dir_all(&top_dest)
                .await
                .map_err(|e| format!("Failed to create temp dir: {e}"))?;
        }

        for child in &item.files {
            let dest = if item.is_dir {
                let child_rel = sanitize_relative(&child.display_name)
                    .ok_or_else(|| format!("Invalid file name: {}", child.display_name))?;
                let sub = child_rel
                    .strip_prefix(&top_rel)
                    .map_err(|_| "Invalid flattened path".to_string())?;
                top_dest.join(sub)
            } else {
                top_dest.clone()
            };

            download_one(sftp, child, &dest, app, session_id, !item.is_dir).await?;
        }

        if let Some(tid) = item.transfer_id {
            crate::events::emit_transfer_complete(app, tid, session_id);
        }

        drag_paths.push(top_dest);
    }

    Ok(drag_paths)
}

#[cfg(target_os = "macos")]
const GROUP_ACTIVE: u8 = 0;
#[cfg(target_os = "macos")]
const GROUP_COMPLETE: u8 = 1;
#[cfg(target_os = "macos")]
const GROUP_FAILED: u8 = 2;

/// Staging state for one file being prefetched in the background.
#[cfg(target_os = "macos")]
pub struct PrefetchFile {
    pub staging_path: PathBuf,
    pub done: bool,
    pub failed: Option<String>,
}

/// Aggregate progress for one top-level dragged item.
#[cfg(target_os = "macos")]
pub struct GroupProgress {
    pub tid: Option<Uuid>,
    pub counter: AtomicU64,
    pub total: u64,
    pub status: AtomicU8,
}

/// Shared background-download state for a promise-based drag session.
#[cfg(target_os = "macos")]
pub struct DragPrefetch {
    pub temp_dir: PathBuf,
    pub files: HashMap<String, Arc<Mutex<PrefetchFile>>>,
    pub groups: Vec<Arc<GroupProgress>>,
    pub cancel: CancellationToken,
    pub confirmed: Arc<AtomicBool>,
}

#[cfg(target_os = "macos")]
impl DragPrefetch {
    /// Marks every still-active group as failed and reports it. Used when a
    /// drag is cancelled so transfers do not sit in "running" forever.
    pub fn fail_unfinished_groups(&self, app: &AppHandle, session_id: Uuid, message: &str) {
        if !self.confirmed.load(Ordering::SeqCst) {
            return;
        }
        for group in &self.groups {
            if group
                .status
                .compare_exchange(
                    GROUP_ACTIVE,
                    GROUP_FAILED,
                    Ordering::SeqCst,
                    Ordering::SeqCst,
                )
                .is_ok()
            {
                if let Some(tid) = group.tid {
                    crate::events::emit_transfer_error(app, tid, session_id, message);
                }
            }
        }
    }

    /// Marks the drag as confirmed (external drop) and emits catch-up
    /// progress/complete events for all groups so the frontend can promote
    /// items to the transfer panel.
    pub fn confirm_and_emit_catchup(&self, app: &AppHandle, session_id: Uuid) {
        self.confirmed.store(true, Ordering::SeqCst);
        for group in &self.groups {
            if let Some(tid) = group.tid {
                crate::events::emit_transfer_progress(
                    app,
                    tid,
                    session_id,
                    group.counter.load(Ordering::SeqCst),
                    Some(group.total),
                    None,
                    None,
                );
                if group.status.load(Ordering::SeqCst) == GROUP_COMPLETE {
                    crate::events::emit_transfer_complete(app, tid, session_id);
                }
            }
        }
    }
}

/// Creates the staging directory and starts background downloads for all
/// dragged files, returning shared state the promise writer callbacks use to
/// serve drops from already-staged bytes.
#[cfg(target_os = "macos")]
pub fn create_prefetch(
    items: &[DragDownloadItem],
    sftp: &Arc<SftpSession>,
    app: &AppHandle,
    session_id: Uuid,
) -> Result<Arc<DragPrefetch>, String> {
    let temp_dir = std::env::temp_dir().join(format!("atlas-drag-{}", Uuid::new_v4()));
    std::fs::create_dir_all(&temp_dir)
        .map_err(|e| format!("Failed to create drag temp dir: {e}"))?;

    let cancel = CancellationToken::new();
    let confirmed = Arc::new(AtomicBool::new(false));
    let mut files = HashMap::new();
    let mut groups = Vec::with_capacity(items.len());

    for item in items {
        let top_rel = sanitize_relative(&item.display_name)
            .ok_or_else(|| format!("Invalid file name: {}", item.display_name))?;
        let top_dest = unique_path(&temp_dir, &top_rel);

        if item.is_dir {
            std::fs::create_dir_all(&top_dest)
                .map_err(|e| format!("Failed to create temp dir: {e}"))?;
        }

        let total: u64 = item.files.iter().map(|f| f.size).sum();
        let group = Arc::new(GroupProgress {
            tid: item.transfer_id,
            counter: AtomicU64::new(0),
            total,
            status: AtomicU8::new(GROUP_ACTIVE),
        });

        for child in &item.files {
            let dest = if item.is_dir {
                let child_rel = sanitize_relative(&child.display_name)
                    .ok_or_else(|| format!("Invalid file name: {}", child.display_name))?;
                let sub = child_rel
                    .strip_prefix(&top_rel)
                    .map_err(|_| "Invalid flattened path".to_string())?;
                top_dest.join(sub)
            } else {
                top_dest.clone()
            };

            if let Some(parent) = dest.parent() {
                std::fs::create_dir_all(parent)
                    .map_err(|e| format!("Failed to create temp dir: {e}"))?;
            }

            let state = Arc::new(Mutex::new(PrefetchFile {
                staging_path: dest,
                done: false,
                failed: None,
            }));
            files.insert(child.remote_path.clone(), state.clone());

            tokio::spawn(prefetch_one(
                sftp.clone(),
                child.remote_path.clone(),
                state,
                group.clone(),
                app.clone(),
                session_id,
                cancel.clone(),
                confirmed.clone(),
            ));
        }

        groups.push(group);
    }

    Ok(Arc::new(DragPrefetch {
        temp_dir,
        files,
        groups,
        cancel,
        confirmed,
    }))
}

#[cfg(target_os = "macos")]
async fn prefetch_one(
    sftp: Arc<SftpSession>,
    remote_path: String,
    state: Arc<Mutex<PrefetchFile>>,
    group: Arc<GroupProgress>,
    app: AppHandle,
    session_id: Uuid,
    cancel: CancellationToken,
    confirmed: Arc<AtomicBool>,
) {
    let staging_path = {
        let guard = match state.lock() {
            Ok(g) => g,
            Err(p) => p.into_inner(),
        };
        guard.staging_path.clone()
    };

    let result = async {
        let mut reader = sftp
            .open(&remote_path)
            .await
            .map_err(|e| format!("Failed to open remote file {remote_path}: {e}"))?;
        let mut writer = tokio::fs::File::create(&staging_path)
            .await
            .map_err(|e| format!("Failed to create temp file: {e}"))?;

        let mut buf = vec![0u8; 64 * 1024];
        loop {
            if cancel.is_cancelled() {
                return Err(String::new());
            }
            let n = reader
                .read(&mut buf)
                .await
                .map_err(|e| format!("SFTP read error on {remote_path}: {e}"))?;
            if n == 0 {
                break;
            }
            writer
                .write_all(&buf[..n])
                .await
                .map_err(|e| format!("Temp file write error: {e}"))?;
            let done = group.counter.fetch_add(n as u64, Ordering::SeqCst) + n as u64;
            if confirmed.load(Ordering::SeqCst) {
                if let Some(tid) = group.tid {
                    crate::events::emit_transfer_progress(
                        &app,
                        tid,
                        session_id,
                        done,
                        Some(group.total),
                        None,
                        None,
                    );
                }
            }
        }
        writer
            .flush()
            .await
            .map_err(|e| format!("Temp file flush error: {e}"))?;
        Ok::<(), String>(())
    }
    .await;

    match result {
        Ok(()) => {
            {
                let mut guard = match state.lock() {
                    Ok(g) => g,
                    Err(p) => p.into_inner(),
                };
                guard.done = true;
            }
            if group.counter.load(Ordering::SeqCst) >= group.total
                && group
                    .status
                    .compare_exchange(
                        GROUP_ACTIVE,
                        GROUP_COMPLETE,
                        Ordering::SeqCst,
                        Ordering::SeqCst,
                    )
                    .is_ok()
            {
                if confirmed.load(Ordering::SeqCst) {
                    if let Some(tid) = group.tid {
                        crate::events::emit_transfer_complete(&app, tid, session_id);
                    }
                }
            }
        }
        Err(e) => {
            if cancel.is_cancelled() {
                return;
            }
            {
                let mut guard = match state.lock() {
                    Ok(g) => g,
                    Err(p) => p.into_inner(),
                };
                guard.failed = Some(e.clone());
            }
            if group
                .status
                .compare_exchange(
                    GROUP_ACTIVE,
                    GROUP_FAILED,
                    Ordering::SeqCst,
                    Ordering::SeqCst,
                )
                .is_ok()
            {
                if confirmed.load(Ordering::SeqCst) {
                    if let Some(tid) = group.tid {
                        crate::events::emit_transfer_error(&app, tid, session_id, &e);
                    }
                }
            }
        }
    }
}

/// Downloads the selected remote files into a temporary directory so the
/// native drag session can offer real on-disk file URLs.
#[cfg(target_os = "macos")]
pub async fn download_files_to_temp(
    items: &[DragDownloadItem],
    sftp: &Arc<SftpSession>,
    app: &AppHandle,
    session_id: Uuid,
) -> Result<DragTempOutcome, String> {
    let temp_dir = std::env::temp_dir().join(format!("atlas-drag-{}", Uuid::new_v4()));
    tokio::fs::create_dir_all(&temp_dir)
        .await
        .map_err(|e| format!("Failed to create drag temp dir: {e}"))?;

    match stage_all(items, sftp, app, session_id, &temp_dir).await {
        Ok(drag_paths) => Ok(DragTempOutcome {
            temp_dir,
            drag_paths,
        }),
        Err(e) => {
            for item in items {
                if let Some(tid) = item.transfer_id {
                    crate::events::emit_transfer_error(app, tid, session_id, &e);
                }
            }
            let _ = std::fs::remove_dir_all(&temp_dir);
            Err(e)
        }
    }
}
