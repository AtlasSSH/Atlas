import { create } from 'zustand';

const STORAGE_KEY = 'klyra-sftp-paths';
const MAX_HISTORY = 10;

interface PersistedState {
    version: number;
    history: Record<string, string[]>;
}

function loadPersisted(): Record<string, string[]> {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return {};
        const parsed = JSON.parse(raw) as PersistedState;
        if (parsed.version !== 1 || !parsed.history) return {};
        return parsed.history;
    } catch {
        return {};
    }
}

function persistHistory(history: Record<string, string[]>) {
    try {
        const data: PersistedState = { version: 1, history };
        localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch {
        // ignore
    }
}

interface SftpStore {
    pathHistory: Record<string, string[]>;
    addPath: (sessionId: string, path: string) => void;
    clearSession: (sessionId: string) => void;
    getPaths: (sessionId: string) => string[];
}

export const useSftpStore = create<SftpStore>((set, get) => ({
    pathHistory: loadPersisted(),

    addPath: (sessionId, path) => {
        set((state) => {
            const existing = state.pathHistory[sessionId] ?? [];
            const filtered = existing.filter((p) => p !== path);
            const updated = [path, ...filtered].slice(0, MAX_HISTORY);
            const history = { ...state.pathHistory, [sessionId]: updated };
            persistHistory(history);
            return { pathHistory: history };
        });
    },

    clearSession: (sessionId) => {
        set((state) => {
            if (!(sessionId in state.pathHistory)) return {};
            const history = { ...state.pathHistory };
            delete history[sessionId];
            persistHistory(history);
            return { pathHistory: history };
        });
    },

    getPaths: (sessionId) => get().pathHistory[sessionId] ?? [],
}));
