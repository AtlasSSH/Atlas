mod application;
mod commands;
mod domain;
mod error;
mod events;
mod infrastructure;
mod logging;
mod state;

use std::sync::{Arc, Mutex};
use state::AppState;
use tauri::Manager;

use crate::domain::transfers::manager::TransferManager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    logging::init();

    let app_state = Mutex::new(AppState::new());

    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(app_state)
        .setup(|app| {
            let state = app.state::<Mutex<AppState>>();
            let app_data_dir = app.path().app_data_dir()?;
            if let Ok(mut s) = state.lock() {
                let dir = app_data_dir.clone();
                let init_result = tauri::async_runtime::block_on(async {
                    s.init(&dir).await
                });
                if let Err(e) = init_result {
                    tracing::error!("Failed to initialize app state: {}", e);
                    return Err(format!("Failed to initialize database: {}", e).into());
                }
            }

            if let Ok(mut s) = state.lock() {
                let session_manager = s.session_manager.clone();
                let mgr = Arc::new(TransferManager::new(
                    app.handle().clone(),
                    session_manager,
                    4,
                ));
                s.transfer_manager = Mutex::new(Some(mgr));
            }

            #[cfg(target_os = "macos")]
            crate::infrastructure::platform::drag_drop::sweep_staging_dirs();

            tracing::info!("Atlas application starting up");

            #[cfg(debug_assertions)]
            {
                if let Some(window) = app.get_webview_window("main") {
                    window.open_devtools();
                }
            }

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            // Connection
            commands::connection::connect_ssh,
            commands::connection::connect_ssh_inline,
            commands::connection::disconnect_session,
            commands::connection::reconnect_session,
            commands::connection::list_active_sessions,
            commands::connection::get_session_buffer,
            // Terminal
            commands::terminal::create_local_terminal,
            commands::terminal::create_wsl_terminal,
            commands::terminal::write_terminal,
            commands::terminal::resize_terminal,
            commands::terminal::close_terminal,
            commands::terminal::search_terminal,
            commands::terminal::register_terminal_channel,
            commands::terminal::unregister_terminal_channel,
            // SFTP
            commands::sftp::get_sftp_home_directory,
            commands::sftp::list_sftp_directory,
            commands::sftp::stat_remote_file,
            commands::sftp::create_remote_directory,
            commands::sftp::create_remote_file,
            commands::sftp::delete_remote_file,
            commands::sftp::delete_remote_directory,
            commands::sftp::delete_remote_paths,
            commands::sftp::rename_remote_file,
            commands::sftp::upload_file,
            commands::sftp::download_file,
            commands::sftp::start_sftp_drag,
            // Edit
            commands::edit::edit_remote_file,
            commands::edit::stop_edit_file,
            commands::edit::list_edit_sessions,
            commands::edit::reopen_edit_file,
            // Files
            commands::files::pick_local_file,
            commands::files::pick_local_folder,
            commands::files::get_home_directory,
            commands::files::walk_local_directory,
            // Profiles
            commands::profiles::get_server_profiles,
            commands::profiles::get_server_profile,
            commands::profiles::create_server_profile,
            commands::profiles::update_server_profile,
            commands::profiles::delete_server_profile,
            commands::profiles::duplicate_server_profile,
            commands::profiles::export_profiles,
            commands::profiles::export_all_profiles,
            commands::profiles::import_profiles,
            // Folders
            commands::folders::get_folders,
            commands::folders::create_folder,
            commands::folders::update_folder,
            commands::folders::delete_folder,
            commands::folders::move_profile_to_folder,
            commands::folders::move_folder,
            commands::folders::reorder_folder,
            commands::folders::reorder_profile,
            // Credentials
            commands::credentials::store_credential,
            commands::credentials::delete_credential,
            commands::credentials::has_credential,
            commands::credentials::clear_session_credentials,
            commands::credentials::forget_cached_passphrase,
            commands::credentials::confirm_passphrase,
            // Host keys
            commands::host_keys::confirm_host_key,
            commands::host_keys::accept_new_host_key,
            // Keys
            commands::keys::import_key,
            commands::keys::import_key_from_path,
            commands::keys::list_managed_keys,
            commands::keys::get_key_metadata,
            commands::keys::delete_managed_key,
            commands::keys::confirm_key_passphrase,
            commands::keys::get_key_directory,
            commands::keys::set_key_directory,
            // Settings
            commands::settings::get_settings,
            commands::settings::update_settings,
            // Transfers
            commands::transfers::cancel_transfer,
            commands::transfers::retry_transfer,
            commands::transfers::clear_completed_transfers,
            commands::transfers::list_transfers,
            // WSL
            commands::wsl::list_wsl_distributions,
            // Updater
            commands::updater::check_for_updates,
            commands::updater::download_and_install_update,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}