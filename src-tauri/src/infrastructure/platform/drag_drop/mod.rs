#[cfg(windows)]
mod windows;

#[cfg(windows)]
pub use windows::run_drag_on_sta_thread;

#[cfg(target_os = "macos")]
mod macos;

#[cfg(target_os = "macos")]
pub use macos::{run_drag_on_main_thread, run_promises_drag_on_main_thread};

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
use uuid::Uuid;

#[cfg(target_os = "macos")]
use super::DragFileInfo;

#[cfg(target_os = "macos")]
const STAGING_PREFIX: &str = "klyra-drag-";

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
fn sanitize_relative(rel: &str) -> Option<PathBuf> {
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

/// Downloads the selected remote files into a temporary directory so the
/// native drag session can offer real on-disk file URLs.
#[cfg(target_os = "macos")]
pub async fn download_files_to_temp(
    items: &[DragDownloadItem],
    sftp: &Arc<SftpSession>,
    app: &AppHandle,
    session_id: Uuid,
) -> Result<DragTempOutcome, String> {
    let temp_dir = std::env::temp_dir().join(format!("klyra-drag-{}", Uuid::new_v4()));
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
