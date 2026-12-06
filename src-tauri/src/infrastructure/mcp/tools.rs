use serde_json::{json, Value};
use uuid::Uuid;

use crate::application::connection_service::{ConnectionService, build_reconnect_config};
use crate::application::mcp_command_service::McpCommandService;
use crate::application::profile_service::ProfileService;
use crate::domain::files::provider::FileProvider;
use crate::domain::mcp::command_capture::ExecResult;
use crate::error::domain::DomainError;
use crate::infrastructure::mcp::consent::{ConsentManager, ConsentRequest, new_request_id};
use crate::infrastructure::mcp::protocol::{ContentBlock, ToolCallResult, ToolInfo};
use crate::infrastructure::sftp::file_provider::SftpFileProvider;
use crate::state::{SessionInfo, SessionManager};
use sqlx::SqlitePool;
use std::sync::Arc;
use tauri::AppHandle;

const DELETION_TOOLS: &[&str] = &["delete_file", "delete_directory"];

fn is_deletion_tool(tool_name: &str) -> bool {
    DELETION_TOOLS.contains(&tool_name)
}

fn command_contains_deletion(command: &str) -> bool {
    let lower = command.to_lowercase();
    let words: Vec<&str> = lower.split_whitespace().collect();
    for word in &words {
        let stripped = word.trim_start_matches(|c: char| !c.is_alphanumeric());
        if matches!(stripped, "rm" | "rmdir" | "unlink" | "shred") {
            return true;
        }
    }
    false
}

pub fn tool_definitions() -> Vec<ToolInfo> {
    vec![
        ToolInfo {
            name: "list_sessions".to_string(),
            description: "List all active SSH sessions in Atlas. Returns session IDs, profile names, hostnames, and usernames.".to_string(),
            input_schema: json!({
                "type": "object",
                "properties": {},
                "additionalProperties": false
            }),
        },
        ToolInfo {
            name: "list_directory".to_string(),
            description: "List files and directories in a remote path on the connected SSH session.".to_string(),
            input_schema: json!({
                "type": "object",
                "properties": {
                    "sessionId": { "type": "string", "description": "Session ID from list_sessions" },
                    "path": { "type": "string", "description": "Remote directory path (e.g. /home/user)" }
                },
                "required": ["sessionId", "path"]
            }),
        },
        ToolInfo {
            name: "stat_file".to_string(),
            description: "Get metadata for a remote file or directory.".to_string(),
            input_schema: json!({
                "type": "object",
                "properties": {
                    "sessionId": { "type": "string" },
                    "path": { "type": "string", "description": "Remote file path" }
                },
                "required": ["sessionId", "path"]
            }),
        },
        ToolInfo {
            name: "read_file".to_string(),
            description: "Read the contents of a remote text file. Returns the file content as text.".to_string(),
            input_schema: json!({
                "type": "object",
                "properties": {
                    "sessionId": { "type": "string" },
                    "path": { "type": "string", "description": "Remote file path" },
                    "maxBytes": { "type": "integer", "description": "Maximum bytes to read (default 1MB)", "default": 1048576 }
                },
                "required": ["sessionId", "path"]
            }),
        },
        ToolInfo {
            name: "get_home_directory".to_string(),
            description: "Get the home directory path for the remote session.".to_string(),
            input_schema: json!({
                "type": "object",
                "properties": {
                    "sessionId": { "type": "string" }
                },
                "required": ["sessionId"]
            }),
        },
        ToolInfo {
            name: "execute_command".to_string(),
            description: "Execute a shell command on the remote SSH session. The command and its output are visible in the user's terminal in real-time. Requires user confirmation.".to_string(),
            input_schema: json!({
                "type": "object",
                "properties": {
                    "sessionId": { "type": "string" },
                    "command": { "type": "string", "description": "Shell command to execute" },
                    "timeoutSecs": { "type": "integer", "description": "Timeout in seconds (default 30)", "default": 30 }
                },
                "required": ["sessionId", "command"]
            }),
        },
        ToolInfo {
            name: "create_directory".to_string(),
            description: "Create a new directory on the remote server. Requires user confirmation.".to_string(),
            input_schema: json!({
                "type": "object",
                "properties": {
                    "sessionId": { "type": "string" },
                    "path": { "type": "string", "description": "Remote directory path to create" }
                },
                "required": ["sessionId", "path"]
            }),
        },
        ToolInfo {
            name: "create_file".to_string(),
            description: "Create or overwrite a remote file with the given content. Requires user confirmation.".to_string(),
            input_schema: json!({
                "type": "object",
                "properties": {
                    "sessionId": { "type": "string" },
                    "path": { "type": "string", "description": "Remote file path" },
                    "content": { "type": "string", "description": "File content to write" }
                },
                "required": ["sessionId", "path", "content"]
            }),
        },
        ToolInfo {
            name: "delete_file".to_string(),
            description: "Delete a remote file. Requires user confirmation.".to_string(),
            input_schema: json!({
                "type": "object",
                "properties": {
                    "sessionId": { "type": "string" },
                    "path": { "type": "string", "description": "Remote file path to delete" }
                },
                "required": ["sessionId", "path"]
            }),
        },
        ToolInfo {
            name: "delete_directory".to_string(),
            description: "Recursively delete a remote directory and all its contents. Requires user confirmation.".to_string(),
            input_schema: json!({
                "type": "object",
                "properties": {
                    "sessionId": { "type": "string" },
                    "path": { "type": "string", "description": "Remote directory path to delete" }
                },
                "required": ["sessionId", "path"]
            }),
        },
        ToolInfo {
            name: "rename_file".to_string(),
            description: "Rename or move a remote file or directory. Requires user confirmation.".to_string(),
            input_schema: json!({
                "type": "object",
                "properties": {
                    "sessionId": { "type": "string" },
                    "from": { "type": "string", "description": "Current remote path" },
                    "to": { "type": "string", "description": "New remote path" }
                },
                "required": ["sessionId", "from", "to"]
            }),
        },
        ToolInfo {
            name: "upload_file".to_string(),
            description: "Upload a local file to the remote server. Requires user confirmation.".to_string(),
            input_schema: json!({
                "type": "object",
                "properties": {
                    "sessionId": { "type": "string" },
                    "localPath": { "type": "string", "description": "Local file path" },
                    "remotePath": { "type": "string", "description": "Remote destination path" }
                },
                "required": ["sessionId", "localPath", "remotePath"]
            }),
        },
        ToolInfo {
            name: "download_file".to_string(),
            description: "Download a remote file to the local machine. Requires user confirmation.".to_string(),
            input_schema: json!({
                "type": "object",
                "properties": {
                    "sessionId": { "type": "string" },
                    "remotePath": { "type": "string", "description": "Remote file path" },
                    "localPath": { "type": "string", "description": "Local destination path" }
                },
                "required": ["sessionId", "remotePath", "localPath"]
            }),
        },
        ToolInfo {
            name: "reconnect_session".to_string(),
            description: "Reconnect a disconnected or exited SSH session using cached credentials. Requires user confirmation.".to_string(),
            input_schema: json!({
                "type": "object",
                "properties": {
                    "sessionId": { "type": "string", "description": "Session ID from list_sessions" }
                },
                "required": ["sessionId"]
            }),
        },
    ]
}

const DESTRUCTIVE_TOOLS: &[&str] = &[
    "execute_command",
    "create_directory",
    "create_file",
    "delete_file",
    "delete_directory",
    "rename_file",
    "upload_file",
    "download_file",
    "reconnect_session",
];

fn is_destructive(tool_name: &str) -> bool {
    DESTRUCTIVE_TOOLS.contains(&tool_name)
}

async fn ensure_sftp_provider(
    session_manager: &SessionManager,
    session_id: &str,
) -> Result<SftpFileProvider, DomainError> {
    let sid = Uuid::parse_str(session_id)
        .map_err(|e| DomainError::SessionNotFound(e.to_string()))?;

    if session_manager.get_sftp_session(sid).await.is_none() {
        session_manager.open_sftp_for_session(sid).await?;
    }

    let session = session_manager
        .get_sftp_session(sid)
        .await
        .ok_or_else(|| DomainError::Sftp("SFTP session not available".to_string()))?;

    Ok(SftpFileProvider::new(session))
}

fn find_session_info(sessions: &[SessionInfo], session_id: &str) -> Option<SessionInfo> {
    sessions.iter().find(|s| s.session_id.to_string() == session_id).cloned()
}

fn session_display_name(s: &SessionInfo) -> String {
    s.display_name.clone().or(s.profile_name.clone()).unwrap_or_else(|| "Unknown".to_string())
}

fn domain_to_string(e: &DomainError) -> String {
    e.to_string()
}

pub async fn handle_tool_call(
    app: &AppHandle,
    session_manager: &Arc<SessionManager>,
    consent_manager: &Arc<ConsentManager>,
    pool: &SqlitePool,
    yolo_mode: bool,
    command_allowlist: &[regex::Regex],
    tool_name: &str,
    args: &Value,
) -> ToolCallResult {
    let sessions = session_manager.list_mcp_available_sessions().await;

    let command = args
        .get("command")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim();
    let is_deletion_command = tool_name == "execute_command" && command_contains_deletion(command);
    let is_allowlisted =
        is_deletion_command && command_allowlist.iter().any(|pattern| pattern.is_match(command));

    let needs_consent = if yolo_mode {
        is_deletion_tool(tool_name) || (is_deletion_command && !is_allowlisted)
    } else {
        is_destructive(tool_name)
    };

    if yolo_mode && is_allowlisted {
        tracing::info!(
            tool = %tool_name,
            command = %command,
            "MCP deletion command auto-approved by allowlist (YOLO mode)"
        );
    }

    if needs_consent {
        let session_id = args
            .get("sessionId")
            .and_then(|v| v.as_str())
            .unwrap_or("");

        let session_info = find_session_info(&sessions, session_id);
        let session_name = session_info
            .as_ref()
            .map(|s| session_display_name(s))
            .unwrap_or_else(|| "Unknown".to_string());

        let consent_req = ConsentRequest {
            request_id: new_request_id(),
            tool_name: tool_name.to_string(),
            session_id: session_id.to_string(),
            session_name: session_name.clone(),
            params: args.clone(),
        };

        match consent_manager.request_consent(app, consent_req).await {
            Ok(true) => {}
            Ok(false) => {
                return ToolCallResult {
                    content: vec![ContentBlock::Text {
                        text: "User denied the operation".to_string(),
                    }],
                    is_error: Some(true),
                };
            }
            Err(e) => {
                return ToolCallResult {
                    content: vec![ContentBlock::Text {
                        text: format!("Consent request failed: {}", e),
                    }],
                    is_error: Some(true),
                };
            }
        }
    } else if yolo_mode && is_destructive(tool_name) {
        tracing::info!(tool = %tool_name, "MCP tool auto-approved (YOLO mode)");
    }

    let result = execute_tool(app, session_manager, pool, tool_name, args, &sessions).await;

    let (success, message) = match &result {
        Ok(text) => (true, text.clone()),
        Err(e) => (false, e.clone()),
    };

    let session_id = args
        .get("sessionId")
        .and_then(|v| v.as_str())
        .unwrap_or("");
    let session_name = find_session_info(&sessions, session_id)
        .map(|s| session_display_name(&s))
        .unwrap_or_else(|| "Unknown".to_string());

    crate::infrastructure::mcp::consent::emit_activity(
        app,
        tool_name,
        session_id,
        &session_name,
        success,
        &message,
    );

    match result {
        Ok(text) => ToolCallResult {
            content: vec![ContentBlock::Text { text }],
            is_error: None,
        },
        Err(e) => ToolCallResult {
            content: vec![ContentBlock::Text { text: e }],
            is_error: Some(true),
        },
    }
}

async fn execute_tool(
    _app: &AppHandle,
    session_manager: &Arc<SessionManager>,
    pool: &SqlitePool,
    tool_name: &str,
    args: &Value,
    sessions: &[SessionInfo],
) -> Result<String, String> {
    match tool_name {
        "list_sessions" => {
            let list: Vec<Value> = sessions
                .iter()
                .map(|s| {
                    json!({
                        "sessionId": s.session_id.to_string(),
                        "profileName": session_display_name(s),
                        "hostname": s.hostname,
                        "username": s.username,
                        "terminalType": s.terminal_type,
                        "exited": s.exited
                    })
                })
                .collect();
            Ok(json!({ "sessions": list }).to_string())
        }

        "list_directory" => {
            let session_id = args.get("sessionId").and_then(|v| v.as_str()).ok_or("Missing sessionId")?;
            let path = args.get("path").and_then(|v| v.as_str()).ok_or("Missing path")?;

            validate_session(sessions, session_id)?;
            let provider = ensure_sftp_provider(session_manager, session_id)
                .await
                .map_err(|e| domain_to_string(&e))?;

            let entries = provider.list_dir(path).await.map_err(|e| domain_to_string(&e))?;
            let list: Vec<Value> = entries
                .iter()
                .map(|e| {
                    json!({
                        "name": e.name,
                        "path": e.path,
                        "isDir": e.is_dir,
                        "size": e.size,
                        "modified": e.modified.map(|d| d.to_rfc3339()),
                        "permissions": e.permissions,
                        "isSymlink": e.is_symlink
                    })
                })
                .collect();
            Ok(json!({ "entries": list }).to_string())
        }

        "stat_file" => {
            let session_id = args.get("sessionId").and_then(|v| v.as_str()).ok_or("Missing sessionId")?;
            let path = args.get("path").and_then(|v| v.as_str()).ok_or("Missing path")?;

            validate_session(sessions, session_id)?;
            let provider = ensure_sftp_provider(session_manager, session_id)
                .await
                .map_err(|e| domain_to_string(&e))?;

            let entry = provider.stat(path).await.map_err(|e| domain_to_string(&e))?;
            Ok(json!({
                "name": entry.name,
                "path": entry.path,
                "isDir": entry.is_dir,
                "size": entry.size,
                "modified": entry.modified.map(|d| d.to_rfc3339()),
                "permissions": entry.permissions,
                "isSymlink": entry.is_symlink
            }).to_string())
        }

        "read_file" => {
            let session_id = args.get("sessionId").and_then(|v| v.as_str()).ok_or("Missing sessionId")?;
            let path = args.get("path").and_then(|v| v.as_str()).ok_or("Missing path")?;
            let max_bytes = args.get("maxBytes").and_then(|v| v.as_u64()).unwrap_or(1_048_576);

            validate_session(sessions, session_id)?;
            let provider = ensure_sftp_provider(session_manager, session_id)
                .await
                .map_err(|e| domain_to_string(&e))?;

            let temp_dir = std::env::temp_dir();
            let temp_path = temp_dir.join(format!("mcp_read_{}", Uuid::new_v4()));

            provider
                .download(path, temp_path.to_str().unwrap(), Box::new(|_, _| {}))
                .await
                .map_err(|e| domain_to_string(&e))?;

            let metadata = tokio::fs::metadata(&temp_path).await.map_err(|e| e.to_string())?;
            let file_size = metadata.len();
            let read_size = std::cmp::min(file_size, max_bytes);

            let mut file = tokio::fs::File::open(&temp_path).await.map_err(|e| e.to_string())?;
            use tokio::io::AsyncReadExt;
            let mut buf = vec![0u8; read_size as usize];
            let n = file.read(&mut buf).await.map_err(|e| e.to_string())?;
            buf.truncate(n);

            let _ = tokio::fs::remove_file(&temp_path).await;

            let content = String::from_utf8_lossy(&buf).into_owned();
            let truncated = file_size > max_bytes;
            let result = if truncated {
                json!({ "content": content, "truncated": true, "totalSize": file_size, "readSize": n })
            } else {
                json!({ "content": content, "truncated": false, "size": n })
            };
            Ok(result.to_string())
        }

        "get_home_directory" => {
            let session_id = args.get("sessionId").and_then(|v| v.as_str()).ok_or("Missing sessionId")?;

            validate_session(sessions, session_id)?;
            let sid = Uuid::parse_str(session_id).map_err(|e| e.to_string())?;

            if let Some(cached) = session_manager.get_cached_home_dir(sid).await {
                return Ok(json!({ "homeDirectory": cached }).to_string());
            }

            let provider = ensure_sftp_provider(session_manager, session_id)
                .await
                .map_err(|e| domain_to_string(&e))?;

            match provider.canonicalize(".").await {
                Ok(path) => {
                    session_manager.set_home_dir(sid, path.clone()).await;
                    Ok(json!({ "homeDirectory": path }).to_string())
                }
                Err(_) => Ok(json!({ "homeDirectory": "/" }).to_string()),
            }
        }

        "execute_command" => {
            let session_id = args.get("sessionId").and_then(|v| v.as_str()).ok_or("Missing sessionId")?;
            let command = args.get("command").and_then(|v| v.as_str()).ok_or("Missing command")?;
            let timeout_secs = args.get("timeoutSecs").and_then(|v| v.as_u64()).unwrap_or(30);

            validate_session(sessions, session_id)?;
            let sid = Uuid::parse_str(session_id).map_err(|e| e.to_string())?;

            let result = McpCommandService::execute(session_manager, sid, command, timeout_secs)
                .await
                .map_err(|e| domain_to_string(&e))?;

            Ok(format_exec_result(&result))
        }

        "create_directory" => {
            let session_id = args.get("sessionId").and_then(|v| v.as_str()).ok_or("Missing sessionId")?;
            let path = args.get("path").and_then(|v| v.as_str()).ok_or("Missing path")?;

            validate_session(sessions, session_id)?;
            let provider = ensure_sftp_provider(session_manager, session_id)
                .await
                .map_err(|e| domain_to_string(&e))?;

            provider.mkdir(path).await.map_err(|e| domain_to_string(&e))?;
            Ok(json!({ "success": true, "message": format!("Created directory: {}", path) }).to_string())
        }

        "create_file" => {
            let session_id = args.get("sessionId").and_then(|v| v.as_str()).ok_or("Missing sessionId")?;
            let path = args.get("path").and_then(|v| v.as_str()).ok_or("Missing path")?;
            let content = args.get("content").and_then(|v| v.as_str()).ok_or("Missing content")?;

            validate_session(sessions, session_id)?;

            let temp_dir = std::env::temp_dir();
            let temp_path = temp_dir.join(format!("mcp_write_{}", Uuid::new_v4()));

            tokio::fs::write(&temp_path, content.as_bytes())
                .await
                .map_err(|e| e.to_string())?;

            let provider = ensure_sftp_provider(session_manager, session_id)
                .await
                .map_err(|e| {
                    let _ = std::fs::remove_file(&temp_path);
                    domain_to_string(&e)
                })?;

            provider
                .upload(temp_path.to_str().unwrap(), path, Box::new(|_, _| {}))
                .await
                .map_err(|e| {
                    let _ = std::fs::remove_file(&temp_path);
                    domain_to_string(&e)
                })?;

            let _ = tokio::fs::remove_file(&temp_path).await;
            Ok(json!({ "success": true, "message": format!("Created file: {}", path) }).to_string())
        }

        "delete_file" => {
            let session_id = args.get("sessionId").and_then(|v| v.as_str()).ok_or("Missing sessionId")?;
            let path = args.get("path").and_then(|v| v.as_str()).ok_or("Missing path")?;

            validate_session(sessions, session_id)?;
            let provider = ensure_sftp_provider(session_manager, session_id)
                .await
                .map_err(|e| domain_to_string(&e))?;

            provider.remove_file(path).await.map_err(|e| domain_to_string(&e))?;
            Ok(json!({ "success": true, "message": format!("Deleted file: {}", path) }).to_string())
        }

        "delete_directory" => {
            let session_id = args.get("sessionId").and_then(|v| v.as_str()).ok_or("Missing sessionId")?;
            let path = args.get("path").and_then(|v| v.as_str()).ok_or("Missing path")?;

            validate_session(sessions, session_id)?;
            let provider = ensure_sftp_provider(session_manager, session_id)
                .await
                .map_err(|e| domain_to_string(&e))?;

            provider.remove_dir_recursive(path).await.map_err(|e| domain_to_string(&e))?;
            Ok(json!({ "success": true, "message": format!("Deleted directory: {}", path) }).to_string())
        }

        "rename_file" => {
            let session_id = args.get("sessionId").and_then(|v| v.as_str()).ok_or("Missing sessionId")?;
            let from = args.get("from").and_then(|v| v.as_str()).ok_or("Missing from")?;
            let to = args.get("to").and_then(|v| v.as_str()).ok_or("Missing to")?;

            validate_session(sessions, session_id)?;
            let provider = ensure_sftp_provider(session_manager, session_id)
                .await
                .map_err(|e| domain_to_string(&e))?;

            provider.rename(from, to).await.map_err(|e| domain_to_string(&e))?;
            Ok(json!({ "success": true, "message": format!("Renamed {} to {}", from, to) }).to_string())
        }

        "upload_file" => {
            let session_id = args.get("sessionId").and_then(|v| v.as_str()).ok_or("Missing sessionId")?;
            let local_path = args.get("localPath").and_then(|v| v.as_str()).ok_or("Missing localPath")?;
            let remote_path = args.get("remotePath").and_then(|v| v.as_str()).ok_or("Missing remotePath")?;

            validate_session(sessions, session_id)?;
            let provider = ensure_sftp_provider(session_manager, session_id)
                .await
                .map_err(|e| domain_to_string(&e))?;

            provider
                .upload(local_path, remote_path, Box::new(|_, _| {}))
                .await
                .map_err(|e| domain_to_string(&e))?;

            Ok(json!({ "success": true, "message": format!("Uploaded {} to {}", local_path, remote_path) }).to_string())
        }

        "download_file" => {
            let session_id = args.get("sessionId").and_then(|v| v.as_str()).ok_or("Missing sessionId")?;
            let remote_path = args.get("remotePath").and_then(|v| v.as_str()).ok_or("Missing remotePath")?;
            let local_path = args.get("localPath").and_then(|v| v.as_str()).ok_or("Missing localPath")?;

            validate_session(sessions, session_id)?;
            let provider = ensure_sftp_provider(session_manager, session_id)
                .await
                .map_err(|e| domain_to_string(&e))?;

            provider
                .download(remote_path, local_path, Box::new(|_, _| {}))
                .await
                .map_err(|e| domain_to_string(&e))?;

            Ok(json!({ "success": true, "message": format!("Downloaded {} to {}", remote_path, local_path) }).to_string())
        }

        "reconnect_session" => {
            let session_id = args.get("sessionId").and_then(|v| v.as_str()).ok_or("Missing sessionId")?;
            let sid = Uuid::parse_str(session_id).map_err(|e| e.to_string())?;

            let session_info = session_manager.get_session_info(sid).await
                .ok_or_else(|| format!("Session not found: {}", session_id))?;

            let profile_id = session_info.profile_id
                .ok_or("Cannot reconnect: session has no associated profile")?;

            let mut profile = ProfileService::get_profile(pool, &profile_id.to_string())
                .await
                .map_err(|e| e.to_string())?;

            if let Some(ref stored_username) = session_info.username {
                if stored_username != &profile.username {
                    profile.username = stored_username.clone();
                }
            }

            let cached_password = session_manager.get_cached_password(sid).await;

            ConnectionService::reconnect(
                _app,
                pool,
                session_manager,
                sid,
                &profile,
                cached_password.as_deref(),
            )
            .await
            .map_err(|e| domain_to_string(&e))?;

            ConnectionService::open_terminal(
                session_manager,
                sid,
                _app,
                80,
                24,
                profile.startup_command.as_deref(),
                build_reconnect_config(&profile, &pool).await,
                pool.clone(),
                profile.clone(),
            )
            .await
            .map_err(|e| domain_to_string(&e))?;

            Ok(json!({ "success": true, "message": format!("Session {} reconnected", session_id) }).to_string())
        }

        _ => Err(format!("Unknown tool: {}", tool_name)),
    }
}

fn validate_session(sessions: &[SessionInfo], session_id: &str) -> Result<(), String> {
    match find_session_info(sessions, session_id) {
        Some(s) if !s.exited => Ok(()),
        Some(_) => Err(format!("Session is disconnected: {}", session_id)),
        None => Err(format!("Session not found or not connected: {}", session_id)),
    }
}

fn format_exec_result(result: &ExecResult) -> String {
    json!({
        "stdout": result.stdout,
        "exitCode": result.exit_code
    }).to_string()
}
