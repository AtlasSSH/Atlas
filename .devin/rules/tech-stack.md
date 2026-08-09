---
trigger: always_on
---

## Tech Stack

Build the application with the following stack:

### Desktop

- Tauri 2
- Rust
- Tokio for async I/O

### Frontend

- React
- TypeScript
- Vite
- Zustand for state management
- Tailwind CSS
- Lucide Icons

### Terminal

- xterm.js
- xterm-addon-fit
- xterm-addon-webgl
- xterm-addon-search
- portable-pty for local shells / WSL

### Remote Connectivity

- russh for SSH
- russh-compatible SFTP implementation
- SSH private key authentication
- Password authentication
- SSH Agent support
- Host key verification

### Storage

- SQLite
- SQLx
- OS-native credential store for persistent secrets
- In-memory credential cache for SSH key passphrases during the application lifetime

### Serialization & Errors

- serde / serde_json
- thiserror
- anyhow

### Logging

- tracing

### Testing

- cargo test
- Vitest
- Playwright

### Architecture

- Rust owns SSH, SFTP, PTY, networking, credentials, file transfers and native OS operations.
- React owns UI and presentation state.
- Tauri IPC bridges React and Rust.
- Use strongly typed commands/events.
- Keep SSH, terminal and file functionality behind provider abstractions so FTP/FTPS/Telnet/Docker/Kubernetes can be added later.
