use std::path::Path;
use serde::{Deserialize, Serialize};
use chrono::Utc;
use crate::domain::connection::models::*;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportResultData {
    pub file_path: String,
    pub exported_count: usize,
    pub skipped_count: usize,
    pub errors: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportResultData {
    pub imported_count: usize,
    pub skipped_count: usize,
    pub imported_folders_count: usize,
    pub errors: Vec<String>,
    pub imported_profiles: Vec<ServerProfile>,
}

pub fn export_connections_to_file(
    profiles: &[ServerProfile],
    folders: &[Folder],
    file_path: &Path,
) -> ExportResultData {
    let mut result = ExportResultData {
        file_path: file_path.to_string_lossy().to_string(),
        exported_count: 0,
        skipped_count: 0,
        errors: Vec::new(),
    };

    let exported_folders: Vec<ExportedFolder> = folders
        .iter()
        .map(|f| {
            let parent_name = f
                .parent_id
                .and_then(|pid| folders.iter().find(|pf| pf.id == pid).map(|pf| pf.name.clone()));
            ExportedFolder {
                name: f.name.clone(),
                parent_name,
                icon_color: f.icon_color.clone(),
            }
        })
        .collect();

    let exported_profiles: Vec<ExportedProfile> = profiles
        .iter()
        .map(|p| {
            let folder_name = p
                .folder_id
                .and_then(|fid| folders.iter().find(|f| f.id == fid).map(|f| f.name.clone()));
            ExportedProfile {
                name: p.name.clone(),
                hostname: p.hostname.clone(),
                port: p.port,
                username: p.username.clone(),
                auth_type: p.auth_type.clone(),
                private_key_path: p.private_key_path.clone(),
                folder_name,
                startup_command: p.startup_command.clone(),
                icon_color: p.icon_color.clone(),
                terminal_prefs: p.terminal_prefs.clone(),
                sftp_prefs: p.sftp_prefs.clone(),
                connection_prefs: p.connection_prefs.clone(),
            }
        })
        .collect();

    let export_file = ConnectionExportFile {
        format_version: 2,
        exported_at: Utc::now(),
        folders: exported_folders,
        profiles: exported_profiles,
    };

    match serde_json::to_string_pretty(&export_file) {
        Ok(json) => {
            if let Err(e) = std::fs::write(file_path, json) {
                result.errors.push(format!("Failed to write export file: {}", e));
                return result;
            }
            result.exported_count = profiles.len();
        }
        Err(e) => {
            result.errors.push(format!("Failed to serialize export: {}", e));
            result.skipped_count = profiles.len();
        }
    }

    result
}

pub fn import_connections_from_file(
    file_path: &Path,
) -> (Vec<ExportedFolder>, Vec<ExportedProfile>, Vec<String>) {
    let content = match std::fs::read_to_string(file_path) {
        Ok(c) => c,
        Err(e) => {
            return (
                Vec::new(),
                Vec::new(),
                vec![format!("Failed to read file: {}", e)],
            );
        }
    };

    let trimmed = content.trim_start();

    if trimmed.starts_with('{') {
        match serde_json::from_str::<serde_json::Value>(&content) {
            Ok(value) => {
                let format_version = value
                    .get("formatVersion")
                    .and_then(|v| v.as_u64())
                    .unwrap_or(0);

                match format_version {
                    2 => match serde_json::from_value::<ConnectionExportFile>(value) {
                        Ok(file) => (file.folders, file.profiles, Vec::new()),
                        Err(e) => (Vec::new(), Vec::new(), vec![format!("Failed to parse v2 export: {}", e)]),
                    },
                    1 => match serde_json::from_value::<ProfileExport>(value) {
                        Ok(export) => (Vec::new(), vec![export.profile], Vec::new()),
                        Err(e) => (Vec::new(), Vec::new(), vec![format!("Failed to parse v1 export: {}", e)]),
                    },
                    _ => (Vec::new(), Vec::new(), vec![format!("Unknown format version: {}", format_version)]),
                }
            }
            Err(e) => (Vec::new(), Vec::new(), vec![format!("Failed to parse JSON: {}", e)]),
        }
    } else if content.contains("[Bookmarks") {
        crate::infrastructure::filesystem::mobaxterm::parse(&content)
    } else {
        (Vec::new(), Vec::new(), vec!["Unrecognized file format".to_string()])
    }
}
