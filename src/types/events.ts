export interface TerminalDataEvent {
    sessionId: string;
    data: string;
}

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

export const EVENT_NAMES = {
    TERMINAL_DATA: 'terminal:data',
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
} as const;

export type EventName = (typeof EVENT_NAMES)[keyof typeof EVENT_NAMES];
