use serde::Serialize;
use tauri::Emitter;
use tauri_plugin_updater::UpdaterExt;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateInfo {
    pub version: String,
    pub notes: Option<String>,
    pub pub_date: Option<String>,
}

#[derive(Debug, Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct UpdateProgress {
    pub content_length: Option<u64>,
    pub chunk_length: usize,
}

#[tauri::command]
pub async fn check_for_updates(app: tauri::AppHandle) -> Result<Option<UpdateInfo>, String> {
    let updater = app.updater().map_err(|e| e.to_string())?;
    let update = updater.check().await.map_err(|e| e.to_string())?;

    match update {
        Some(update) => Ok(Some(UpdateInfo {
            version: update.version.clone(),
            notes: update.body.clone().or_else(|| {
                update
                    .raw_json
                    .get("notes")
                    .and_then(|v| v.as_str())
                    .map(|s| s.to_string())
            }),
            pub_date: update.date.and_then(|d| {
                d.format(&time::format_description::well_known::Rfc3339)
                    .ok()
            }),
        })),
        None => Ok(None),
    }
}

#[tauri::command]
pub async fn download_and_install_update(app: tauri::AppHandle) -> Result<(), String> {
    let updater = app.updater().map_err(|e| e.to_string())?;
    let update = updater.check().await.map_err(|e| e.to_string())?;

    let update = update.ok_or("No update available")?;

    let app_handle = app.clone();
    let app_clone = app.clone();
    update
        .download_and_install(
            move |chunk_length, content_length| {
                let _ = app_handle.emit(
                    "update-progress",
                    UpdateProgress {
                        content_length,
                        chunk_length,
                    },
                );
            },
            move || {
                let _ = app_clone.emit("update-downloaded", ());
            },
        )
        .await
        .map_err(|e| e.to_string())?;

    app.restart();
}
