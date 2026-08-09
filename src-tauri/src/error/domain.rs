use thiserror::Error;

#[derive(Debug, Error)]
pub enum DomainError {
    #[error("Server profile not found: {0}")]
    ServerProfileNotFound(String),

    #[error("Folder not found: {0}")]
    FolderNotFound(String),

    #[error("Session not found: {0}")]
    SessionNotFound(String),

    #[error("Authentication failed")]
    AuthenticationFailed,

    #[error("SSH key passphrase required")]
    PassphraseRequired,

    #[error("SSH key passphrase incorrect")]
    PassphraseIncorrect,

    #[error("Host key verification failed for {hostname}:{port}")]
    HostKeyVerificationFailed { hostname: String, port: u16 },

    #[error("Host key changed for {hostname}:{port}")]
    HostKeyChanged { hostname: String, port: u16 },

    #[error("Host key unknown for {hostname}:{port}")]
    HostKeyUnknown { hostname: String, port: u16 },

    #[error("Connection refused: {0}")]
    ConnectionRefused(String),

    #[error("Connection timeout after {0}s")]
    ConnectionTimeout(u32),

    #[error("Connection lost: {0}")]
    ConnectionLost(String),

    #[error("Network error: {0}")]
    Network(String),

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

    #[error("Permission denied: {0}")]
    PermissionDenied(String),

    #[error("Path traversal detected: {0}")]
    PathTraversal(String),

    #[error("Transfer failed: {0}")]
    TransferFailed(String),

    #[error("Transfer cancelled")]
    TransferCancelled,

    #[error("Terminal error: {0}")]
    Terminal(String),

    #[error("PTY creation failed: {0}")]
    PtyCreation(String),

    #[error("Database error: {0}")]
    Database(String),

    #[error("Migration error: {0}")]
    Migration(String),

    #[error("Invalid input: {0}")]
    InvalidInput(String),

    #[error("Not supported: {0}")]
    NotSupported(String),

    #[error("Internal error: {0}")]
    Internal(String),
}
