# Atlas — Development Phases

## Overview

Atlas is a Tauri-based SSH client with terminal, SFTP, and profile management capabilities.
The project is structured into incremental phases, each building on the previous one.

---

## Phase 1 — Project Scaffolding & Architecture ✅ Done

**Goal:** Set up the Tauri + React + TypeScript project with a clean domain-driven architecture.

**What was built:**

- Tauri project with React frontend (Vite, TanStack Router)
- Rust backend with layered architecture:
    - `domain/` — domain models, traits, and error types
    - `application/` — service layer (profile, credential)
    - `infrastructure/` — database, SSH, SFTP, filesystem, credentials, PTY
    - `commands/` — Tauri command handlers
    - `state.rs` — application state management
- UI component library (shadcn/ui: button, card, tabs, dialog, input, etc.)
- Frontend stores (connection, settings, tab, transfer, workspace)
- IPC layer (`src/lib/ipc.ts`) connecting frontend to backend commands
- Resizable panel layout (sidebar, tab bar, pane layout, status bar)

**Key files:**

- `src-tauri/src/lib.rs` — Tauri app entry point and command registration
- `src-tauri/src/state.rs` — AppState with SqlitePool, SessionCredentialCache, CredentialService
- `src/app/routes/index.tsx` — Main workspace with resizable panels
- `src/components/layout/` — Sidebar, TabBar, PaneLayout, StatusBar
- `src/stores/` — Zustand stores for frontend state

---

## Phase 2 — Settings Persistence ✅ Done

**Goal:** Implement application settings with SQLite-backed persistence.

**What was built:**

- `infrastructure/database/settings_repo.rs` — Key-value settings repository (get, set, delete, get_all)
- `commands/settings.rs` — Tauri commands `get_settings` and `update_settings` with full settings persistence
- Settings cover: terminal (font, cursor, scrollback, bell, WebGL), SSH (timeout, keepalive, reconnect, defaults), SFTP (hidden files, download dir, concurrency, confirmations), appearance (theme, terminal theme)
- `src/stores/settingsStore.ts` — Frontend settings store
- `src/app/routes/settings.lazy.tsx` — Settings page with tabs (Terminal, SSH, SFTP, Appearance, Profiles, Security)

**Key files:**

- `src-tauri/src/infrastructure/database/settings_repo.rs`
- `src-tauri/src/commands/settings.rs`
- `src/stores/settingsStore.ts`
- `src/app/routes/settings.lazy.tsx`

---

## Phase 3 — SSH Key Management ✅ Done

**Goal:** Parse, import, list, and delete SSH keys with metadata extraction.

**What was built:**

- `infrastructure/ssh/key_parser.rs` — SSH key parsing via `russh::keys`:
    - `parse_key_file` — Extract metadata (algorithm, bit size, fingerprint, comment)
    - `parse_key_file_with_passphrase` — Parse encrypted keys
    - `is_encrypted_key` — Detect if a key requires a passphrase
    - Algorithm-to-`KeyType` mapping (Ed25519, RSA, ECDSA, DSA)
- `infrastructure/filesystem/path_utils.rs` — Path utilities:
    - `sanitize_key_filename` — Sanitize filenames for filesystem safety
    - `ensure_keys_dir` — Create managed keys directory if needed
    - `copy_key_to_managed` — Copy key files with conflict handling
    - `default_keys_dir` — Default `~/.atlas/keys/` path
- `infrastructure/filesystem/key_manager.rs` — Key management:
    - `import_key_from_path` — Import a key into the managed directory
    - `list_managed_keys` — List all managed keys with metadata
    - `delete_managed_key` — Delete a managed key file
    - `get_key_metadata` — Get metadata for a specific key
    - `resolve_keys_dir` — Resolve keys directory from settings or default
- `application/credential_service.rs` — CredentialService:
    - Key management delegation (import, list, delete, metadata)
    - Keys directory get/set with settings persistence
    - Session credential cache (passphrase caching, clear, forget)
    - Credential store delegation to OS keyring via `KeyringStore`
- `commands/keys.rs` — Tauri commands: `import_key`, `import_key_from_path`, `list_managed_keys`, `get_key_metadata`, `delete_managed_key`, `get_key_directory`, `set_key_directory`
- `commands/credentials.rs` — Tauri commands: `store_credential`, `delete_credential`, `has_credential`, `clear_session_credentials`, `forget_cached_passphrase`
- Frontend components:
    - `src/components/settings/KeyBrowser.tsx` — Key list with import/delete, directory display and change, type/encryption badges
    - `src/components/settings/KeyPicker.tsx` — Dialog for selecting a managed key with import option

**Key files:**

- `src-tauri/src/infrastructure/ssh/key_parser.rs`
- `src-tauri/src/infrastructure/filesystem/path_utils.rs`
- `src-tauri/src/infrastructure/filesystem/key_manager.rs`
- `src-tauri/src/application/credential_service.rs`
- `src-tauri/src/commands/keys.rs`
- `src-tauri/src/commands/credentials.rs`
- `src/components/settings/KeyBrowser.tsx`
- `src/components/settings/KeyPicker.tsx`

---

## Phase 4 — Profile Management & Export/Import ✅ Done

**Goal:** CRUD operations for server profiles with JSON-based export/import.

**What was built:**

- `application/profile_service.rs` — ProfileService:
    - `get_all_profiles`, `get_profile` — Read profiles from SQLite
    - `create_profile`, `update_profile`, `delete_profile` — Full CRUD
    - `duplicate_profile` — Clone a profile with new ID and "(copy)" suffix
    - `get_last_export_folder`, `set_last_export_folder` — Persist last export directory
    - `get_last_import_folder`, `set_last_import_folder` — Persist last import directory
    - `AuthType` stored as string in DB (manual conversion, since `AuthType` enum doesn't implement `sqlx::Type`)
- `infrastructure/filesystem/export_import.rs` — Export/import filesystem operations:
    - `export_profiles_to_folder` — Write profile JSON files preserving folder hierarchy
    - `import_profiles_from_folder` — Recursive directory scan, parse JSON files
    - `ExportResultData` and `ImportResultData` structs for structured results
- `commands/profiles.rs` — Tauri commands: `get_server_profiles`, `get_server_profile`, `create_server_profile`, `update_server_profile`, `delete_server_profile`, `duplicate_server_profile`, `export_profiles`, `export_all_profiles`, `import_profiles`
- `commands/folders.rs` — Folder management commands (stub, pending folder DB table)
- Frontend component:
    - `src/components/settings/ProfileManagement.tsx` — Profile list with checkboxes, export selected/all, import, duplicate, delete, result dialogs with error reporting

**Key files:**

- `src-tauri/src/application/profile_service.rs`
- `src-tauri/src/infrastructure/filesystem/export_import.rs`
- `src-tauri/src/commands/profiles.rs`
- `src/components/settings/ProfileManagement.tsx`

---

## Phase 5 — SSH Connection & Terminal ✅ Done

**Goal:** Establish SSH connections and provide interactive terminal sessions.

**What was built:**

- `infrastructure/ssh/client.rs` — SSH client using `russh`:
    - Connection establishment with password, private key, and SSH agent authentication
    - Private key auth with encrypted key support (passphrase prompt via `PassphraseResolver`)
    - SSH agent auth via `AgentClient` — connects to `SSH_AUTH_SOCK` on Unix, `\\.\pipe\openssh-ssh-agent` named pipe on Windows
    - Tries all agent identities with `authenticate_publickey_with`, using best-supported RSA hash
    - Host key verification with interactive prompts (`HostKeyResolver`)
    - Keepalive and inactivity timeout configuration
- `infrastructure/ssh/pty.rs` — SSH PTY session with async read/write/resize/close
- `infrastructure/ssh/handler.rs` — SSH client handler for `russh` with host key verification
- `infrastructure/ssh/host_keys.rs` — Host key resolver with interactive accept/reject/once
- `infrastructure/ssh/auth.rs` — Passphrase resolver with interactive prompt and credential cache
- `application/connection_service.rs` — ConnectionService:
    - `connect` — Establish SSH connection and create session
    - `open_terminal` — Open PTY shell, send startup command, start read loop with terminal data events
    - `disconnect` — Clean session teardown
    - `reconnect` — Re-establish connection for an existing session
    - Auto-reconnect with exponential backoff on unexpected disconnect (key-based auth only)
    - Emits `connection:reconnect-attempt` events with attempt count and delay
- `commands/connection.rs` — Tauri commands: `connect_ssh`, `connect_ssh_inline`, `disconnect_session`, `reconnect_session`, `list_active_sessions`, `get_session_buffer`
- `commands/terminal.rs` — Terminal commands: `write_terminal`, `resize_terminal`, `close_terminal`
- `commands/host_keys.rs` — Host key verification commands: `accept_host_key`, `accept_host_key_once`, `reject_host_key`
- `commands/passphrase.rs` — Passphrase prompt commands: `provide_passphrase`, `cancel_passphrase`
- `events.rs` — Event system: terminal data/exit, connection state/error, host key required/changed, passphrase required, reconnect attempt
- Frontend:
    - `src/components/terminal/TerminalView.tsx` — xterm.js terminal with WebGL, Fit, Search addons
    - `src/components/terminal/TerminalSearchBar.tsx` — Search bar overlay with case-sensitive, regex, next/previous navigation
    - `src/components/terminal/SessionExitOverlay.tsx` — Exit overlay with reconnect/close actions
    - `src/components/terminal/HostKeyDialog.tsx` — Host key verification dialogs
    - `src/components/terminal/PassphraseDialog.tsx` — Passphrase prompt dialog
    - `src/hooks/useTerminalEvents.ts` — Tauri event listener for terminal and connection events
    - `src/hooks/useSessionRestore.ts` — Session restoration on app startup
    - `src/stores/connectionStore.ts` — Connection session state with connect/disconnect/reconnect
    - `src/stores/terminalStore.ts` — Terminal buffers, host key/passphrase requests
    - Settings wiring: terminal font, cursor, scrollback, WebGL, copy-on-select from `settingsStore`
    - Per-profile terminal preferences: `terminalPrefs` from `ServerProfile` override global settings
    - Startup commands: `startup_command` from profile sent to PTY after shell opens
    - Terminal search: `Ctrl+Shift+F` opens search bar, wired to `SearchAddon`
    - Auto-reconnect: exponential backoff with configurable max attempts and delays from `ConnectionPrefs`

**Key files:**

- `src-tauri/src/infrastructure/ssh/client.rs`
- `src-tauri/src/infrastructure/ssh/pty.rs`
- `src-tauri/src/application/connection_service.rs`
- `src-tauri/src/commands/connection.rs`
- `src-tauri/src/commands/terminal.rs`
- `src-tauri/src/events.rs`
- `src/components/terminal/TerminalView.tsx`
- `src/components/terminal/TerminalSearchBar.tsx`
- `src/hooks/useTerminalEvents.ts`
- `src/stores/connectionStore.ts`
- `src/stores/terminalStore.ts`

---

## Phase 6 — SFTP File Browser ✅ Done

**Goal:** Browse remote filesystems and transfer files via SFTP.

**What was built:**

- `domain/files/` — File provider trait and models
    - `FileProvider` trait — abstraction for SFTP (extensible to FTP/FTPS/Telnet later)
    - `FileEntry` model — name, path, is_dir, size, modified, permissions, is_hidden, is_symlink
- `domain/transfers/` — Transfer domain
    - `Transfer` model — id, direction, paths, bytes, speed, ETA, status, timestamps
    - `TransferManager` — semaphore-based concurrency control, progress ticker (speed/ETA every 500ms), cancel/retry/clear, event emission
- `infrastructure/sftp/file_provider.rs` — `SftpFileProvider` implementing `FileProvider`:
    - `list_dir` — directory listing with metadata, sorted (dirs first, then alphabetical)
    - `stat` — file metadata via SFTP
    - `mkdir` — create remote directory
    - `remove_file` / `remove_dir` / `remove_dir_recursive` — delete with recursive support (symlinks handled)
    - `rename` — rename/move remote entries
    - `canonicalize` — resolve real path (used for home directory)
    - `upload` — local-to-remote with 256KB chunks and progress callback
    - `download` — remote-to-local with 256KB chunks, auto-creates parent dirs, progress callback
- `state.rs` — `SessionManager` SFTP session management:
    - `open_sftp_for_session` — opens SFTP channel over existing SSH connection
    - `get_sftp_session` / `remove_sftp_session` — session lifecycle
    - `get_cached_home_dir` / `set_home_dir` — cached home directory resolution
- `commands/sftp.rs` — Tauri commands: `get_sftp_home_directory`, `list_sftp_directory`, `stat_remote_file`, `create_remote_directory`, `delete_remote_file`, `delete_remote_directory`, `delete_remote_paths` (batch with mixed files/dirs), `rename_remote_file`, `upload_file`, `download_file`
- `commands/transfers.rs` — Transfer commands: `cancel_transfer`, `retry_transfer`, `clear_completed_transfers`, `list_transfers`
- `commands/files.rs` — Local file helpers: `pick_local_file`, `pick_local_folder`, `get_home_directory`, `walk_local_directory` (recursive walk for folder uploads)
- `events.rs` — Transfer events: `transfer:progress`, `transfer:complete`, `transfer:error`
- Frontend:
    - `src/components/sftp/SftpBrowser.tsx` — Full remote file browser:
        - Directory listing with sortable columns (name, size, modified, permissions)
        - Breadcrumb navigation and path input with debounce
        - Recent paths dropdown with localStorage persistence
        - File operations: mkdir, rename, delete (single + batch with confirmation dialog)
        - Upload via file picker and native drag-drop (recursive folder walking + overwrite confirmation)
        - Download (single + batch) to user-selected local folder
        - Column resizing with per-profile persistence via `sftpPrefs.columnWidths`
        - Rubber band selection, keyboard shortcuts (Ctrl+A select all, Delete batch delete, Escape clear)
        - Context menus (right-click) for files and empty space
        - Hidden file filtering from SFTP settings
        - Skeleton loading states and empty directory placeholder
    - `src/components/sftp/SftpPanel.tsx` — Session-aware wrapper, finds active SSH session from tab pane layout
    - `src/components/sftp/TransferPanel.tsx` — Collapsible transfer queue with progress bars, speed/ETA, cancel/retry/clear-completed
    - `src/components/sftp/ResizeHandle.tsx` — Column resize drag handle
    - `src/hooks/useTransferEvents.ts` — Event listener for transfer:progress/complete/error, mounted in root layout
    - `src/hooks/useDragDropUpload.ts` — Native drag-drop via Tauri webview `onDragDropEvent`
    - `src/hooks/useColumnResize.ts` — Column width state management with debounced save
    - `src/hooks/useRubberBandSelect.ts` — Mouse drag selection
    - `src/stores/sftpStore.ts` — Path history persistence (localStorage), in-memory directory cache
    - `src/stores/transferStore.ts` — Transfer state with cancel/retry/clear, progress updates

**Key files:**

- `src-tauri/src/infrastructure/sftp/file_provider.rs`
- `src-tauri/src/domain/transfers/manager.rs`
- `src-tauri/src/commands/sftp.rs`
- `src-tauri/src/commands/transfers.rs`
- `src-tauri/src/commands/files.rs`
- `src/components/sftp/SftpBrowser.tsx`
- `src/components/sftp/TransferPanel.tsx`
- `src/hooks/useTransferEvents.ts`
- `src/stores/sftpStore.ts`
- `src/stores/transferStore.ts`

---

## Phase 7 — Polishing & Release ⬜ Not Started

**Goal:** Final polish, testing, and packaging.

**Planned:**

- Comprehensive error handling and user-facing error messages
- Keyboard shortcuts and command palette
- Profile/folder drag-and-drop reordering
- System tray integration
- Auto-update mechanism
- CI/CD pipeline
- App icon and branding
- Cross-platform testing (Windows, macOS, Linux)
- Performance optimizations
- User documentation

---

## Status Summary

| Phase | Description                        | Status         |
| ----- | ---------------------------------- | -------------- |
| 1     | Project Scaffolding & Architecture | ✅ Done        |
| 2     | Settings Persistence               | ✅ Done        |
| 3     | SSH Key Management                 | ✅ Done        |
| 4     | Profile Management & Export/Import | ✅ Done        |
| 5     | SSH Connection & Terminal          | ✅ Done        |
| 6     | SFTP File Browser                  | ✅ Done        |
| 7     | Polishing & Release                | ⬜ Not Started |
