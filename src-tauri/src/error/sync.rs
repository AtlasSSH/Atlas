use thiserror::Error;

#[derive(Debug, Error)]
pub enum SyncError {
    #[error("S3 error: {0}")]
    S3(String),

    #[error("Encryption error: {0}")]
    Encryption(String),

    #[error("Decryption error: {0}")]
    Decryption(String),

    #[error("Serialization error: {0}")]
    Serialization(String),

    #[error("Deserialization error: {0}")]
    Deserialization(String),

    #[error("Database error: {0}")]
    Database(String),

    #[error("Config error: {0}")]
    Config(String),

    #[error("Credentials missing")]
    CredentialsMissing,

    #[error("Passphrase missing")]
    PassphraseMissing,

    #[error("Sync not configured")]
    NotConfigured,

    #[error("Remote object not found")]
    RemoteNotFound,

    #[error("IO error: {0}")]
    Io(String),
}

impl From<sqlx::Error> for SyncError {
    fn from(e: sqlx::Error) -> Self {
        SyncError::Database(e.to_string())
    }
}

impl From<serde_json::Error> for SyncError {
    fn from(e: serde_json::Error) -> Self {
        SyncError::Serialization(e.to_string())
    }
}

impl From<std::io::Error> for SyncError {
    fn from(e: std::io::Error) -> Self {
        SyncError::Io(e.to_string())
    }
}
