use std::sync::atomic::AtomicBool;
use std::sync::{Arc, RwLock};

use regex::Regex;

use crate::infrastructure::mcp::consent::ConsentManager;
use crate::infrastructure::mcp::transport::{create_router, McpServerState};
use crate::state::SessionManager;
use sqlx::SqlitePool;
use tauri::AppHandle;

pub fn compile_command_allowlist(patterns: &[String]) -> Vec<Regex> {
    patterns
        .iter()
        .filter_map(|pattern| {
            let pattern = pattern.trim();
            if pattern.is_empty() {
                return None;
            }
            match Regex::new(&format!("^(?:{})$", pattern)) {
                Ok(regex) => Some(regex),
                Err(e) => {
                    tracing::warn!(
                        pattern = %pattern,
                        error = %e,
                        "Ignoring invalid MCP command allowlist pattern"
                    );
                    None
                }
            }
        })
        .collect()
}

pub fn validate_command_allowlist(patterns: &[String]) -> Result<(), String> {
    for pattern in patterns {
        let trimmed = pattern.trim();
        if trimmed.is_empty() {
            return Err("Allowlist patterns cannot be empty".to_string());
        }
        Regex::new(&format!("^(?:{})$", trimmed))
            .map_err(|e| format!("Invalid regex '{}': {}", trimmed, e))?;
    }
    Ok(())
}

pub struct McpServer {
    pub handle: Option<tauri::async_runtime::JoinHandle<Result<(), std::io::Error>>>,
    pub yolo_mode: Arc<AtomicBool>,
    pub command_allowlist: Arc<RwLock<Vec<Regex>>>,
}

impl McpServer {
    pub fn start(
        app: AppHandle,
        session_manager: Arc<SessionManager>,
        consent_manager: Arc<ConsentManager>,
        pool: SqlitePool,
        port: u16,
        yolo_mode: bool,
        command_allowlist: Vec<String>,
    ) -> Self {
        let yolo_flag = Arc::new(AtomicBool::new(yolo_mode));
        let allowlist = Arc::new(RwLock::new(compile_command_allowlist(&command_allowlist)));

        let state = Arc::new(McpServerState {
            app,
            session_manager,
            consent_manager,
            sessions: tokio::sync::Mutex::new(std::collections::HashMap::new()),
            session_locks: tokio::sync::Mutex::new(std::collections::HashMap::new()),
            pool,
            yolo_mode: yolo_flag.clone(),
            command_allowlist: allowlist.clone(),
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
            command_allowlist: allowlist,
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

    pub fn set_command_allowlist(&self, patterns: &[String]) {
        let compiled = compile_command_allowlist(patterns);
        if let Ok(mut allowlist) = self.command_allowlist.write() {
            *allowlist = compiled;
        }
        tracing::info!(
            "MCP command allowlist updated ({} patterns)",
            patterns.len()
        );
    }
}

impl Drop for McpServer {
    fn drop(&mut self) {
        self.stop();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn allowlist_matches_whole_command() {
        let allowlist = compile_command_allowlist(&["rm -rf /tmp".to_string()]);

        assert!(allowlist[0].is_match("rm -rf /tmp"));
        assert!(!allowlist[0].is_match("sudo rm -rf /tmp"));
        assert!(!allowlist[0].is_match("rm -rf /tmp && rm -rf /"));
    }

    #[test]
    fn allowlist_rejects_invalid_or_empty_patterns() {
        assert!(validate_command_allowlist(&["[".to_string()]).is_err());
        assert!(validate_command_allowlist(&["   ".to_string()]).is_err());
        assert!(validate_command_allowlist(&["rm -rf /tmp".to_string()]).is_ok());
    }
}
