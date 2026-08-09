use std::path::{Path, PathBuf};

pub fn validate_path_in_directory(path: &Path, base_dir: &Path) -> Result<PathBuf, String> {
    let canonical_base = base_dir.canonicalize().map_err(|e| e.to_string())?;
    let canonical_path = path.canonicalize().map_err(|e| e.to_string())?;

    if !canonical_path.starts_with(&canonical_base) {
        return Err(format!(
            "Path traversal detected: {:?} is outside {:?}",
            canonical_path, canonical_base
        ));
    }

    Ok(canonical_path)
}

pub fn ensure_dir_exists(path: &Path) -> Result<(), String> {
    if !path.exists() {
        std::fs::create_dir_all(path).map_err(|e| e.to_string())?;
    }
    Ok(())
}

pub fn sanitize_key_filename(filename: &str) -> Result<String, String> {
    let sanitized: String = filename
        .chars()
        .map(|c| {
            if c.is_alphanumeric() || c == '-' || c == '_' || c == '.' {
                c
            } else {
                '_'
            }
        })
        .collect();

    if sanitized.is_empty() || sanitized == "." || sanitized == ".." {
        return Err("Invalid key filename".to_string());
    }

    if sanitized.contains("..") {
        return Err("Path traversal in filename".to_string());
    }

    Ok(sanitized)
}

pub fn default_keys_dir() -> PathBuf {
    dirs::home_dir()
        .map(|h| h.join(".klyra").join("keys"))
        .unwrap_or_else(|| PathBuf::from(".klyra/keys"))
}

pub fn ensure_keys_dir(keys_dir: &Path) -> Result<(), String> {
    ensure_dir_exists(keys_dir)
}

pub fn copy_key_to_managed(source: &Path, keys_dir: &Path) -> Result<PathBuf, String> {
    ensure_keys_dir(keys_dir)?;

    let filename = source
        .file_name()
        .ok_or("Source has no filename")?
        .to_string_lossy()
        .to_string();

    let sanitized = sanitize_key_filename(&filename)?;
    let dest = keys_dir.join(&sanitized);

    if dest.exists() {
        return Err(format!("Key file already exists: {}", sanitized));
    }

    std::fs::copy(source, &dest).map_err(|e| format!("Failed to copy key: {}", e))?;

    Ok(dest)
}
