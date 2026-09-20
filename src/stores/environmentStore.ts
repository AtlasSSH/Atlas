import { create } from 'zustand';
import {
    listEnvironments,
    createEnvironment,
    renameEnvironment,
    deleteEnvironment,
    getPinnedTabs,
    upsertPinnedTab,
    setSessionMcpAccess,
    ACTIVE_ENVIRONMENT_KEY,
    ENVIRONMENT_PICKER_KEY,
    type Environment,
    type PinnedTab,
} from '@/lib/ipc';
import { useTabStore } from '@/stores/tabStore';
import { useConnectionStore } from '@/stores/connectionStore';

function readStoredActive(): string | null {
    try {
        return localStorage.getItem(ACTIVE_ENVIRONMENT_KEY);
    } catch {
        return null;
    }
}

function readPickerOnStartup(): boolean {
    try {
        return localStorage.getItem(ENVIRONMENT_PICKER_KEY) === 'true';
    } catch {
        return false;
    }
}

function writeStoredActive(id: string | null) {
    try {
        if (id) localStorage.setItem(ACTIVE_ENVIRONMENT_KEY, id);
        else localStorage.removeItem(ACTIVE_ENVIRONMENT_KEY);
    } catch {
        // localStorage might be unavailable
    }
}

export async function openPinnedTabs(pinnedTabs: PinnedTab[]): Promise<void> {
    const { syncPinnedTab, setPaneLayout } = useTabStore.getState();
    const { connect, setMcpExcluded, disconnect, removeSession } =
        useConnectionStore.getState();

    for (const pinnedTab of pinnedTabs) {
        syncPinnedTab(pinnedTab);
    }

    await Promise.allSettled(
        pinnedTabs.map(async (pinnedTab) => {
            if (!pinnedTab.profileId) return;
            const existing = useTabStore
                .getState()
                .tabs.find((t) => t.id === pinnedTab.id);
            if (existing?.paneLayout) return;

            const placeholderId = crypto.randomUUID();
            setPaneLayout(pinnedTab.id, {
                type: 'leaf',
                id: `pane-${placeholderId}`,
                sessionId: placeholderId,
                contentType: 'terminal',
            });
            try {
                const sessionId = await connect(
                    pinnedTab.profileId,
                    pinnedTab.name,
                    undefined,
                    pinnedTab.username ?? undefined,
                    placeholderId,
                );
                const tabExists = useTabStore
                    .getState()
                    .tabs.some((t) => t.id === pinnedTab.id);
                if (!tabExists) {
                    void disconnect(sessionId).catch(() => {});
                    removeSession(sessionId);
                    return;
                }
                setPaneLayout(pinnedTab.id, {
                    type: 'leaf',
                    id: `pane-${sessionId}`,
                    sessionId,
                    contentType: 'terminal',
                });
                if (pinnedTab.mcpExcluded) {
                    setMcpExcluded(sessionId, true);
                    void setSessionMcpAccess(sessionId, false);
                }
            } catch (e) {
                if (
                    !useTabStore
                        .getState()
                        .tabs.some((t) => t.id === pinnedTab.id)
                ) {
                    removeSession(placeholderId);
                }
                console.error(
                    '[openPinnedTabs] Auto-connect failed for pinned tab:',
                    pinnedTab.name,
                    e,
                );
            }
        }),
    );
}

interface EnvironmentStore {
    environments: Environment[];
    activeEnvironmentId: string | null;
    loaded: boolean;
    switching: boolean;
    pickerOpen: boolean;
    pickerOnStartup: boolean;
    loadEnvironments: () => Promise<void>;
    createEnvironment: (name: string) => Promise<void>;
    renameEnvironment: (id: string, name: string) => Promise<void>;
    deleteEnvironment: (id: string) => Promise<void>;
    setPickerOpen: (open: boolean) => void;
    setPickerOnStartup: (enabled: boolean) => void;
    resolveInitialEnvironment: () => string | null;
    activateEnvironment: (id: string | null) => Promise<void>;
}

export const useEnvironmentStore = create<EnvironmentStore>((set, get) => ({
    environments: [],
    activeEnvironmentId: null,
    loaded: false,
    switching: false,
    pickerOpen: false,
    pickerOnStartup: readPickerOnStartup(),

    loadEnvironments: async () => {
        try {
            const environments = await listEnvironments();
            set({ environments, loaded: true });
        } catch (e) {
            console.error('[environmentStore] Failed to load:', e);
            set({ environments: [], loaded: true });
        }
    },

    createEnvironment: async (name) => {
        const env = await createEnvironment(name);
        set((state) => ({
            environments: [...state.environments, env].sort((a, b) =>
                a.name.localeCompare(b.name),
            ),
        }));
        await get().activateEnvironment(env.id);
    },

    renameEnvironment: async (id, name) => {
        const env = await renameEnvironment(id, name);
        set((state) => ({
            environments: state.environments
                .map((e) => (e.id === id ? env : e))
                .sort((a, b) => a.name.localeCompare(b.name)),
        }));
    },

    deleteEnvironment: async (id) => {
        await deleteEnvironment(id);
        const remaining = get().environments.filter((e) => e.id !== id);
        set({ environments: remaining });
        if (get().activeEnvironmentId === id) {
            await get().activateEnvironment(remaining[0]?.id ?? null);
        }
    },

    setPickerOpen: (open) => set({ pickerOpen: open }),

    setPickerOnStartup: (enabled) => {
        try {
            localStorage.setItem(ENVIRONMENT_PICKER_KEY, String(enabled));
        } catch {
            // localStorage might be unavailable
        }
        set({ pickerOnStartup: enabled });
    },

    resolveInitialEnvironment: () => {
        const { environments } = get();
        if (environments.length === 0) return null;
        const last = readStoredActive();
        if (last && environments.some((e) => e.id === last)) return last;
        return environments[0].id;
    },

    activateEnvironment: async (id) => {
        const { switching, environments } = get();
        if (switching) return;
        set({ switching: true });
        try {
            const pinnedTabs = await getPinnedTabs();
            const envIds = new Set(environments.map((e) => e.id));

            if (id) {
                for (const pt of pinnedTabs) {
                    if (!pt.environmentId || !envIds.has(pt.environmentId)) {
                        pt.environmentId = id;
                        void upsertPinnedTab(pt).catch((e) =>
                            console.error(
                                '[environmentStore] Failed to repair pinned tab environment:',
                                e,
                            ),
                        );
                    }
                }
            }

            const tabStore = useTabStore.getState();
            const staleIds = tabStore.tabs
                .filter((t) => t.pinned && t.environmentId !== id)
                .map((t) => t.id);
            tabStore.removeTabs(staleIds);

            writeStoredActive(id);
            set({ activeEnvironmentId: id });

            void openPinnedTabs(
                pinnedTabs.filter((t) => t.environmentId === id),
            );

            const { tabs, switchTab } = useTabStore.getState();
            const firstPinned = tabs.find((t) => t.pinned);
            if (firstPinned) switchTab(firstPinned.id);
        } finally {
            set({ switching: false });
        }
    },
}));
