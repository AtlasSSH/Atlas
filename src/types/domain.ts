export type AuthType = 'password' | 'private_key' | 'ssh_agent';

export interface ServerProfile {
    id: string;
    name: string;
    hostname: string;
    port: number;
    username: string;
    authType: AuthType;
    credentialId: string | null;
    privateKeyPath: string | null;
    folderId: string | null;
    sortOrder: number;
    startupCommand: string | null;
    terminalPrefs: TerminalPrefs;
    sftpPrefs: SftpPrefs;
    connectionPrefs: ConnectionPrefs;
    createdAt: string;
    updatedAt: string;
    iconColor: string | null;
}

export interface TerminalPrefs {
    fontFamily: string | null;
    fontSize: number | null;
    shell: string | null;
    terminalType: string | null;
}

export interface ColumnWidths {
    name: number | null;
    size: number | null;
    modified: number | null;
    permissions: number | null;
}

export interface PinnedPath {
    path: string;
    label: string;
}

export interface SftpPrefs {
    showHidden: boolean | null;
    columnWidths: ColumnWidths | null;
    pinnedPaths?: PinnedPath[] | null;
}

export interface ConnectionPrefs {
    keepaliveEnabled: boolean | null;
    keepaliveIntervalSecs: number | null;
    keepaliveTimeoutSecs: number | null;
    autoReconnect: boolean | null;
    maxReconnectAttempts: number | null;
    reconnectBackoffInitialMs: number | null;
    reconnectBackoffMaxMs: number | null;
    connectionTimeoutSecs: number | null;
}

export interface Folder {
    id: string;
    name: string;
    parentId: string | null;
    sortOrder: number;
    createdAt: string;
    updatedAt: string;
    iconColor: string | null;
}

export type ConnectionState =
    | 'disconnected'
    | 'connecting'
    | 'authenticating'
    | 'host_key_verification'
    | 'connected'
    | 'reconnecting'
    | 'disconnecting'
    | 'failed';

export type TerminalType = 'ssh' | 'local_pty' | 'wsl';

export interface SessionMeta {
    sessionId: string;
    profileId: string | null;
    profileName: string | null;
    username: string | null;
    state: ConnectionState;
    terminalType: TerminalType;
    error: string | null;
    terminalPrefs?: TerminalPrefs | null;
    mcpExcluded: boolean;
}

export interface FileEntry {
    name: string;
    path: string;
    isDir: boolean;
    size: number | null;
    modified: string | null;
    permissions: string | null;
    isHidden: boolean;
    isSymlink: boolean;
}

export interface LocalFileEntry {
    path: string;
    relativePath: string;
    isDir: boolean;
    size: number | null;
}

export type TransferDirection = 'upload' | 'download' | 'compress';
export type TransferStatus =
    'queued' | 'running' | 'paused' | 'completed' | 'failed' | 'cancelled';

export interface TransferMeta {
    id: string;
    sessionId: string;
    direction: TransferDirection;
    localPath: string;
    remotePath: string;
    totalBytes: number | null;
    transferredBytes: number;
    speedBps: number | null;
    etaSecs: number | null;
    status: TransferStatus;
    error: string | null;
    label: string | null;
}

export interface KeyMetadata {
    filename: string;
    managedPath: string;
    originalPath: string | null;
    keyType: KeyType;
    bitSize: number | null;
    fingerprint: string;
    hasPassphrase: boolean;
    publicKeyComment: string | null;
    importedAt: string | null;
}

export type KeyType = 'ed25519' | 'rsa' | 'ecdsa' | 'dsa' | 'unknown';

export interface ExportResult {
    filePath: string;
    exportedCount: number;
    skippedCount: number;
    errors: string[];
}

export interface ImportResult {
    importedCount: number;
    skippedCount: number;
    importedFoldersCount: number;
    errors: string[];
    importedProfiles: ServerProfile[];
}

export interface WslDistribution {
    name: string;
    isDefault: boolean;
    state: number;
    version: number;
}

export interface ActiveSessionInfo {
    sessionId: string;
    profileId: string | null;
    profileName: string | null;
    terminalType: TerminalType;
    hostname: string | null;
    username: string | null;
    exited: boolean;
}
