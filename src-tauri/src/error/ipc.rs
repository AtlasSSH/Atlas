use serde::{Deserialize, Serialize};
use crate::error::DomainError;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct IpcError {
    pub code: String,
    pub message: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub details: Option<String>,
}

impl IpcError {
    pub fn new(code: impl Into<String>, message: impl Into<String>) -> Self {
        Self {
            code: code.into(),
            message: message.into(),
            details: None,
        }
    }

    pub fn with_details(mut self, details: impl Into<String>) -> Self {
        self.details = Some(details.into());
        self
    }
}

impl From<DomainError> for IpcError {
    fn from(err: DomainError) -> Self {
        let (code, message) = match &err {
            DomainError::ServerProfileNotFound(_) => ("SERVER_NOT_FOUND", "Server profile not found"),
            DomainError::FolderNotFound(_) => ("FOLDER_NOT_FOUND", "Folder not found"),
            DomainError::SessionNotFound(_) => ("SESSION_NOT_FOUND", "Session not found"),
            DomainError::AuthenticationFailed => ("AUTH_FAILED", "Authentication failed"),
            DomainError::PassphraseRequired => ("PASSPHRASE_REQUIRED", "SSH key passphrase required"),
            DomainError::PassphraseIncorrect => ("PASSPHRASE_INCORRECT", "SSH key passphrase is incorrect"),
            DomainError::HostKeyVerificationFailed { .. } => ("HOST_KEY_FAILED", "Host key verification failed"),
            DomainError::HostKeyChanged { .. } => ("HOST_KEY_CHANGED", "Host key has changed"),
            DomainError::HostKeyUnknown { .. } => ("HOST_KEY_UNKNOWN", "Unknown host key"),
            DomainError::ConnectionRefused(_) => ("CONNECTION_REFUSED", "Connection refused"),
            DomainError::ConnectionTimeout(_) => ("CONNECTION_TIMEOUT", "Connection timed out"),
            DomainError::ConnectionLost(_) => ("CONNECTION_LOST", "Connection lost"),
            DomainError::Network(_) => ("NETWORK_ERROR", "Network error"),
            DomainError::CredentialNotFound(_) => ("CREDENTIAL_NOT_FOUND", "Credential not found"),
            DomainError::CredentialStore(_) => ("CREDENTIAL_STORE_ERROR", "Credential store error"),
            DomainError::InvalidPrivateKey(_) => ("INVALID_PRIVATE_KEY", "Invalid private key file"),
            DomainError::PrivateKeyNotFound(_) => ("PRIVATE_KEY_NOT_FOUND", "Private key file not found"),
            DomainError::Sftp(_) => ("SFTP_ERROR", "SFTP error"),
            DomainError::FileNotFound(_) => ("FILE_NOT_FOUND", "File not found"),
            DomainError::PermissionDenied(_) => ("PERMISSION_DENIED", "Permission denied"),
            DomainError::PathTraversal(_) => ("PATH_TRAVERSAL", "Path traversal detected"),
            DomainError::TransferFailed(_) => ("TRANSFER_FAILED", "Transfer failed"),
            DomainError::TransferCancelled => ("TRANSFER_CANCELLED", "Transfer cancelled"),
            DomainError::Terminal(_) => ("TERMINAL_ERROR", "Terminal error"),
            DomainError::PtyCreation(_) => ("PTY_ERROR", "Failed to create terminal"),
            DomainError::Database(_) => ("DATABASE_ERROR", "Database error"),
            DomainError::Migration(_) => ("MIGRATION_ERROR", "Database migration error"),
            DomainError::InvalidInput(_) => ("INVALID_INPUT", "Invalid input"),
            DomainError::NotSupported(_) => ("NOT_SUPPORTED", "Feature not supported"),
            DomainError::Internal(_) => ("INTERNAL_ERROR", "An internal error occurred"),
        };

        IpcError {
            code: code.to_string(),
            message: message.to_string(),
            details: Some(err.to_string()),
        }
    }
}

impl From<anyhow::Error> for IpcError {
    fn from(err: anyhow::Error) -> Self {
        IpcError::new("INTERNAL_ERROR", "An internal error occurred")
            .with_details(err.to_string())
    }
}
