# Server Atlas

Cross-platform desktop SSH client, SFTP file browser, and built-in MCP server for AI-assisted server management. Built with Rust and Tauri v2 — a lightweight native desktop application with no Electron overhead.

- **Website & Downloads:** [atlas.snakestudios.net](https://atlas.snakestudios.net)
- **Releases:** [GitHub Releases](https://github.com/AtlasSSH/Atlas/releases)
- **License:** [Server Atlas Personal Use License](./LICENSE) (free for private, personal use by individuals; commercial or organizational use requires a separate license)

---

## Features

### Hardware-Accelerated Terminal

- Powered by `xterm.js` with WebGL rendering, in-terminal search, and customizable terminal themes and keyboard shortcuts
- Multi-tab sessions with drag-to-reorder tabs, split panes, pinned session restore, local shells, and WSL integration on Windows

### Built-in MCP Server (AI Agent Integration)

- Local SSE Model Context Protocol (MCP) server (`http://localhost:23751/sse` by default) that lets AI clients such as Claude and Cursor inspect and operate on your active SSH sessions
- Available MCP tools:
    - **Read-only:** `list_sessions`, `list_directory`, `stat_file`, `read_file`, `get_home_directory`
    - **Approval-gated:** `execute_command`, `create_directory`, `create_file`, `delete_file`, `delete_directory`, `rename_file`, `upload_file`, `download_file`, `reconnect_session`
- Commands run transparently inside the visible terminal in real time
- Destructive operations trigger an explicit consent prompt with OS attention notifications, with optional **YOLO Mode** and a configurable regex allowlist for deletion commands

### SFTP File Browser & Transfer Queue

- Integrated SFTP explorer with drag-and-drop uploads and native OS drag-out downloads on Windows and macOS
- Remote file editing sessions, archive operations, and recursive transfers
- Concurrent transfer queue displaying progress, transfer speed, and ETA

### SSH & Credential Security

- Pure-Rust SSH and SFTP stack (`russh` / `russh-sftp`) supporting Ed25519, RSA, ECDSA, encrypted key passphrases, SSH agent forwarding/authentication, host-key verification, **Connect As** overrides, and automatic reconnection with keepalive liveness checks
- Credentials and SSH keys stored via OS-native keychains (Windows Credential Manager, macOS Keychain, Linux Secret Service)

### Profiles, Environments & Encrypted Sync

- Organize server profiles into separate environments and nested folders with drag-and-drop ordering
- Import and export connection profiles, including MobaXterm session imports
- Optional end-to-end encrypted sync using **AES-256-GCM** and **Argon2id** key derivation to any S3-compatible object store (AWS S3, Cloudflare R2, Backblaze B2, MinIO, or custom)

### Signed Auto-Updates

- Built-in Tauri updater backed by cryptographically signed release artifacts

---

## MCP Quick Start

1. Open **Settings → MCP** in Atlas and toggle **Enable MCP Server** on (default port: `23751`).
2. Point your MCP-compatible AI client to the SSE endpoint:
    ```text
    http://localhost:23751/sse
    ```
3. Connect to one or more SSH servers in Atlas. Read-only tools can inspect sessions and files immediately, while command execution and file modification tools require your approval in the consent dialog unless configured otherwise.

---

## Tech Stack

- **Desktop & Backend:** Tauri v2, Rust, `russh`, `russh-sftp`, `portable-pty`, `axum` (MCP SSE server), `sqlx` (SQLite), `aes-gcm`, `argon2`
- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, shadcn/ui + Radix UI, TanStack Router & Query, Zustand, xterm.js
- **Update Server & Landing Page (`update-server/`):** Astro, Cloudflare Workers, Cloudflare R2

---

## Project Structure

```text
.
├── src/                  # React + TypeScript frontend (routes, components, hooks, stores)
├── src-tauri/            # Rust backend, Tauri commands, SSH/SFTP, PTY, MCP server, sync
├── update-server/        # Astro + Cloudflare Worker update manifest & release proxy
└── .github/workflows/    # Cross-platform signed release CI/CD
```

---

## Building from Source

### Prerequisites

- [Bun](https://bun.sh/)
- [Rust](https://rustup.rs/)
- [Tauri v2 system prerequisites](https://v2.tauri.app/start/prerequisites/) for your operating system

### Commands

```bash
# Install frontend dependencies
bun install

# Start the desktop app in development mode
bun run tauri dev

# Type-check and build the frontend bundle
bun run build

# Build the production desktop application and installer
bun run tauri build

# Run frontend unit tests
bunx vitest run

# Check formatting
bun run format:check
```

---

## License

Server Atlas is licensed under the **[Server Atlas Personal Use License](./LICENSE)**.

- **Personal Use (Free):** A single individual may download, install, compile, modify, and use the Software solely for private, personal, non-commercial use on devices they own or personally control.
- **Organizations & Commercial Use (License Required):** Businesses, teams, non-profits, educational/government institutions, and any commercial, employer, freelance, or client use are strictly prohibited without a separate Business or Enterprise license.

For Business or Enterprise licensing inquiries, contact `business@snakestudios.net` or `enterprise@snakestudios.net`, or visit [atlas.snakestudios.net](https://atlas.snakestudios.net).
