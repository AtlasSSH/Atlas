import { create } from 'zustand';
import type {
    ConnectionState,
    SessionMeta,
    TerminalType,
} from '@/types/domain';

interface ConnectionStore {
    sessions: Record<string, SessionMeta>;
    connect: (profileId: string) => Promise<string>;
    disconnect: (sessionId: string) => Promise<void>;
    reconnect: (sessionId: string) => Promise<void>;
    createLocalTerminal: (shell: string | null) => Promise<string>;
    createWslTerminal: (distribution: string | null) => Promise<string>;
    updateSessionState: (sessionId: string, state: ConnectionState) => void;
    setSessionError: (sessionId: string, error: string) => void;
    removeSession: (sessionId: string) => void;
    addSession: (
        sessionId: string,
        terminalType: TerminalType,
        profileId: string | null,
    ) => void;
}

export const useConnectionStore = create<ConnectionStore>((set) => ({
    sessions: {},

    addSession: (sessionId, terminalType, profileId) =>
        set((state) => ({
            sessions: {
                ...state.sessions,
                [sessionId]: {
                    sessionId,
                    profileId,
                    state: 'connecting',
                    terminalType,
                    error: null,
                },
            },
        })),

    connect: async (profileId) => {
        const { connectSsh } = await import('@/lib/ipc');
        const sessionId = await connectSsh(profileId);
        set((state) => ({
            sessions: {
                ...state.sessions,
                [sessionId]: {
                    sessionId,
                    profileId,
                    state: 'connecting',
                    terminalType: 'ssh',
                    error: null,
                },
            },
        }));
        return sessionId;
    },

    disconnect: async (sessionId) => {
        const { disconnectSession } = await import('@/lib/ipc');
        await disconnectSession(sessionId);
        set((state) => {
            const sessions = { ...state.sessions };
            if (sessions[sessionId]) {
                sessions[sessionId] = {
                    ...sessions[sessionId],
                    state: 'disconnected',
                };
            }
            return { sessions };
        });
    },

    reconnect: async (sessionId) => {
        const { reconnectSession } = await import('@/lib/ipc');
        set((state) => {
            const sessions = { ...state.sessions };
            if (sessions[sessionId]) {
                sessions[sessionId] = {
                    ...sessions[sessionId],
                    state: 'reconnecting',
                };
            }
            return { sessions };
        });
        await reconnectSession(sessionId);
    },

    createLocalTerminal: async (shell) => {
        const { createLocalTerminal: createTerminal } =
            await import('@/lib/ipc');
        const sessionId = await createTerminal(shell);
        set((state) => ({
            sessions: {
                ...state.sessions,
                [sessionId]: {
                    sessionId,
                    profileId: null,
                    state: 'connected',
                    terminalType: 'local_pty',
                    error: null,
                },
            },
        }));
        return sessionId;
    },

    createWslTerminal: async (distribution) => {
        const { createWslTerminal: createWsl } = await import('@/lib/ipc');
        const sessionId = await createWsl(distribution);
        set((state) => ({
            sessions: {
                ...state.sessions,
                [sessionId]: {
                    sessionId,
                    profileId: null,
                    state: 'connected',
                    terminalType: 'wsl',
                    error: null,
                },
            },
        }));
        return sessionId;
    },

    updateSessionState: (sessionId, newState) =>
        set((state) => {
            const sessions = { ...state.sessions };
            if (sessions[sessionId]) {
                sessions[sessionId] = {
                    ...sessions[sessionId],
                    state: newState,
                };
            }
            return { sessions };
        }),

    setSessionError: (sessionId, error) =>
        set((state) => {
            const sessions = { ...state.sessions };
            if (sessions[sessionId]) {
                sessions[sessionId] = {
                    ...sessions[sessionId],
                    state: 'failed',
                    error,
                };
            }
            return { sessions };
        }),

    removeSession: (sessionId) =>
        set((state) => {
            const sessions = { ...state.sessions };
            delete sessions[sessionId];
            return { sessions };
        }),
}));
