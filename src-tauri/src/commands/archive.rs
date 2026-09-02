use std::sync::Mutex;
use tauri::{AppHandle, Manager};
use uuid::Uuid;

use crate::error::ipc::IpcError;
use crate::state::{AppState, SessionManager};
use std::sync::Arc;

fn get_session_manager(app: &AppHandle) -> Result<Arc<SessionManager>, IpcError> {
    let state = app.state::<Mutex<AppState>>();
    let s = state
        .lock()
        .map_err(|e| IpcError::new("LOCK_ERROR", e.to_string()))?;
    Ok(s.session_manager.clone())
}

fn shell_quote(s: &str) -> String {
    format!("'{}'", s.replace('\'', "'\\''"))
}

fn parent_dir(path: &str) -> String {
    match path.rfind('/') {
        Some(0) => "/".to_string(),
        Some(idx) => path[..idx].to_string(),
        None => ".".to_string(),
    }
}

fn basename(path: &str) -> String {
    match path.rfind('/') {
        Some(idx) => path[idx + 1..].to_string(),
        None => path.to_string(),
    }
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ArchiveResult {
    pub success: bool,
    pub stdout: String,
    pub stderr: String,
    pub exit_code: i32,
}

async fn run_remote_command(
    session_manager: &SessionManager,
    session_id: &str,
    command: &str,
) -> Result<ArchiveResult, IpcError> {
    let sid = Uuid::parse_str(session_id)
        .map_err(|e| IpcError::new("INVALID_INPUT", e.to_string()))?;

    let (stdout, stderr, exit_code) = session_manager
        .exec_for_session(sid, command)
        .await
        .map_err(IpcError::from)?;

    Ok(ArchiveResult {
        success: exit_code == 0,
        stdout,
        stderr,
        exit_code,
    })
}

#[tauri::command]
pub async fn extract_remote_archive(
    app: AppHandle,
    session_id: String,
    path: String,
) -> Result<ArchiveResult, IpcError> {
    let session_manager = get_session_manager(&app)?;

    let name = basename(&path);
    let parent = parent_dir(&path);
    let lower = name.to_lowercase();

    let command = if lower.ends_with(".tar.gz") || lower.ends_with(".tgz") {
        format!("tar xzf {} -C {}", shell_quote(&path), shell_quote(&parent))
    } else if lower.ends_with(".tar.bz2") || lower.ends_with(".tbz2") {
        format!("tar xjf {} -C {}", shell_quote(&path), shell_quote(&parent))
    } else if lower.ends_with(".tar.xz") || lower.ends_with(".txz") {
        format!("tar xJf {} -C {}", shell_quote(&path), shell_quote(&parent))
    } else if lower.ends_with(".tar") {
        format!("tar xf {} -C {}", shell_quote(&path), shell_quote(&parent))
    } else if lower.ends_with(".zip") {
        format!(
            "unzip -o {} -d {}",
            shell_quote(&path),
            shell_quote(&parent)
        )
    } else {
        return Err(IpcError::new(
            "UNSUPPORTED_ARCHIVE",
            format!("Unsupported archive format: {}", name),
        ));
    };

    tracing::info!(path = %path, command = %command, "Extracting remote archive");

    run_remote_command(&session_manager, &session_id, &command).await
}

#[tauri::command]
pub async fn compress_remote_path(
    app: AppHandle,
    session_id: String,
    path: String,
    format: String,
) -> Result<ArchiveResult, IpcError> {
    let session_manager = get_session_manager(&app)?;

    let name = basename(&path);
    let parent = parent_dir(&path);
    let quoted_path = shell_quote(&path);
    let quoted_name = shell_quote(&name);

    let command = match format.as_str() {
        "zip" => format!(
            "cd {} && zip -r {}.zip {}",
            shell_quote(&parent),
            shell_quote(&name),
            quoted_name
        ),
        "tar.gz" | "targz" => format!(
            "cd {} && tar czf {}.tar.gz {}",
            shell_quote(&parent),
            shell_quote(&name),
            quoted_path
        ),
        "tar" => format!(
            "cd {} && tar cf {}.tar {}",
            shell_quote(&parent),
            shell_quote(&name),
            quoted_path
        ),
        _ => {
            return Err(IpcError::new(
                "UNSUPPORTED_FORMAT",
                format!("Unsupported compression format: {}", format),
            ));
        }
    };

    tracing::info!(path = %path, format = %format, command = %command, "Compressing remote path");

    run_remote_command(&session_manager, &session_id, &command).await
}

#[tauri::command]
pub async fn compress_remote_paths(
    app: AppHandle,
    session_id: String,
    paths: Vec<String>,
    archive_name: String,
    format: String,
) -> Result<ArchiveResult, IpcError> {
    if paths.is_empty() {
        return Err(IpcError::new(
            "INVALID_INPUT",
            "No paths provided for compression",
        ));
    }

    let session_manager = get_session_manager(&app)?;

    let parent = parent_dir(&paths[0]);
    let names: Vec<String> = paths.iter().map(|p| shell_quote(&basename(p))).collect();
    let joined_names = names.join(" ");
    let quoted_archive_name = shell_quote(&archive_name);

    let command = match format.as_str() {
        "zip" => format!(
            "cd {} && zip -r {}.zip {}",
            shell_quote(&parent),
            quoted_archive_name,
            joined_names
        ),
        "tar.gz" | "targz" => format!(
            "cd {} && tar czf {}.tar.gz {}",
            shell_quote(&parent),
            quoted_archive_name,
            joined_names
        ),
        "tar" => format!(
            "cd {} && tar cf {}.tar {}",
            shell_quote(&parent),
            quoted_archive_name,
            joined_names
        ),
        _ => {
            return Err(IpcError::new(
                "UNSUPPORTED_FORMAT",
                format!("Unsupported compression format: {}", format),
            ));
        }
    };

    tracing::info!(paths = ?paths, format = %format, command = %command, "Compressing remote paths");

    run_remote_command(&session_manager, &session_id, &command).await
}
