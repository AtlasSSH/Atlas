use thiserror::Error;

#[derive(Debug, Error)]
pub enum DomainError {
    #[error("Session not found: {0}")]
    SessionNotFound(String),

    #[error("Authentication failed")]
    AuthenticationFailed,

    #[error("Connection refused: {0}")]
    ConnectionRefused(String),

    #[error("Connection lost: {0}")]
    ConnectionLost(String),

    #[error("Credential not found: {0}")]
    CredentialNotFound(String),

    #[error("Credential store error: {0}")]
    CredentialStore(String),

    #[error("Invalid private key file: {0}")]
    InvalidPrivateKey(String),

    #[error("Private key file not found: {0}")]
    PrivateKeyNotFound(String),

    #[error("SFTP error: {0}")]
    Sftp(String),

    #[error("File not found: {0}")]
    FileNotFound(String),

    #[error("Transfer failed: {0}")]
    TransferFailed(String),

    #[error("Transfer cancelled")]
    TransferCancelled,

    #[error("Terminal error: {0}")]
    Terminal(String),

    #[error("Database error: {0}")]
    Database(String),

    #[error("Migration error: {0}")]
    Migration(String),
}
