#[cfg(windows)]
mod windows;

#[cfg(windows)]
pub use windows::run_drag_on_sta_thread;

#[cfg(target_os = "macos")]
mod macos;

#[cfg(target_os = "macos")]
pub use macos::run_drag_on_main_thread;
