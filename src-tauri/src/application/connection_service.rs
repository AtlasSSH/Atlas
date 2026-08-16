use std::sync::Arc;
use sqlx::SqlitePool;
use tauri::AppHandle;
use uuid::Uuid;

use crate::domain::connection::models::{AuthType, ServerProfile};
use crate::error::domain::DomainError;
use crate::events;
use crate::infrastructure::ssh::client::SshClient;
use crate::infrastructure::ssh::pty::SshPtySession;
use crate::state::{SessionInfo, SessionManager};

pub struct ConnectionService;

#[derive(Clone)]
pub struct ReconnectConfig {
    pub auto_reconnect: bool,
    pub max_attempts: u32,
    pub backoff_initial_ms: u64,
    pub backoff_max_ms: u64,
}

impl ConnectionService {
    pub async fn connect(
        app: &AppHandle,
        pool: &SqlitePool,
        session_manager: &SessionManager,
        profile: &ServerProfile,
        password: Option<&str>,
    ) -> Result<Uuid, DomainError> {
        let session_id = Uuid::new_v4();

        events::emit_connection_state(app, session_id, "connecting");

        let host_key_handle = session_manager.host_key_handle();
        let passphrase_handle = session_manager.passphrase_handle();

        let client = SshClient::connect(
            app.clone(),
            pool.clone(),
            &profile.hostname,
            profile.port,
            &profile.username,
            &profile.auth_type,
            profile.private_key_path.as_deref(),
            password,
            host_key_handle,
            &passphrase_handle,
            &session_manager.credential_cache,
        )
        .await
        .map_err(|e| {
            let err_msg = format!("{:?}", e);
            tracing::error!("Connection failed to {}@{}: {}", profile.username, profile.hostname, err_msg);
            events::emit_connection_error(app, session_id, &err_msg, "connection_error");
            events::emit_connection_state(app, session_id, "failed");
            e
        })?;

        session_manager.insert_client(session_id, client).await;

        let session_info = SessionInfo {
            session_id,
            profile_id: Some(profile.id),
            profile_name: Some(profile.name.clone()),
            terminal_type: "ssh".to_string(),
            hostname: Some(profile.hostname.clone()),
            username: Some(profile.username.clone()),
            exited: false,
        };
        session_manager.insert_session_info(session_id, session_info).await;

        events::emit_connection_state(app, session_id, "connected");
        tracing::info!("Session {} connected to {}@{}", session_id, profile.username, profile.hostname);

        Ok(session_id)
    }

    pub async fn open_terminal(
        session_manager: &Arc<SessionManager>,
        session_id: Uuid,
        app: &AppHandle,
        cols: u16,
        rows: u16,
        startup_command: Option<&str>,
        reconnect_config: Option<ReconnectConfig>,
        pool: SqlitePool,
        profile: ServerProfile,
    ) -> Result<(), DomainError> {
        let mut client = session_manager
            .get_client(session_id)
            .await
            .ok_or_else(|| DomainError::SessionNotFound(session_id.to_string()))?;

        let channel = client.open_shell(cols, rows).await?;
        session_manager.insert_client(session_id, client).await;

        let pty = Arc::new(SshPtySession::new(channel));
        session_manager.insert_pty(session_id, pty.clone()).await;

        let pty_generation = session_manager.get_pty_generation(session_id).await;

        if let Some(cmd) = startup_command {
            let cmd_bytes = format!("{}\n", cmd);
            if let Err(e) = pty.write(cmd_bytes.as_bytes()).await {
                tracing::warn!("Failed to send startup command to session {}: {}", session_id, e);
            } else {
                tracing::info!("Sent startup command to session {}: {}", session_id, cmd);
            }
        }

        let app_handle = app.clone();
        let sid = session_id;
        let sm = session_manager.clone();
        let reconnect_config = reconnect_config.filter(|c| c.auto_reconnect && c.max_attempts > 0);
        let can_reconnect = reconnect_config.is_some() && profile.auth_type != AuthType::Password;
        tokio::spawn(async move {
            loop {
                match pty.read().await {
                    Ok(data) => {
                        sm.feed_command_capture(sid, &data).await;
                        sm.append_scrollback(sid, &data).await;
                        if let Some(ch) = sm.get_terminal_channel(sid).await {
                            let _ = ch.send(String::from_utf8_lossy(&data).into_owned());
                        }
                    }
                    Err(_) => {
                        if sm.get_pty_generation(sid).await > pty_generation {
                            break;
                        }

                        let exit_code = pty.exit_status().await;
                        let (code, reason) = match exit_code {
                            Some(code) => (code as i32, "exit"),
                            None => (-1, "disconnected"),
                        };

                        let should_auto_reconnect = can_reconnect
                            && reason == "disconnected"
                            && sm.get_client(sid).await.is_none();

                        if should_auto_reconnect {
                            let cfg = reconnect_config.as_ref().unwrap();
                            let mut reconnected = false;

                            for attempt in 1..=cfg.max_attempts {
                                let delay = std::cmp::min(
                                    cfg.backoff_initial_ms.saturating_mul(1 << (attempt - 1)),
                                    cfg.backoff_max_ms,
                                );

                                events::emit_reconnect_attempt(
                                    &app_handle,
                                    sid,
                                    attempt,
                                    cfg.max_attempts,
                                    delay,
                                );
                                events::emit_connection_state(&app_handle, sid, "reconnecting");

                                tracing::info!(
                                    "Session {} auto-reconnect attempt {}/{} in {}ms",
                                    sid, attempt, cfg.max_attempts, delay
                                );

                                tokio::time::sleep(std::time::Duration::from_millis(delay)).await;

                                let host_key_handle = sm.host_key_handle();
                                let passphrase_handle = sm.passphrase_handle();

                                let reconnect_result = SshClient::connect(
                                    app_handle.clone(),
                                    pool.clone(),
                                    &profile.hostname,
                                    profile.port,
                                    &profile.username,
                                    &profile.auth_type,
                                    profile.private_key_path.as_deref(),
                                    None,
                                    host_key_handle,
                                    &passphrase_handle,
                                    &sm.credential_cache,
                                )
                                .await;

                                match reconnect_result {
                                    Ok(new_client) => {
                                        let mut new_client = new_client;
                                        let new_channel = match new_client.open_shell(80, 24).await {
                                            Ok(ch) => ch,
                                            Err(e) => {
                                                tracing::warn!(
                                                    "Session {} auto-reconnect: open_shell failed: {}",
                                                    sid, e
                                                );
                                                let _ = new_client.disconnect().await;
                                                continue;
                                            }
                                        };
                                        sm.insert_client(sid, new_client).await;

                                        let new_pty = Arc::new(SshPtySession::new(new_channel));
                                        sm.insert_pty(sid, new_pty.clone()).await;
                                        sm.set_session_active(sid).await;

                                        if let Some(cmd) = profile.startup_command.as_deref() {
                                            let cmd_bytes = format!("{}\n", cmd);
                                            let _ = new_pty.write(cmd_bytes.as_bytes()).await;
                                        }

                                        events::emit_connection_state(&app_handle, sid, "connected");
                                        tracing::info!(
                                            "Session {} auto-reconnected on attempt {}",
                                            sid, attempt
                                        );
                                        reconnected = true;

                                        let sm2 = sm.clone();
                                        let ah2 = app_handle.clone();
                                        tokio::spawn(async move {
                                            loop {
                                                match new_pty.read().await {
                                                    Ok(data) => {
                                                        sm2.feed_command_capture(sid, &data).await;
                                                        sm2.append_scrollback(sid, &data).await;
                                                        if let Some(ch) = sm2.get_terminal_channel(sid).await {
                                                            let _ = ch.send(String::from_utf8_lossy(&data).into_owned());
                                                        }
                                                    }
                                                    Err(_) => {
                                                        if sm2.get_pty_generation(sid).await > pty_generation {
                                                            break;
                                                        }

                                                        let ec = new_pty.exit_status().await;
                                                        let (c, r) = match ec {
                                                            Some(c) => (c as i32, "exit"),
                                                            None => (-1, "disconnected"),
                                                        };
                                                        events::emit_connection_state(&ah2, sid, "disconnected");
                                                        events::emit_terminal_exit(&ah2, sid, c, r);
                                                        sm2.cancel_command_capture(sid, "session disconnected").await;
                                                        sm2.remove_pty(sid).await;
                                                        sm2.remove_sftp_session(sid).await;
                                                        sm2.remove_home_dir(sid).await;
                                                        if let Some(client) = sm2.remove_client(sid).await {
                                                            let _ = client.disconnect().await;
                                                        }
                                                        sm2.remove_pty_generation(sid).await;
                                                        sm2.set_session_exited(sid).await;
                                                        tracing::info!("Session {} ended: {} (exit code {})", sid, r, c);
                                                        break;
                                                    }
                                                }
                                            }
                                        });
                                        break;
                                    }
                                    Err(e) => {
                                        tracing::warn!(
                                            "Session {} auto-reconnect attempt {} failed: {:?}",
                                            sid, attempt, e
                                        );
                                    }
                                }
                            }

                            if !reconnected {
                                events::emit_connection_state(&app_handle, sid, "failed");
                                events::emit_terminal_exit(&app_handle, sid, code, reason);
                                sm.cancel_command_capture(sid, "session disconnected").await;
                                sm.remove_pty(sid).await;
                                sm.remove_sftp_session(sid).await;
                                sm.remove_home_dir(sid).await;
                                if let Some(client) = sm.remove_client(sid).await {
                                    let _ = client.disconnect().await;
                                }
                                sm.remove_pty_generation(sid).await;
                                sm.set_session_exited(sid).await;
                                tracing::info!("Session {} auto-reconnect exhausted", sid);
                                break;
                            }
                            break;
                        } else {
                            events::emit_connection_state(&app_handle, sid, "disconnected");
                            events::emit_terminal_exit(&app_handle, sid, code, reason);

                            sm.cancel_command_capture(sid, "session disconnected").await;
                            sm.remove_pty(sid).await;
                            sm.remove_sftp_session(sid).await;
                            sm.remove_home_dir(sid).await;
                            if let Some(client) = sm.remove_client(sid).await {
                                let _ = client.disconnect().await;
                            }
                            sm.remove_pty_generation(sid).await;
                            sm.set_session_exited(sid).await;

                            tracing::info!(
                                "Session {} ended: {} (exit code {})",
                                sid, reason, code
                            );
                            break;
                        }
                    }
                }
            }
        });

        Ok(())
    }

    pub async fn disconnect(
        app: &AppHandle,
        session_manager: &SessionManager,
        session_id: Uuid,
    ) -> Result<(), DomainError> {
        events::emit_connection_state(app, session_id, "disconnecting");

        if let Some(pty) = session_manager.remove_pty(session_id).await {
            let _ = pty.close().await;
        }

        if let Some(client) = session_manager.remove_client(session_id).await {
            let _ = client.disconnect().await;
        }

        session_manager.remove_sftp_session(session_id).await;
        session_manager.remove_home_dir(session_id).await;
        session_manager.remove_session_info(session_id).await;
        session_manager.remove_scrollback(session_id).await;
        session_manager.remove_terminal_channel(session_id).await;
        session_manager.remove_pty_generation(session_id).await;
        session_manager.cancel_command_capture(session_id, "session disconnected").await;

        events::emit_connection_state(app, session_id, "disconnected");
        tracing::info!("Session {} disconnected", session_id);

        Ok(())
    }

    pub async fn reconnect(
        app: &AppHandle,
        pool: &SqlitePool,
        session_manager: &SessionManager,
        session_id: Uuid,
        profile: &ServerProfile,
        password: Option<&str>,
    ) -> Result<(), DomainError> {
        events::emit_connection_state(app, session_id, "reconnecting");

        session_manager.bump_pty_generation(session_id).await;

        if let Some(pty) = session_manager.remove_pty(session_id).await {
            let _ = pty.close().await;
        }
        if let Some(client) = session_manager.remove_client(session_id).await {
            let _ = client.disconnect().await;
        }

        session_manager.remove_sftp_session(session_id).await;
        session_manager.remove_home_dir(session_id).await;
        session_manager.clear_scrollback(session_id).await;

        let host_key_handle = session_manager.host_key_handle();
        let passphrase_handle = session_manager.passphrase_handle();
        let client = SshClient::connect(
            app.clone(),
            pool.clone(),
            &profile.hostname,
            profile.port,
            &profile.username,
            &profile.auth_type,
            profile.private_key_path.as_deref(),
            password,
            host_key_handle,
            &passphrase_handle,
            &session_manager.credential_cache,
        )
        .await
        .map_err(|e| {
            let err_msg = format!("{:?}", e);
            tracing::error!("Reconnect failed to {}@{}: {}", profile.username, profile.hostname, err_msg);
            events::emit_connection_error(app, session_id, &err_msg, "connection_error");
            events::emit_connection_state(app, session_id, "failed");
            e
        })?;

        session_manager.insert_client(session_id, client).await;
        session_manager.set_session_active(session_id).await;
        events::emit_connection_state(app, session_id, "connected");

        tracing::info!("Session {} reconnected", session_id);
        Ok(())
    }
}
