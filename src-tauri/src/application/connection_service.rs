use std::sync::Arc;
use std::time::Duration;
use sqlx::SqlitePool;
use tauri::{AppHandle, Manager};
use uuid::Uuid;

use crate::domain::connection::models::{AuthType, ServerProfile};
use crate::domain::credentials::store::CredentialStore;
use crate::error::domain::DomainError;
use crate::events;
use crate::infrastructure::database::settings_repo;
use crate::infrastructure::ssh::client::SshClient;
use crate::infrastructure::ssh::pty::SshPtySession;
use crate::state::{AppState, SessionInfo, SessionManager};

async fn resolve_stored_password(app: &AppHandle, profile: &ServerProfile) -> Option<String> {
    if profile.auth_type != AuthType::Password {
        return None;
    }
    let credential_id = profile.credential_id.as_ref()?;
    let store = {
        let state = app.state::<std::sync::Mutex<AppState>>();
        let s = state.lock().ok()?;
        s.sync_credential_store.clone()
    };
    store.get_credential(credential_id).await.ok().flatten()
}

pub async fn build_reconnect_config(profile: &ServerProfile, pool: &SqlitePool) -> Option<ReconnectConfig> {
    let prefs = &profile.connection_prefs;
    let global_auto_reconnect = settings_repo::get_setting(pool, "ssh_auto_reconnect")
        .await
        .ok()
        .flatten()
        .map(|v| v == "true")
        .unwrap_or(true);
    let auto_reconnect = prefs.auto_reconnect.unwrap_or(global_auto_reconnect);
    if !auto_reconnect {
        return None;
    }
    Some(ReconnectConfig {
        auto_reconnect: true,
        max_attempts: prefs.max_reconnect_attempts.unwrap_or(5),
        backoff_initial_ms: prefs.reconnect_backoff_initial_ms.unwrap_or(1000),
        backoff_max_ms: prefs.reconnect_backoff_max_ms.unwrap_or(60000),
    })
}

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

        let keepalive = resolve_keepalive(profile, pool).await;

        let client = SshClient::connect(
            app.clone(),
            pool.clone(),
            session_id,
            &profile.hostname,
            profile.port,
            &profile.username,
            &profile.auth_type,
            profile.private_key_path.as_deref(),
            password,
            host_key_handle,
            &passphrase_handle,
            &session_manager.credential_cache,
            keepalive.interval,
            keepalive.max,
            keepalive.connect_timeout,
        )
        .await
        .map_err(|e| {
            let err_msg = format!("{:?}", e);
            tracing::error!("Connection failed to {}@{}: {}", profile.username, profile.hostname, err_msg);
            events::emit_connection_error(app, session_id, &err_msg, "connection_error");
            events::emit_connection_state(app, session_id, "failed");
            e
        })?;

        session_manager.insert_client(session_id, Arc::new(client)).await;

        if let Some(pw) = password {
            session_manager.set_cached_password(session_id, pw.to_string()).await;
        }

        let session_info = SessionInfo {
            session_id,
            profile_id: Some(profile.id),
            profile_name: Some(profile.name.clone()),
            terminal_type: "ssh".to_string(),
            hostname: Some(profile.hostname.clone()),
            username: Some(profile.username.clone()),
            exited: false,
            display_name: None,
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
        let keepalive = resolve_keepalive(&profile, &pool).await;
        let client = session_manager
            .get_client(session_id)
            .await
            .ok_or_else(|| DomainError::SessionNotFound(session_id.to_string()))?;

        let channel = client.open_shell(cols, rows).await?;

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

        let reconnect_config = reconnect_config.filter(|c| c.auto_reconnect && c.max_attempts > 0);

        spawn_pty_read_loop(
            session_manager.clone(),
            session_id,
            app.clone(),
            pty,
            pty_generation,
            reconnect_config,
            keepalive,
            pool,
            profile,
        );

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
            if let Err(e) = client.disconnect().await {
                tracing::warn!(session_id = %session_id, error = %e, "Failed to disconnect SSH client");
            }
        }

        session_manager.remove_sftp_session(session_id).await;
        session_manager.remove_home_dir(session_id).await;
        session_manager.remove_session_info(session_id).await;
        session_manager.remove_scrollback(session_id).await;
        session_manager.remove_terminal_channel(session_id).await;
        session_manager.remove_pty_generation(session_id).await;
        session_manager.remove_cached_password(session_id).await;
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

        // Prefer an explicitly resolved password, then fall back to the one
        // cached for this session, and finally to the stored credential.
        // Password-based sessions otherwise lose their credentials on
        // reconnect when the credential store lookup doesn't return anything.
        let password = match password {
            Some(pw) => Some(pw.to_string()),
            None => match session_manager.get_cached_password(session_id).await {
                Some(pw) => Some(pw),
                None => resolve_stored_password(app, profile).await,
            },
        };

        session_manager.bump_pty_generation(session_id).await;

        if let Some(pty) = session_manager.remove_pty(session_id).await {
            let _ = pty.close().await;
        }
        if let Some(client) = session_manager.remove_client(session_id).await {
            if let Err(e) = client.disconnect().await {
                tracing::warn!(session_id = %session_id, error = %e, "Failed to disconnect SSH client during reconnect");
            }
        }

        session_manager.remove_sftp_session(session_id).await;
        session_manager.remove_home_dir(session_id).await;
        session_manager.clear_scrollback(session_id).await;

        let host_key_handle = session_manager.host_key_handle();
        let passphrase_handle = session_manager.passphrase_handle();
        let keepalive = resolve_keepalive(profile, pool).await;
        let client = SshClient::connect(
            app.clone(),
            pool.clone(),
            session_id,
            &profile.hostname,
            profile.port,
            &profile.username,
            &profile.auth_type,
            profile.private_key_path.as_deref(),
            password.as_deref(),
            host_key_handle,
            &passphrase_handle,
            &session_manager.credential_cache,
            keepalive.interval,
            keepalive.max,
            keepalive.connect_timeout,
        )
        .await
        .map_err(|e| {
            let err_msg = format!("{:?}", e);
            tracing::error!("Reconnect failed to {}@{}: {}", profile.username, profile.hostname, err_msg);
            events::emit_connection_error(app, session_id, &err_msg, "connection_error");
            events::emit_connection_state(app, session_id, "failed");
            events::emit_terminal_exit(app, session_id, -1, "reconnect_failed");
            e
        })?;

        session_manager.insert_client(session_id, Arc::new(client)).await;
        session_manager.set_session_active(session_id).await;

        if let Some(pw) = password.as_deref() {
            session_manager.set_cached_password(session_id, pw.to_string()).await;
        }

        events::emit_connection_state(app, session_id, "connected");

        tracing::info!("Session {} reconnected", session_id);
        Ok(())
    }
}

async fn cleanup_session(sm: &SessionManager, sid: Uuid, code: i32, reason: &str) {
    let info = sm.get_session_info(sid).await;
    let (hostname, username) = info
        .as_ref()
        .map(|i| (i.hostname.clone(), i.username.clone()))
        .unwrap_or((None, None));

    sm.cancel_command_capture(sid, "session disconnected").await;
    sm.remove_pty(sid).await;
    if let Some(client) = sm.remove_client(sid).await {
        if let Err(e) = client.disconnect().await {
            tracing::debug!(session_id = %sid, error = %e, "Failed to disconnect SSH client during cleanup");
        }
    }
    sm.remove_sftp_session(sid).await;
    sm.remove_home_dir(sid).await;
    sm.remove_pty_generation(sid).await;
    // Keep the cached password: the user may still manually reconnect this
    // session. It is removed on explicit disconnect or tab close.
    sm.set_session_exited(sid).await;
    tracing::warn!(
        session_id = %sid,
        hostname = ?hostname,
        username = ?username,
        exit_code = code,
        reason = %reason,
        "Session ended"
    );
}

#[derive(Clone, Copy)]
struct KeepaliveSettings {
    interval: Option<Duration>,
    max: usize,
    connect_timeout: Option<Duration>,
    response_timeout: Duration,
}

async fn resolve_keepalive(
    profile: &ServerProfile,
    pool: &SqlitePool,
) -> KeepaliveSettings {
    let prefs = &profile.connection_prefs;

    let global_enabled = settings_repo::get_setting(pool, "ssh_keepalive_enabled")
        .await
        .ok()
        .flatten()
        .map(|v| v == "true")
        .unwrap_or(true);
    let global_interval = settings_repo::get_setting(pool, "ssh_keepalive_interval_secs")
        .await
        .ok()
        .flatten()
        .and_then(|v| v.parse().ok())
        .unwrap_or(15u32);
    let global_connect_timeout = settings_repo::get_setting(pool, "ssh_connection_timeout_secs")
        .await
        .ok()
        .flatten()
        .and_then(|v| v.parse().ok())
        .filter(|v: &u32| *v > 0);
    let global_response_timeout = settings_repo::get_setting(pool, "ssh_keepalive_timeout_secs")
        .await
        .ok()
        .flatten()
        .and_then(|v| v.parse().ok())
        .filter(|v: &u32| *v > 0)
        .unwrap_or(10u32);

    let enabled = prefs.keepalive_enabled.unwrap_or(global_enabled);
    let interval = prefs.keepalive_interval_secs.unwrap_or(global_interval);
    let connect_timeout = prefs
        .connection_timeout_secs
        .filter(|v| *v > 0)
        .or(global_connect_timeout)
        .map(|v| Duration::from_secs(v as u64));
    let response_timeout = Duration::from_secs(
        prefs
            .keepalive_timeout_secs
            .filter(|v| *v > 0)
            .unwrap_or(global_response_timeout) as u64,
    );

    // keepalive_max = 0 disables russh's keepalive timeout: inbound
    // GLOBAL_REQUESTs clear received_data, preventing alive_timeouts from
    // resetting and causing false KeepaliveTimeout disconnects on idle
    // sessions (still present in russh 0.63). Keepalive packets are still
    // sent every interval; dead-connection detection is handled by the
    // ping task in spawn_pty_read_loop instead.
    KeepaliveSettings {
        interval: if enabled && interval > 0 {
            Some(Duration::from_secs(interval as u64))
        } else {
            None
        },
        max: 0,
        connect_timeout,
        response_timeout,
    }
}

fn spawn_pty_read_loop(
    sm: Arc<SessionManager>,
    sid: Uuid,
    app_handle: AppHandle,
    pty: Arc<SshPtySession>,
    pty_generation: u64,
    reconnect_config: Option<ReconnectConfig>,
    keepalive: KeepaliveSettings,
    pool: SqlitePool,
    profile: ServerProfile,
) {
    let can_reconnect = reconnect_config.is_some();
    let keepalive_response_timeout = keepalive.response_timeout;

    if let Some(interval) = keepalive.interval {
        let sm_k = sm.clone();
        tokio::spawn(async move {
            // russh's internal keepalive timeout is disabled (keepalive_max = 0)
            // because inbound GLOBAL_REQUESTs reset received_data and cause false
            // timeouts. This ping task provides real liveness detection instead:
            // send_ping awaits a server reply, so a dead connection is detected
            // and dropped within response_timeout, letting auto-reconnect engage.
            let mut failures = 0u32;
            loop {
                tokio::time::sleep(interval).await;
                // Exit when the session was replaced (generation bump on
                // reconnect) or torn down (pty removed on disconnect/cleanup;
                // the generation map entry is removed rather than bumped, so
                // the generation check alone can't see teardown).
                if sm_k.get_pty_generation(sid).await > pty_generation
                    || sm_k.get_pty(sid).await.is_none()
                {
                    break;
                }
                match tokio::time::timeout(keepalive_response_timeout, sm_k.ping_client(sid)).await {
                    Ok(Some(Ok(()))) => failures = 0,
                    Ok(None) => {} // no client in the map: session is being torn down or reconnected
                    Ok(Some(Err(e))) => {
                        failures += 1;
                        tracing::warn!(session_id = %sid, error = %e, failures, "SSH liveness ping failed");
                    }
                    Err(_) => {
                        failures += 1;
                        tracing::warn!(session_id = %sid, failures, "SSH liveness ping timed out");
                    }
                }
                if failures >= 2 {
                    tracing::warn!(session_id = %sid, "SSH connection unresponsive, dropping for reconnect");
                    if let Some(client) = sm_k.remove_client(sid).await {
                        let _ = client.disconnect().await;
                    }
                    break;
                }
            }
        });
    }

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
                    tracing::warn!(session_id = %sid, "PTY read error");
                    if sm.get_pty_generation(sid).await > pty_generation {
                        break;
                    }

                    let exit_code = pty.exit_status().await;
                    let (code, reason) = match exit_code {
                        Some(code) => (code as i32, "exit"),
                        None => (-1, "disconnected"),
                    };

                    let should_auto_reconnect = can_reconnect
                        && reason == "disconnected";

                    tracing::warn!(
                        session_id = %sid,
                        exit_code = code,
                        reason = %reason,
                        will_reconnect = should_auto_reconnect,
                        "PTY read loop ended"
                    );
                    if should_auto_reconnect {
                        sm.remove_client(sid).await;
                        let cfg = reconnect_config.as_ref().unwrap();
                        let mut reconnected = false;

                        // Preserve a "Connect As" username override, matching
                        // the manual reconnect path. Without it password auth
                        // may use the wrong account and fail.
                        let reconnect_username = sm
                            .get_session_info(sid)
                            .await
                            .and_then(|info| info.username)
                            .filter(|username| !username.is_empty())
                            .unwrap_or_else(|| profile.username.clone());
                        let mut reconnect_profile = profile.clone();
                        reconnect_profile.username = reconnect_username;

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

                            let ka = resolve_keepalive(&profile, &pool).await;
                            let cached_password = match sm.get_cached_password(sid).await {
                                Some(pw) => Some(pw),
                                None => {
                                    resolve_stored_password(&app_handle, &reconnect_profile).await
                                }
                            };
                            if let Some(pw) = cached_password.as_deref() {
                                sm.set_cached_password(sid, pw.to_string()).await;
                            }
                            let reconnect_result = SshClient::connect(
                                app_handle.clone(),
                                pool.clone(),
                                sid,
                                &profile.hostname,
                                profile.port,
                                &reconnect_profile.username,
                                &profile.auth_type,
                                profile.private_key_path.as_deref(),
                                cached_password.as_deref(),
                                host_key_handle,
                                &passphrase_handle,
                                &sm.credential_cache,
                                ka.interval,
                                ka.max,
                                ka.connect_timeout,
                            )
                            .await;

                            match reconnect_result {
                                Ok(new_client) => {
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
                                    sm.insert_client(sid, Arc::new(new_client)).await;
                                    sm.remove_sftp_session(sid).await;
                                    sm.remove_home_dir(sid).await;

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

                                    // Bump the generation so the previous read/ping
                                    // tasks observe it and exit.
                                    let new_generation = sm.bump_pty_generation(sid).await;
                                    spawn_pty_read_loop(
                                        sm.clone(),
                                        sid,
                                        app_handle.clone(),
                                        new_pty,
                                        new_generation,
                                        reconnect_config.clone(),
                                        ka,
                                        pool.clone(),
                                        reconnect_profile.clone(),
                                    );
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
                            cleanup_session(&sm, sid, code, reason).await;
                            tracing::warn!(session_id = %sid, "Auto-reconnect exhausted");
                            break;
                        }
                        break;
                    } else {
                        events::emit_connection_state(&app_handle, sid, "disconnected");
                        events::emit_terminal_exit(&app_handle, sid, code, reason);
                        cleanup_session(&sm, sid, code, reason).await;
                        break;
                    }
                }
            }
        }
    });
}
