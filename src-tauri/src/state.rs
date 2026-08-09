use sqlx::SqlitePool;
use crate::application::credential_service::CredentialService;

pub struct AppState {
    pub db: Option<SqlitePool>,
    pub credential_service: CredentialService,
}

impl AppState {
    pub fn new() -> Self {
        Self {
            db: None,
            credential_service: CredentialService::new(),
        }
    }

    pub async fn init(&mut self, app_data_dir: &std::path::Path) -> Result<(), crate::error::domain::DomainError> {
        let db_path = app_data_dir.join("klyra.db");
        let pool = crate::infrastructure::database::pool::create_pool(&db_path).await?;
        self.db = Some(pool);
        tracing::info!("Application state initialized");
        Ok(())
    }

    pub fn db(&self) -> Result<&SqlitePool, crate::error::ipc::IpcError> {
        self.db.as_ref().ok_or_else(|| crate::error::ipc::IpcError::new("DB_NOT_INITIALIZED", "Database is not initialized"))
    }

    pub fn db_clone(&self) -> Result<SqlitePool, crate::error::ipc::IpcError> {
        self.db.as_ref().map(|p| p.clone()).ok_or_else(|| crate::error::ipc::IpcError::new("DB_NOT_INITIALIZED", "Database is not initialized"))
    }
}

impl Default for AppState {
    fn default() -> Self {
        Self::new()
    }
}
