use crate::error::ipc::IpcError;
use serde::Serialize;

#[tauri::command]
pub async fn list_wsl_distributions() -> Result<Vec<WslDistribution>, IpcError> {
    Ok(Vec::new())
}

#[derive(Debug, Clone, Serialize)]
pub struct WslDistribution {
    pub name: String,
    pub is_default: bool,
    pub state: u32,
    pub version: u32,
}
