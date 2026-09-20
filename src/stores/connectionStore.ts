import { create } from 'zustand';
import type {
    ConnectionState,
    SessionMeta,
    TerminalType,
} from '@/types/domain';
import { useTabStore } from '@/stores/tabStore';
import { upsertPinnedTab, type PinnedTab } from '@/lib/ipc';

interface ConnectionStore {
    sessions: Record<string, SessionMeta>;
    connect: (
        profileId: string,
        profileName: string | null,
        password?: string,
        username?: string,
        placeholderSessionId?: string,
    ) => Promise<string>;
    disconnect: (sessionId: string) => Promise<void>;
    reconnect: (
        sessionId: string,
        profileId: string,
        password?: string,
    ) => Promise<void>;
    createLocalTerminal: (shell: string | null) => Promise<string>;
    createWslTerminal: (distribution: string | null) => Promise<string>;
    updateSessionState: (sessionId: string, state: ConnectionState) => void;
    setSessionError: (sessionId: string, error: string) => void;
    setMcpExcluded: (sessionId: string, excluded: boolean) => void;
    removeSession: (sessionId: string) => void;
    addSession: (
        sessionId: string,
        terminalType: TerminalType,
        profileId: string | null,
        profileName?: string | null,
        username?: string | null,
    ) => void;
}

export const useConnectionStore = create<ConnectionStore>((set) => ({
    sessions: {},

    addSession: (
        sessionId,
        terminalType,
        profileId,
        profileName = null,
        username = null,
    ) =>
        set((state) => ({
            sessions: {
                ...state.sessions,
                [sessionId]: {
                    sessionId,
                    profileId,
                    profileName,
                    username,
                    state: 'connecting',
                    terminalType,
                    error: null,
                    mcpExcluded: false,
                },
            },
        })),

    connect: async (
        profileId,
        profileName,
        password,
        username,
        placeholderSessionId,
    ) => {
        const { connectSsh, getServerProfile } = await import('@/lib/ipc');
        const tempId = placeholderSessionId ?? crypto.randomUUID();
        set((state) => ({
            sessions: {
                ...state.sessions,
                [tempId]: {
                    sessionId: tempId,
                    profileId,
                    profileName,
                    username: username ?? null,
                    state: 'connecting',
                    terminalType: 'ssh',
                    error: null,
                    mcpExcluded: false,
                },
            },
        }));
        try {
            const [sessionId, profile] = await Promise.all([
                connectSsh(profileId, password, username),
                getServerProfile(profileId).catch(() => null),
            ]);
            const terminalPrefs = profile?.terminalPrefs ?? null;
            const resolvedUsername: string | null =
                username ?? profile?.username ?? null;
            set((state) => {
                const sessions = { ...state.sessions };
                delete sessions[tempId];
                sessions[sessionId] = {
                    sessionId,
                    profileId,
                    profileName,
                    username: resolvedUsername,
                    state: 'connected',
                    terminalType: 'ssh',
                    error: null,
                    terminalPrefs,
                    mcpExcluded: false,
                };
                return { sessions };
            });
            return sessionId;
        } catch (e) {
            set((state) => {
                const sessions = { ...state.sessions };
                if (sessions[tempId]) {
                    sessions[tempId] = {
                        ...sessions[tempId],
                        state: 'failed',
                        error: e instanceof Error ? e.message : String(e),
                    };
                }
                return { sessions };
            });
            throw e;
        }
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

    reconnect: async (sessionId, profileId, password) => {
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
        await reconnectSession(sessionId, profileId, password);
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
                    profileName: null,
                    username: null,
                    state: 'connected',
                    terminalType: 'local_pty',
                    error: null,
                    mcpExcluded: false,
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
                    profileName: null,
                    username: null,
                    state: 'connected',
                    terminalType: 'wsl',
                    error: null,
                    mcpExcluded: false,
                },
            },
        }));
        return sessionId;
    },

    updateSessionState: (sessionId, newState) =>
        set((state) => {
            const sessions = { ...state.sessions };
            if (sessions[sessionId]) {
                const current = sessions[sessionId].state;
                if (
                    current === 'connected' &&
                    (newState === 'connecting' ||
                        newState === 'authenticating' ||
                        newState === 'host_key_verification')
                ) {
                    return {};
                }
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

    setMcpExcluded: (sessionId, excluded) =>
        set((state) => {
            const sessions = { ...state.sessions };
            if (sessions[sessionId]) {
                sessions[sessionId] = {
                    ...sessions[sessionId],
                    mcpExcluded: excluded,
                };
            }
            const tab = useTabStore.getState().findTabBySessionId(sessionId);
            if (tab?.pinned) {
                const sortOrder = useTabStore
                    .getState()
                    .tabs.findIndex((t) => t.id === tab.id);
                const now = new Date().toISOString();
                const pinnedTab: PinnedTab = {
                    id: tab.id,
                    name: tab.name,
                    iconColor: tab.iconColor,
                    profileId: tab.profileId,
                    mcpExcluded: excluded,
                    environmentId: tab.environmentId,
                    sortOrder,
                    createdAt: now,
                    updatedAt: now,
                    username: tab.username,
                };
                void upsertPinnedTab(pinnedTab).catch((e) => {
                    console.error(
                        '[connectionStore] Failed to persist MCP exclusion for pinned tab:',
                        e,
                    );
                });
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
