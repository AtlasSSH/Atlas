use std::path::Path;
use serde::{Deserialize, Serialize};
use tauri::AppHandle;
use tauri_plugin_dialog::DialogExt;

use crate::error::ipc::IpcError;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalFileEntry {
    pub path: String,
    pub relative_path: String,
    pub is_dir: bool,
    pub size: Option<u64>,
}

#[tauri::command]
pub async fn pick_local_file(app: AppHandle) -> Result<Option<String>, IpcError> {
    let file_path = app
        .dialog()
        .file()
        .blocking_pick_file();

    Ok(file_path.map(|p| p.to_string()))
}

#[tauri::command]
pub async fn pick_local_folder(app: AppHandle) -> Result<Option<String>, IpcError> {
    let folder_path = app
        .dialog()
        .file()
        .blocking_pick_folder();

    Ok(folder_path.map(|p| p.to_string()))
}

#[tauri::command]
pub async fn get_home_directory() -> Result<String, IpcError> {
    dirs::home_dir()
        .map(|p| p.to_string_lossy().to_string())
        .ok_or_else(|| IpcError::new("NOT_FOUND", "Could not determine home directory"))
}

fn walk_dir_recursive(
    dir: &Path,
    relative_prefix: &str,
    entries: &mut Vec<LocalFileEntry>,
) -> Result<(), IpcError> {
    let read_dir = std::fs::read_dir(dir)
        .map_err(|e| IpcError::new("IO_ERROR", e.to_string()))?;

    for entry in read_dir {
        let entry = entry.map_err(|e| IpcError::new("IO_ERROR", e.to_string()))?;
        let file_type = entry.file_type().map_err(|e| IpcError::new("IO_ERROR", e.to_string()))?;

        if file_type.is_symlink() {
            continue;
        }

        let name = entry.file_name().to_string_lossy().to_string();
        let relative_path = if relative_prefix.is_empty() {
            name.clone()
        } else {
            format!("{}/{}", relative_prefix, name)
        };

        let is_dir = file_type.is_dir();
        let size = if is_dir {
            None
        } else {
            entry.metadata().ok().map(|m| m.len())
        };

        entries.push(LocalFileEntry {
            path: entry.path().to_string_lossy().to_string(),
            relative_path,
            is_dir,
            size,
        });

        if is_dir {
            let child_path = entry.path();
            let child_prefix = if relative_prefix.is_empty() {
                name
            } else {
                format!("{}/{}", relative_prefix, name)
            };
            walk_dir_recursive(&child_path, &child_prefix, entries)?;
        }
    }

    Ok(())
}

#[tauri::command]
pub async fn walk_local_directory(path: String) -> Result<Vec<LocalFileEntry>, IpcError> {
    let path_str = path.clone();
    let entries = tokio::task::spawn_blocking(move || -> Result<Vec<LocalFileEntry>, IpcError> {
        let p = Path::new(&path);
        if !p.exists() {
            return Err(IpcError::new("NOT_FOUND", format!("Path not found: {}", path)));
        }

        let mut entries = Vec::new();

        if p.is_file() {
            let size = std::fs::metadata(p).ok().map(|m| m.len());
            entries.push(LocalFileEntry {
                path: p.to_string_lossy().to_string(),
                relative_path: String::new(),
                is_dir: false,
                size,
            });
        } else if p.is_dir() {
            walk_dir_recursive(p, "", &mut entries)?;
            entries.sort_by(|a, b| {
                match (a.is_dir, b.is_dir) {
                    (true, false) => std::cmp::Ordering::Less,
                    (false, true) => std::cmp::Ordering::Greater,
                    _ => a.relative_path.cmp(&b.relative_path),
                }
            });
        }

        Ok(entries)
    })
    .await
    .map_err(|e| IpcError::new("INTERNAL", e.to_string()))??;

    tracing::debug!(path = %path_str, count = entries.len(), "Walked local directory");
    Ok(entries)
}