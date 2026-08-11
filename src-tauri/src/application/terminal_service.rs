use uuid::Uuid;

use crate::error::domain::DomainError;
use crate::state::SessionManager;

pub struct TerminalService;

impl TerminalService {
    pub async fn write(
        session_manager: &SessionManager,
        session_id: Uuid,
        data: &str,
    ) -> Result<(), DomainError> {
        let pty = session_manager
            .get_pty(session_id)
            .await
            .ok_or_else(|| DomainError::SessionNotFound(session_id.to_string()))?;
        pty.write(data.as_bytes()).await?;
        Ok(())
    }

    pub async fn resize(
        session_manager: &SessionManager,
        session_id: Uuid,
        cols: u16,
        rows: u16,
    ) -> Result<(), DomainError> {
        let pty = session_manager
            .get_pty(session_id)
            .await
            .ok_or_else(|| DomainError::SessionNotFound(session_id.to_string()))?;
        pty.resize(cols, rows).await?;
        Ok(())
    }

    pub async fn close(
        session_manager: &SessionManager,
        session_id: Uuid,
    ) -> Result<(), DomainError> {
        if let Some(pty) = session_manager.remove_pty(session_id).await {
            let _ = pty.close().await;
        }
        Ok(())
    }
}
