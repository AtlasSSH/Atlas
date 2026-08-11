use std::path::Path;
use serde::{Deserialize, Serialize};
use chrono::Utc;
use uuid::Uuid;
use crate::domain::connection::models::*;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportResultData {
    pub folder_path: String,
    pub exported_count: usize,
    pub skipped_count: usize,
    pub errors: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportResultData {
    pub imported_count: usize,
    pub skipped_count: usize,
    pub errors: Vec<String>,
    pub imported_profiles: Vec<ServerProfile>,
}

pub fn export_profiles_to_folder(
    profiles: &[ServerProfile],
    folder_names: &[(Uuid, String, Option<Uuid>)],
    target_dir: &Path,
) -> ExportResultData {
    let mut result = ExportResultData {
        folder_path: target_dir.to_string_lossy().to_string(),
        exported_count: 0,
        skipped_count: 0,
        errors: Vec::new(),
    };

    if let Err(e) = std::fs::create_dir_all(target_dir) {
        result.errors.push(format!("Failed to create export directory: {}", e));
        return result;
    }

    for profile in profiles {
        match export_single_profile(profile, folder_names, target_dir) {
            Ok(()) => result.exported_count += 1,
            Err(e) => {
                result.skipped_count += 1;
                result.errors.push(format!("Failed to export '{}': {}", profile.name, e));
            }
        }
    }

    result
}

fn export_single_profile(
    profile: &ServerProfile,
    folder_names: &[(Uuid, String, Option<Uuid>)],
    target_dir: &Path,
) -> Result<(), String> {
    let folder_name = profile.folder_id
        .and_then(|fid| folder_names.iter().find(|(id, _, _)| *id == fid).map(|(_, name, _)| name.clone()));

    let export_dir = if let Some(ref fname) = folder_name {
        let dir = target_dir.join(sanitize_folder_name(fname));
        std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        dir
    } else {
        target_dir.to_path_buf()
    };

    let slug = slugify(&profile.name);
    let filename = format!("{}.json", slug);
    let filepath = export_dir.join(&filename);

    let export = ProfileExport {
        format_version: 1,
        exported_at: Utc::now(),
        profile: ExportedProfile {
            name: profile.name.clone(),
            hostname: profile.hostname.clone(),
            port: profile.port,
            username: profile.username.clone(),
            auth_type: profile.auth_type.clone(),
            private_key_path: profile.private_key_path.clone(),
            folder_name,
            startup_command: profile.startup_command.clone(),
            terminal_prefs: profile.terminal_prefs.clone(),
            sftp_prefs: profile.sftp_prefs.clone(),
connection_prefs: profile.connection_prefs.clone(),
                icon_color: profile.icon_color.clone(),
            },
    };

    let json = serde_json::to_string_pretty(&export).map_err(|e| e.to_string())?;
    std::fs::write(&filepath, json).map_err(|e| e.to_string())?;

    Ok(())
}

pub fn import_profiles_from_folder(
    source_dir: &Path,
) -> (Vec<ProfileExport>, Vec<String>) {
    let mut imports = Vec::new();
    let mut errors = Vec::new();

    fn scan_dir(dir: &Path, imports: &mut Vec<ProfileExport>, errors: &mut Vec<String>, folder_name: Option<String>) {
        let entries = match std::fs::read_dir(dir) {
            Ok(e) => e,
            Err(e) => {
                errors.push(format!("Failed to read directory: {}", e));
                return;
            }
        };

        for entry in entries {
            let entry = match entry {
                Ok(e) => e,
                Err(e) => {
                    errors.push(format!("Error reading entry: {}", e));
                    continue;
                }
            };

            let path = entry.path();
            if path.is_dir() {
                let subfolder_name = path.file_name()
                    .map(|n| n.to_string_lossy().to_string())
                    .unwrap_or_default();
                scan_dir(&path, imports, errors, Some(subfolder_name));
                continue;
            }

            if path.extension().and_then(|e| e.to_str()) != Some("json") {
                continue;
            }

            match std::fs::read_to_string(&path) {
                Ok(content) => {
                    match serde_json::from_str::<ProfileExport>(&content) {
                        Ok(mut export) => {
                            if folder_name.is_some() {
                                export.profile.folder_name = folder_name.clone();
                            }
                            imports.push(export);
                        }
                        Err(e) => {
                            errors.push(format!("Failed to parse {}: {}", path.display(), e));
                        }
                    }
                }
                Err(e) => {
                    errors.push(format!("Failed to read {}: {}", path.display(), e));
                }
            }
        }
    }

    scan_dir(source_dir, &mut imports, &mut errors, None);
    (imports, errors)
}

fn slugify(name: &str) -> String {
    name.chars()
        .map(|c| {
            if c.is_alphanumeric() || c == '-' || c == '_' {
                c.to_ascii_lowercase()
            } else {
                '-'
            }
        })
        .collect::<String>()
        .trim_matches('-')
        .to_string()
}

fn sanitize_folder_name(name: &str) -> String {
    name.chars()
        .map(|c| {
            if c.is_alphanumeric() || c == '-' || c == '_' || c == ' ' {
                c
            } else {
                '_'
            }
        })
        .collect()
}
