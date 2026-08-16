use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};

const CONFIG_FILE_NAME: &str = "atlas-config.json";

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AppConfig {
    #[serde(default = "default_version")]
    pub version: u32,

    #[serde(default)]
    pub db_path: Option<String>,
}

fn default_version() -> u32 {
    1
}

impl Default for AppConfig {
    fn default() -> Self {
        Self {
            version: 1,
            db_path: None,
        }
    }
}

pub fn config_file_path(app_data_dir: &Path) -> PathBuf {
    app_data_dir.join(CONFIG_FILE_NAME)
}

pub fn load_config(app_data_dir: &Path) -> AppConfig {
    let path = config_file_path(app_data_dir);
    match std::fs::read_to_string(&path) {
        Ok(contents) => match serde_json::from_str::<AppConfig>(&contents) {
            Ok(config) => config,
            Err(e) => {
                tracing::warn!(
                    file = %path.display(),
                    error = %e,
                    "Failed to parse config file, using defaults"
                );
                AppConfig::default()
            }
        },
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
            tracing::info!(
                file = %path.display(),
                "Config file not found, using defaults"
            );
            AppConfig::default()
        }
        Err(e) => {
            tracing::warn!(
                file = %path.display(),
                error = %e,
                "Failed to read config file, using defaults"
            );
            AppConfig::default()
        }
    }
}

pub fn save_config(app_data_dir: &Path, config: &AppConfig) -> Result<(), String> {
    let path = config_file_path(app_data_dir);

    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)
            .map_err(|e| format!("Failed to create config directory: {}", e))?;
    }

    let contents = serde_json::to_string_pretty(config)
        .map_err(|e| format!("Failed to serialize config: {}", e))?;

    let temp_path = path.with_extension("json.tmp");
    std::fs::write(&temp_path, &contents)
        .map_err(|e| format!("Failed to write config temp file: {}", e))?;

    std::fs::rename(&temp_path, &path)
        .map_err(|e| format!("Failed to rename config temp file: {}", e))?;

    tracing::info!(file = %path.display(), "Config file saved");
    Ok(())
}

pub fn get_db_path(app_data_dir: &Path) -> PathBuf {
    let config = load_config(app_data_dir);
    match config.db_path {
        Some(ref p) if !p.is_empty() => PathBuf::from(p),
        _ => app_data_dir.join("atlas.db"),
    }
}

pub fn set_db_path(app_data_dir: &Path, db_path: &Path) -> Result<(), String> {
    let mut config = load_config(app_data_dir);
    config.db_path = Some(db_path.to_string_lossy().into_owned());
    save_config(app_data_dir, &config)
}
