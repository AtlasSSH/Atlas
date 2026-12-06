import type {
    ServerProfile,
    Folder,
    FileEntry,
    KeyMetadata,
    ExportResult,
    ImportResult,
    WslDistribution,
    TransferMeta,
} from './domain';

export interface CreateServerProfileInput {
    name: string;
    hostname: string;
    port: number;
    username: string;
    authType: string;
    privateKeyPath: string | null;
    credentialId: string | null;
    folderId: string | null;
    startupCommand: string | null;
    iconColor?: string | null;
    terminalPrefs?: string;
    sftpPrefs?: string;
    connectionPrefs?: string;
}

export interface UpdateServerProfileInput {
    name?: string;
    hostname?: string;
    port?: number;
    username?: string;
    authType?: string;
    privateKeyPath?: string | null;
    credentialId?: string | null;
    folderId?: string | null;
    startupCommand?: string | null;
    terminalPrefs?: string;
    sftpPrefs?: string;
    connectionPrefs?: string;
}

export interface CreateFolderInput {
    name: string;
    parentId: string | null;
    iconColor: string | null;
}

export interface EditResult {
    editId: string;
    downloadTransferId: string;
}

export interface EditSessionInfo {
    editId: string;
    sessionId: string;
    remotePath: string;
    tempPath: string;
    editorRunning: boolean;
}

export interface AppSettings {
    terminal: TerminalSettings;
    ssh: SshSettings;
    sftp: SftpSettings;
    appearance: AppearanceSettings;
    shortcuts: ShortcutsSettings;
    mcp: McpSettings;
}

export interface TerminalSettings {
    fontFamily: string;
    fontSize: number;
    cursorStyle: string;
    cursorBlink: boolean;
    scrollback: number;
    copyOnSelect: boolean;
    bellStyle: string;
    webglRendering: boolean;
}

export interface SshSettings {
    connectionTimeoutSecs: number;
    keepaliveEnabled: boolean;
    keepaliveIntervalSecs: number;
    keepaliveTimeoutSecs: number;
    autoReconnect: boolean;
    maxReconnectAttempts: number;
    reconnectBackoffInitialMs: number;
    reconnectBackoffMaxMs: number;
    defaultAuthMethod: string;
    defaultUsername: string;
    keysDirectory: string;
    rememberPassphrase: boolean;
}

export interface SftpSettings {
    showHiddenFiles: boolean;
    defaultDownloadDir: string;
    transferConcurrency: number;
    confirmBeforeDelete: boolean;
    confirmBeforeOverwrite: boolean;
    externalEditorPath: string;
}

export interface AppearanceSettings {
    theme: 'light' | 'dark' | 'system';
    terminalTheme: string;
}

export interface ShortcutsSettings {
    reconnectKey: string;
    closeTabKey: string;
    searchKey: string;
}

export interface McpSettings {
    enabled: boolean;
    port: number;
    yoloMode: boolean;
    commandAllowlist: string[];
}

export interface McpStatus {
    enabled: boolean;
    running: boolean;
    port: number;
    url: string;
}

export interface McpConsentRequest {
    requestId: string;
    toolName: string;
    sessionId: string;
    sessionName: string;
    params: Record<string, unknown>;
}

export interface McpActivityEvent {
    toolName: string;
    sessionId: string;
    sessionName: string;
    success: boolean;
    message: string;
}

export interface DbInfo {
    path: string;
    sizeBytes: number;
}

export interface ErrorLogInfo {
    path: string;
    sizeBytes: number;
}

export interface SyncConfig {
    enabled: boolean;
    endpoint: string | null;
    region: string;
    bucket: string;
    objectKey: string | null;
    autoPush: boolean | null;
    pullIntervalSecs: number | null;
    hasCredentials: boolean;
}

export interface SyncFileConfig {
    enabled: boolean;
    endpoint: string | null;
    region: string;
    bucket: string;
    objectKey: string | null;
    autoPush: boolean | null;
    pullIntervalSecs: number | null;
}

export interface ArchiveResult {
    success: boolean;
    stdout: string;
    stderr: string;
    exitCode: number;
}

export type {
    ServerProfile,
    Folder,
    FileEntry,
    KeyMetadata,
    ExportResult,
    ImportResult,
    WslDistribution,
    TransferMeta,
};
