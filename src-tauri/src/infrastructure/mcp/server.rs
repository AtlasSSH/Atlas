use std::sync::atomic::AtomicBool;
use std::sync::Arc;

use crate::infrastructure::mcp::consent::ConsentManager;
use crate::infrastructure::mcp::transport::{create_router, McpServerState};
use crate::state::SessionManager;
use sqlx::SqlitePool;
use tauri::AppHandle;

pub struct McpServer {
    pub handle: Option<tauri::async_runtime::JoinHandle<Result<(), std::io::Error>>>,
    pub yolo_mode: Arc<AtomicBool>,
}

impl McpServer {
    pub fn start(
        app: AppHandle,
        session_manager: Arc<SessionManager>,
        consent_manager: Arc<ConsentManager>,
        pool: SqlitePool,
        port: u16,
        yolo_mode: bool,
    ) -> Self {
        let yolo_flag = Arc::new(AtomicBool::new(yolo_mode));

        let state = Arc::new(McpServerState {
            app,
            session_manager,
            consent_manager,
            sessions: tokio::sync::Mutex::new(std::collections::HashMap::new()),
            session_locks: tokio::sync::Mutex::new(std::collections::HashMap::new()),
            pool,
            yolo_mode: yolo_flag.clone(),
        });

        let router = create_router(state);

        let addr = format!("0.0.0.0:{}", port);
        tracing::info!("Starting MCP server on {}", addr);

        let handle = tauri::async_runtime::spawn(async move {
            let listener = tokio::net::TcpListener::bind(&addr).await?;
            axum::serve(listener, router).await
        });

        Self {
            handle: Some(handle),
            yolo_mode: yolo_flag,
        }
    }

    pub fn stop(&mut self) {
        if let Some(handle) = self.handle.take() {
            handle.abort();
            tracing::info!("MCP server stopped");
        }
    }

    pub fn set_yolo_mode(&self, enabled: bool) {
        self.yolo_mode.store(enabled, std::sync::atomic::Ordering::Relaxed);
        tracing::info!("MCP YOLO mode set to {}", enabled);
    }
}

impl Drop for McpServer {
    fn drop(&mut self) {
        self.stop();
    }
}
