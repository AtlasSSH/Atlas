use std::path::Path;
use std::sync::Mutex;
use tracing_subscriber::{fmt, layer::SubscriberExt, util::SubscriberInitExt, EnvFilter, Layer};

pub fn init(app_data_dir: &Path) {
    let console_filter = EnvFilter::try_from_default_env().unwrap_or_else(|_| {
        EnvFilter::new("info,atlas_lib=debug,sqlx=warn,russh=warn,tauri=warn")
    });

    let log_path = crate::infrastructure::config::get_error_log_path(app_data_dir);

    let file_layer = match std::fs::OpenOptions::new()
        .append(true)
        .create(true)
        .write(true)
        .open(&log_path)
    {
        Ok(file) => {
            let file_filter = EnvFilter::new("warn,russh_cryptovec=off");
            Some(
                fmt::layer()
                    .with_writer(Mutex::new(file))
                    .with_target(true)
                    .with_thread_ids(false)
                    .with_file(false)
                    .with_line_number(false)
                    .with_filter(file_filter),
            )
        }
        Err(e) => {
            eprintln!(
                "Failed to open error log file at {}: {}. Logging to console only.",
                log_path.display(),
                e
            );
            None
        }
    };

    let console_layer = fmt::layer()
        .with_target(true)
        .with_thread_ids(false)
        .with_file(false)
        .with_line_number(false)
        .with_filter(console_filter);

    let registry = tracing_subscriber::registry().with(console_layer);

    if let Some(fl) = file_layer {
        registry.with(fl).init();
    } else {
        registry.init();
    }
}
