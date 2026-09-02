export interface TerminalExitEvent {
    sessionId: string;
    exitCode: number;
    exitReason: string;
}

export interface ConnectionStateEvent {
    sessionId: string;
    state: import('./domain').ConnectionState;
}

export interface ConnectionErrorEvent {
    sessionId: string;
    error: string;
    errorType: string;
}

export interface HostKeyRequiredEvent {
    requestId: string;
    hostname: string;
    port: number;
    fingerprint: string;
    algorithm: string;
}

export interface HostKeyChangedEvent {
    requestId: string;
    hostname: string;
    port: number;
    oldFingerprint: string;
    newFingerprint: string;
    algorithm: string;
}

export interface PassphraseRequiredEvent {
    requestId: string;
    keyPath: string;
    fingerprint: string | null;
    error: string | null;
}

export interface TransferProgressEvent {
    transferId: string;
    sessionId: string;
    transferredBytes: number;
    totalBytes: number | null;
    speedBps: number | null;
    etaSecs: number | null;
}

export interface TransferCompleteEvent {
    transferId: string;
    sessionId: string;
}

export interface TransferErrorEvent {
    transferId: string;
    sessionId: string;
    error: string;
}

export interface SftpDirectoryChangedEvent {
    sessionId: string;
    path: string;
}

export interface ReconnectAttemptEvent {
    sessionId: string;
    attempt: number;
    maxAttempts: number;
    delayMs: number;
}

export interface EditUploadedEvent {
    editId: string;
    sessionId: string;
    remotePath: string;
}

export interface EditErrorEvent {
    editId: string;
    sessionId: string;
    remotePath: string;
    error: string;
}

export interface EditStoppedEvent {
    editId: string;
    sessionId: string;
    remotePath: string;
}

export interface EditTransferStartedEvent {
    editId: string;
    sessionId: string;
    transferId: string;
    direction: string;
    remotePath: string;
    label: string;
}

export interface EditSessionStartedEvent {
    editId: string;
    sessionId: string;
    remotePath: string;
    tempPath: string;
}

export interface SyncPullCompleteEvent {
    hasChanges: boolean;
}

export interface SyncPushCompleteEvent {}

export interface SyncErrorEvent {
    error: string;
}

export interface SyncStartedEvent {
    direction: string;
}

export interface SftpDragMovedEvent {
    sessionId: string;
    x: number;
    y: number;
}

export interface SftpDragEndedItem {
    remotePath: string;
    name: string;
    isDir: boolean;
}

export interface SftpDragEndedEvent {
    sessionId: string;
    operation: 'copy' | 'none';
    x: number;
    y: number;
    items: SftpDragEndedItem[];
}

export const EVENT_NAMES = {
    TERMINAL_EXIT: 'terminal:exit',
    CONNECTION_STATE: 'connection:state',
    CONNECTION_ERROR: 'connection:error',
    HOST_KEY_REQUIRED: 'host-key:required',
    HOST_KEY_CHANGED: 'host-key:changed',
    PASSPHRASE_REQUIRED: 'passphrase:required',
    TRANSFER_PROGRESS: 'transfer:progress',
    TRANSFER_COMPLETE: 'transfer:complete',
    TRANSFER_ERROR: 'transfer:error',
    SFTP_DIRECTORY_CHANGED: 'sftp:directory-changed',
    RECONNECT_ATTEMPT: 'connection:reconnect-attempt',
    EDIT_UPLOADED: 'edit:uploaded',
    EDIT_ERROR: 'edit:error',
    EDIT_STOPPED: 'edit:stopped',
    EDIT_TRANSFER_STARTED: 'edit:transfer_started',
    EDIT_SESSION_STARTED: 'edit:session_started',
    SYNC_PULL_COMPLETE: 'sync:pull-complete',
    SYNC_PUSH_COMPLETE: 'sync:push-complete',
    SYNC_ERROR: 'sync:error',
    SYNC_STARTED: 'sync:started',
    SFTP_DRAG_MOVED: 'sftp-drag:moved',
    SFTP_DRAG_ENDED: 'sftp-drag:ended',
} as const;

export type EventName = (typeof EVENT_NAMES)[keyof typeof EVENT_NAMES];
