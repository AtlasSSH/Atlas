use std::sync::Arc;

use crate::infrastructure::mcp::consent::ConsentManager;
use crate::infrastructure::mcp::transport::{create_router, McpServerState};
use crate::state::SessionManager;
use tauri::AppHandle;

pub struct McpServer {
    pub handle: Option<tauri::async_runtime::JoinHandle<Result<(), std::io::Error>>>,
}

impl McpServer {
    pub fn start(
        app: AppHandle,
        session_manager: Arc<SessionManager>,
        consent_manager: Arc<ConsentManager>,
        port: u16,
    ) -> Self {
        let state = Arc::new(McpServerState {
            app,
            session_manager,
            consent_manager,
            sessions: tokio::sync::Mutex::new(std::collections::HashMap::new()),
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
        }
    }

    pub fn stop(&mut self) {
        if let Some(handle) = self.handle.take() {
            handle.abort();
            tracing::info!("MCP server stopped");
        }
    }
}

impl Drop for McpServer {
    fn drop(&mut self) {
        self.stop();
    }
}
