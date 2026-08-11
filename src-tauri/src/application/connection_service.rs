use std::sync::Arc;
use sqlx::SqlitePool;
use tauri::AppHandle;
use uuid::Uuid;

use crate::domain::connection::models::ServerProfile;
use crate::error::domain::DomainError;
use crate::events;
use crate::infrastructure::ssh::client::SshClient;
use crate::infrastructure::ssh::pty::SshPtySession;
use crate::state::{SessionInfo, SessionManager};

pub struct ConnectionService;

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
    ) -> Result<(), DomainError> {
        let mut client = session_manager
            .get_client(session_id)
            .await
            .ok_or_else(|| DomainError::SessionNotFound(session_id.to_string()))?;

        let channel = client.open_shell(cols, rows).await?;
        session_manager.insert_client(session_id, client).await;

        let pty = Arc::new(SshPtySession::new(channel));
        session_manager.insert_pty(session_id, pty.clone()).await;

        let app_handle = app.clone();
        let sid = session_id;
        let sm = session_manager.clone();
        tokio::spawn(async move {
            loop {
                match pty.read().await {
                    Ok(data) => {
                        sm.append_scrollback(sid, &data).await;
                        events::emit_terminal_data(&app_handle, sid, &data);
                    }
                    Err(_) => {
                        let exit_code = pty.exit_status().await;
                        let (code, reason) = match exit_code {
                            Some(code) => (code as i32, "exit"),
                            None => (-1, "disconnected"),
                        };

                        events::emit_connection_state(&app_handle, sid, "disconnected");
                        events::emit_terminal_exit(&app_handle, sid, code, reason);

                        sm.remove_pty(sid).await;
                        if let Some(client) = sm.remove_client(sid).await {
                            let _ = client.disconnect().await;
                        }
                        sm.set_session_exited(sid).await;

                        tracing::info!(
                            "Session {} ended: {} (exit code {})",
                            sid, reason, code
                        );
                        break;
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

        session_manager.remove_session_info(session_id).await;
        session_manager.remove_scrollback(session_id).await;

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

        if let Some(pty) = session_manager.remove_pty(session_id).await {
            let _ = pty.close().await;
        }
        if let Some(client) = session_manager.remove_client(session_id).await {
            let _ = client.disconnect().await;
        }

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
