use std::time::Duration;
use uuid::Uuid;

use crate::domain::mcp::command_capture::ExecResult;
use crate::error::domain::DomainError;
use crate::state::SessionManager;

pub struct McpCommandService;

impl McpCommandService {
    pub async fn execute(
        session_manager: &SessionManager,
        session_id: Uuid,
        command: &str,
        timeout_secs: u64,
    ) -> Result<ExecResult, DomainError> {
        let pty = session_manager
            .get_pty(session_id)
            .await
            .ok_or_else(|| DomainError::SessionNotFound(session_id.to_string()))?;

        let marker = Uuid::new_v4();
        let pty_generation = session_manager.get_pty_generation(session_id).await;

        let rx = session_manager
            .command_captures
            .lock()
            .await
            .register(session_id, marker, pty_generation);

        let wrapped = format!(
            "printf '\\x1eMCP_START_{}\\x1e\\n'; {}; printf '\\x1eMCP_END_{}_{}\\x1e\\n'\n",
            marker.simple(),
            command,
            marker.simple(),
            "$?"
        );

        pty.write(wrapped.as_bytes()).await?;

        tracing::info!(
            "MCP executing command on session {} (marker: {})",
            session_id,
            marker.simple()
        );

        match tokio::time::timeout(Duration::from_secs(timeout_secs), rx).await {
            Ok(Ok(result)) => {
                tracing::info!(
                    "MCP command completed on session {} (exit code: {})",
                    session_id,
                    result.exit_code
                );
                Ok(result)
            }
            Ok(Err(_)) => {
                session_manager
                    .cancel_command_capture(session_id, "capture channel closed")
                    .await;
                Err(DomainError::Terminal(
                    "Command capture failed: channel closed".to_string(),
                ))
            }
            Err(_) => {
                let _ = pty.write(b"\x03").await;
                session_manager
                    .cancel_command_capture(session_id, "timeout")
                    .await;
                tracing::warn!(
                    "MCP command timed out on session {} after {}s",
                    session_id,
                    timeout_secs
                );
                Err(DomainError::Terminal(format!(
                    "Command timed out after {}s",
                    timeout_secs
                )))
            }
        }
    }
}
