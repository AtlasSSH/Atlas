use std::path::{Path, PathBuf};
use crate::domain::credentials::models::KeyMetadata;
use crate::infrastructure::filesystem::path_utils;
use crate::infrastructure::ssh::key_parser;

pub fn import_key_from_path(source: &Path, keys_dir: &Path) -> Result<KeyMetadata, String> {
    let dest = path_utils::copy_key_to_managed(source, keys_dir)?;

    let mut metadata = key_parser::parse_key_file(&dest)?;
    metadata.managed_path = dest.to_string_lossy().to_string();
    metadata.original_path = Some(source.to_string_lossy().to_string());
    Ok(metadata)
}

pub fn list_managed_keys(keys_dir: &Path) -> Result<Vec<KeyMetadata>, String> {
    if !keys_dir.exists() {
        return Ok(Vec::new());
    }

    let mut keys = Vec::new();
    let entries = std::fs::read_dir(keys_dir).map_err(|e| format!("Failed to read keys directory: {}", e))?;

    for entry in entries {
        let entry = entry.map_err(|e| format!("Failed to read directory entry: {}", e))?;
        let path = entry.path();

        if !path.is_file() {
            continue;
        }

        let filename = path
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .unwrap_or_default();

        if filename.starts_with('.') {
            continue;
        }

        match key_parser::parse_key_file(&path) {
            Ok(mut metadata) => {
                metadata.managed_path = path.to_string_lossy().to_string();
                metadata.original_path = None;
                keys.push(metadata);
            }
            Err(e) => {
                tracing::warn!("Skipping key file {}: {}", filename, e);
            }
        }
    }

    keys.sort_by(|a, b| a.filename.cmp(&b.filename));
    Ok(keys)
}

pub fn delete_managed_key(key_path: &Path, keys_dir: &Path) -> Result<(), String> {
    let canonical_key = key_path.canonicalize().map_err(|e| format!("Invalid key path: {}", e))?;
    let canonical_keys_dir = keys_dir.canonicalize().map_err(|e| format!("Invalid keys directory: {}", e))?;

    if !canonical_key.starts_with(&canonical_keys_dir) {
        return Err("Cannot delete key outside managed keys directory".to_string());
    }

    std::fs::remove_file(&canonical_key).map_err(|e| format!("Failed to delete key: {}", e))?;
    Ok(())
}

pub fn get_key_metadata(key_path: &Path) -> Result<KeyMetadata, String> {
    key_parser::parse_key_file(key_path)
}

pub fn resolve_keys_dir(stored_dir: Option<&str>) -> PathBuf {
    stored_dir
        .map(PathBuf::from)
        .unwrap_or_else(path_utils::default_keys_dir)
}
