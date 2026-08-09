export type TerminalType = 'ssh' | 'local_pty' | 'wsl';

export interface TerminalSessionInfo {
    sessionId: string;
    terminalType: TerminalType;
    cols: number;
    rows: number;
}

export interface TerminalSearchResult {
    found: boolean;
    row: number | null;
    col: number | null;
}
