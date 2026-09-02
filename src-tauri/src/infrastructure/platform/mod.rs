pub mod wsl;

#[derive(Clone)]
pub struct DragFileInfo {
    pub remote_path: String,
    pub display_name: String,
    pub size: u64,
    pub modified: Option<chrono::DateTime<chrono::Utc>>,
    pub transfer_id: Option<uuid::Uuid>,
}

#[cfg(windows)]
pub mod drag_drop;

#[cfg(target_os = "macos")]
pub mod drag_drop;

#[cfg(target_os = "macos")]
pub fn set_titlebar_color(app: &tauri::AppHandle, theme: &str) {
    use tauri::Manager;

    let Some(window) = app.get_webview_window("main") else {
        return;
    };
    let theme = theme.to_string();
    let _ = window.with_webview(move |webview| {
        let ns_window_ptr = webview.ns_window();
        let ns_window: &objc2_app_kit::NSWindow =
            unsafe { &*(ns_window_ptr as *mut objc2_app_kit::NSWindow) };
        ns_window.setTitleVisibility(objc2_app_kit::NSWindowTitleVisibility::Hidden);
        match theme.as_str() {
            "dark" => {
                let bg = objc2_app_kit::NSColor::colorWithSRGBRed_green_blue_alpha(
                    0.039, 0.039, 0.039, 1.0,
                );
                ns_window.setBackgroundColor(Some(&bg));
            }
            "light" => {
                let bg = objc2_app_kit::NSColor::colorWithSRGBRed_green_blue_alpha(
                    1.0, 1.0, 1.0, 1.0,
                );
                ns_window.setBackgroundColor(Some(&bg));
            }
            _ => {
                ns_window.setBackgroundColor(None);
            }
        }
    });
}


#[cfg(not(target_os = "macos"))]
pub fn set_titlebar_color(_app: &tauri::AppHandle, _theme: &str) {}
