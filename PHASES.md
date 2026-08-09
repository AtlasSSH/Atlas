# Klyra — Development Phases

## Overview

Klyra is a Tauri-based SSH client with terminal, SFTP, and profile management capabilities.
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
    - `default_keys_dir` — Default `~/.klyra/keys/` path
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

## Phase 5 — SSH Connection & Terminal ⬜ Not Started

**Goal:** Establish SSH connections and provide interactive terminal sessions.

**Planned:**

- `infrastructure/ssh/` — SSH client implementation using `russh`
    - Connection establishment with password, private key, and SSH agent auth
    - Host key verification with interactive prompts
    - Keepalive and auto-reconnect logic
    - Connection state machine
- `domain/connection/provider.rs` — ConnectionProvider trait implementation
- `domain/terminal/` — Terminal session management
- `infrastructure/pty/` — PTY allocation for local terminals
- `commands/connection.rs` — Real SSH connection commands (`connect_ssh`, `connect_ssh_inline`, `disconnect_session`, `reconnect_session`)
- `commands/terminal.rs` — Terminal commands (`write_terminal`, `resize_terminal`, `close_terminal`, `search_terminal`)
- `commands/host_keys.rs` — Host key verification commands
- Frontend terminal component with xterm.js integration
- Connection state store updates

---

## Phase 6 — SFTP File Browser ⬜ Not Started

**Goal:** Browse remote filesystems and transfer files via SFTP.

**Planned:**

- `infrastructure/sftp/` — SFTP client implementation
    - Directory listing with metadata
    - File upload/download with progress tracking
    - File/directory creation, deletion, rename
    - Symlink handling
- `domain/files/` — File provider trait and models
- `commands/sftp.rs` — Real SFTP commands (`list_sftp_directory`, `stat_remote_file`, `create_remote_directory`, `delete_remote_file`, `delete_remote_directory`, `rename_remote_file`, `upload_file`, `download_file`)
- `commands/transfers.rs` — Transfer management commands (`cancel_transfer`, `retry_transfer`, `clear_completed_transfers`)
- Frontend SFTP browser component with dual-pane (local/remote) view
- Transfer progress UI with queue management

---

## Phase 7 — WSL & Local Terminal Support ⬜ Not Started

**Goal:** Support local PTY terminals and WSL distributions on Windows.

**Planned:**

- `infrastructure/pty/` — PTY implementation for Windows (ConPTY)
- `commands/wsl.rs` — Real WSL distribution listing and terminal creation
- `commands/terminal.rs` — `create_local_terminal` and `create_wsl_terminal` implementations
- Frontend terminal type selection UI
- WSL distribution picker

---

## Phase 8 — Polishing & Release ⬜ Not Started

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
| 5     | SSH Connection & Terminal          | ⬜ Not Started |
| 6     | SFTP File Browser                  | ⬜ Not Started |
| 7     | WSL & Local Terminal Support       | ⬜ Not Started |
| 8     | Polishing & Release                | ⬜ Not Started |
