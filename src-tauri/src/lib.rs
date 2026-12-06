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
use tauri::{Emitter, Manager};

use crate::domain::transfers::manager::TransferManager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app_state = Mutex::new(AppState::new());

    let mut builder = tauri::Builder::default();

    #[cfg(desktop)]
    {
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, argv, cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.show();
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
            let _ = app.emit("single-instance", (argv, cwd));
        }));
    }

    builder
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .manage(app_state)
        .setup(|app| {
            let state = app.state::<Mutex<AppState>>();
            let app_data_dir = app.path().app_data_dir()?;

            logging::init(&app_data_dir);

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

            // Start MCP server if enabled
            {
                let state_ref = app.state::<Mutex<AppState>>();
                let mcp_start_info = {
                    let s = state_ref.lock();
                    if let Ok(s) = s {
                        if let Some(pool) = &s.db {
                            let pool = pool.clone();
                            let mcp_enabled = tauri::async_runtime::block_on(async {
                                crate::infrastructure::database::settings_repo::get_setting(&pool, "mcp_enabled")
                                    .await
                                    .ok()
                                    .flatten()
                                    .map(|v| v == "true")
                                    .unwrap_or(false)
                            });

                            if mcp_enabled {
                                let pool2 = pool.clone();
                                let port = tauri::async_runtime::block_on(async {
                                    crate::infrastructure::database::settings_repo::get_setting(&pool2, "mcp_port")
                                        .await
                                        .ok()
                                        .flatten()
                                        .and_then(|v| v.parse::<u16>().ok())
                                        .unwrap_or(23751)
                                });

                                let pool3 = pool.clone();
                                let yolo_mode = tauri::async_runtime::block_on(async {
                                    crate::infrastructure::database::settings_repo::get_setting(&pool3, "mcp_yolo_mode")
                                        .await
                                        .ok()
                                        .flatten()
                                        .map(|v| v == "true")
                                        .unwrap_or(false)
                                });

                                let pool4 = pool.clone();
                                let command_allowlist = tauri::async_runtime::block_on(async {
                                    crate::infrastructure::database::settings_repo::get_setting(&pool4, "mcp_command_allowlist")
                                        .await
                                        .ok()
                                        .flatten()
                                        .and_then(|v| serde_json::from_str::<Vec<String>>(&v).ok())
                                        .unwrap_or_default()
                                });

                                Some((s.session_manager.clone(), s.consent_manager.clone(), pool, port, yolo_mode, command_allowlist))
                            } else {
                                None
                            }
                        } else {
                            None
                        }
                    } else {
                        None
                    }
                };

                if let Some((session_manager, consent_manager, pool, port, yolo_mode, command_allowlist)) = mcp_start_info {
                    if let Some(cm) = consent_manager {
                        let app_handle = app.handle().clone();
                        let server = crate::infrastructure::mcp::server::McpServer::start(
                            app_handle,
                            session_manager,
                            cm,
                            pool,
                            port,
                            yolo_mode,
                            command_allowlist,
                        );
                        if let Ok(s) = state_ref.lock() {
                            if let Ok(mut mcp) = s.mcp_server.lock() {
                                *mcp = Some(server);
                            }
                        }
                        tracing::info!("MCP server auto-started on port {}", port);
                    }
                }
            }

            tracing::info!("Atlas application starting up");

            #[cfg(target_os = "macos")]
            {
                let pool_opt = {
                    let state_ref = app.state::<Mutex<AppState>>();
                    state_ref.lock().ok().and_then(|s| s.db.clone())
                };
                if let Some(pool) = pool_opt {
                    let theme = tauri::async_runtime::block_on(async {
                        crate::infrastructure::database::settings_repo::get_setting(&pool, "appearance_theme")
                            .await
                            .ok()
                            .flatten()
                            .unwrap_or_else(|| "system".to_string())
                    });
                    crate::infrastructure::platform::set_titlebar_color(app.handle(), &theme);
                }
            }

            // Start sync pull if enabled
            {
                let state_ref = app.state::<Mutex<AppState>>();
                if let Ok(s) = state_ref.lock() {
                    if let Some(pool) = &s.db {
                        if let Some(app_data_dir) = &s.app_data_dir {
                            let pool = pool.clone();
                            let app_data_dir = app_data_dir.clone();
                            let app_handle = app.handle().clone();
                            let sync_store = s.sync_credential_store.clone();

                            tauri::async_runtime::spawn(async move {
                                // Pre-load the credential vault once — a single keychain
                                // prompt for all sync callers — but do it off the setup
                                // thread so a prompt can't block app startup.
                                let _ = sync_store.preload().await;

                                let sync_service = crate::application::sync_service::SyncService::new(
                                    pool, &app_data_dir, sync_store,
                                );

                                if let Some(config) = sync_service.get_config() {
                                    if config.enabled && sync_service.has_credentials().await {
                                        crate::events::emit_sync_started(&app_handle, "pull");
                                        match sync_service.pull().await {
                                            Ok(has_changes) => {
                                                crate::events::emit_sync_pull_complete(&app_handle, has_changes);
                                                tracing::info!("Startup sync pull completed");
                                                sync_service.start_periodic_pull(app_handle.clone()).await;
                                            }
                                            Err(e) => {
                                                tracing::warn!("Startup sync pull failed: {}", e);
                                                crate::events::emit_sync_error(&app_handle, &e.to_string());
                                            }
                                        }
                                    }
                                }
                            });
                        }
                    }
                };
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
            commands::sftp::cancel_delete_operation,
            commands::sftp::rename_remote_file,
            commands::sftp::upload_file,
            commands::sftp::download_file,
            commands::sftp::start_sftp_drag,
            // Archive
            commands::archive::extract_remote_archive,
            commands::archive::compress_remote_path,
            commands::archive::compress_remote_paths,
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
            // Pinned Tabs
            commands::pinned_tabs::get_pinned_tabs,
            commands::pinned_tabs::upsert_pinned_tab,
            commands::pinned_tabs::delete_pinned_tab,
            // Environments
            commands::environments::list_environments,
            commands::environments::create_environment,
            commands::environments::rename_environment,
            commands::environments::delete_environment,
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
            // MCP
            commands::mcp::get_mcp_status,
            commands::mcp::start_mcp_server,
            commands::mcp::stop_mcp_server,
            commands::mcp::respond_to_consent,
            commands::mcp::set_mcp_yolo_mode,
            commands::mcp::set_mcp_command_allowlist,
            commands::mcp::set_session_mcp_access,
            commands::mcp::set_session_display_name,
            // Transfers
            commands::transfers::cancel_transfer,
            commands::transfers::retry_transfer,
            commands::transfers::clear_completed_transfers,
            commands::transfers::list_transfers,
            // WSL
            commands::wsl::list_wsl_distributions,
            // Storage
            commands::storage::get_db_info,
            commands::storage::open_db_folder,
            commands::storage::get_error_log_info,
            commands::storage::open_error_log_folder,
            // Sync
            commands::sync::get_sync_config,
            commands::sync::set_sync_config,
            commands::sync::set_sync_credentials,
            commands::sync::clear_sync_credentials,
            commands::sync::test_sync_connection,
            commands::sync::sync_now,
            commands::sync::sync_pull,
            commands::sync::sync_push,
            // Updater
            commands::updater::check_for_updates,
            commands::updater::download_and_install_update,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}