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

/// Draw the user's attention to a pending AI consent request.
///
/// Plays a notification sound and, when the app is not focused, asks the OS to
/// bounce the dock icon (macOS) or flash the window/taskbar button (Windows).
pub fn notify_pending_consent(app: &tauri::AppHandle) {
    request_user_attention(app);
    play_notification_sound();
}

fn request_user_attention(app: &tauri::AppHandle) {
    use tauri::Manager;

    let Some(window) = app.get_webview_window("main") else {
        return;
    };
    if !window.is_focused().unwrap_or(false) {
        let _ = window.request_user_attention(Some(tauri::UserAttentionType::Critical));
    }
}

#[cfg(target_os = "windows")]
fn play_notification_sound() {
    #[link(name = "user32")]
    extern "system" {
        fn MessageBeep(u_type: u32) -> i32;
    }

    // MB_ICONASTERISK - the standard Windows notification sound.
    unsafe {
        MessageBeep(0x0000_0040);
    }
}

#[cfg(target_os = "macos")]
fn play_notification_sound() {
    // afplay ships with macOS and avoids pulling in extra audio bindings.
    let _ = std::process::Command::new("afplay")
        .arg("/System/Library/Sounds/Glass.aiff")
        .spawn();
}

#[cfg(target_os = "linux")]
fn play_notification_sound() {
    let _ = std::process::Command::new("paplay")
        .arg("/usr/share/sounds/freedesktop/stereo/bell.oga")
        .spawn();
}
