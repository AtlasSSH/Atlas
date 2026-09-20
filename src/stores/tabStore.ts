import { create } from 'zustand';
import { useConnectionStore } from '@/stores/connectionStore';
import { useEnvironmentStore } from '@/stores/environmentStore';
import { useSftpStore } from '@/stores/sftpStore';
import {
    upsertPinnedTab,
    deletePinnedTab,
    setSessionDisplayName,
    type PinnedTab,
} from '@/lib/ipc';

export type PaneContentType = 'terminal';

export type PaneNode = PaneLeaf | PaneSplit;

export interface PaneLeaf {
    type: 'leaf';
    id: string;
    sessionId: string;
    contentType: PaneContentType;
}

export interface PaneSplit {
    type: 'split';
    id: string;
    direction: 'horizontal' | 'vertical';
    ratio: number;
    children: PaneNode[];
}

export interface Tab {
    id: string;
    name: string;
    paneLayout: PaneNode | null;
    iconColor: string | null;
    pinned: boolean;
    profileId: string | null;
    mcpExcluded: boolean;
    environmentId: string | null;
    username: string | null;
}

interface TabStore {
    tabs: Tab[];
    activeTabId: string | null;
    activePaneByTab: Record<string, string>;
    createTab: (name: string, iconColor?: string | null) => string;
    closeTab: (id: string) => void;
    switchTab: (id: string) => void;
    renameTab: (id: string, name: string) => void;
    reorderTabs: (fromId: string, toId: string) => void;
    setPaneLayout: (tabId: string, layout: PaneNode) => void;
    setActivePane: (paneId: string) => void;
    clearActivePane: (tabId: string) => void;
    getActiveTab: () => Tab | null;
    findTabBySessionId: (sessionId: string) => Tab | null;
    togglePin: (id: string) => void;
    syncPinnedTab: (pinnedTab: PinnedTab) => void;
    removeTabs: (ids: string[]) => void;
    restoreFromStorage: (validSessionIds: Set<string>) => void;
    clearStored: () => void;
}

let tabCounter = 0;

function generateTabId(): string {
    tabCounter += 1;
    return `tab-${Date.now()}-${tabCounter}`;
}

const STORAGE_KEY = 'atlas-tabs';

interface PersistedTabState {
    tabs: Tab[];
    activeTabId: string | null;
    activePaneByTab: Record<string, string>;
}

function persistTabState(state: {
    tabs: Tab[];
    activeTabId: string | null;
    activePaneByTab: Record<string, string>;
}) {
    const data: PersistedTabState = {
        tabs: state.tabs,
        activeTabId: state.activeTabId,
        activePaneByTab: state.activePaneByTab,
    };
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch {
        // localStorage might be unavailable
    }
}

function loadPersistedTabState(): PersistedTabState | null {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw) as PersistedTabState;
        if (!Array.isArray(parsed.tabs)) return null;
        return parsed;
    } catch {
        return null;
    }
}

function clearPersistedTabState() {
    try {
        localStorage.removeItem(STORAGE_KEY);
    } catch {
        // ignore
    }
}

function persistPinnedTab(tab: Tab, sortOrder: number) {
    const now = new Date().toISOString();
    const pinnedTab: PinnedTab = {
        id: tab.id,
        name: tab.name,
        iconColor: tab.iconColor,
        profileId: tab.profileId,
        mcpExcluded: tab.mcpExcluded,
        environmentId: tab.environmentId,
        sortOrder,
        createdAt: now,
        updatedAt: now,
        username: tab.username,
    };
    void upsertPinnedTab(pinnedTab).catch((e) => {
        console.error('[tabStore] Failed to persist pinned tab:', e);
    });
}

export function findFirstLeafPaneId(pane: PaneNode | null): string | null {
    if (!pane) return null;
    if (pane.type === 'leaf') return pane.id;
    for (const child of pane.children) {
        const leafId = findFirstLeafPaneId(child);
        if (leafId) return leafId;
    }
    return null;
}

export function findLeafById(
    pane: PaneNode,
    paneId: string | undefined,
): PaneLeaf | null {
    if (!paneId) return null;
    if (pane.type === 'leaf') {
        return pane.id === paneId ? pane : null;
    }
    for (const child of pane.children) {
        const leaf = findLeafById(child, paneId);
        if (leaf) return leaf;
    }
    return null;
}

export function resolvePaneSessionId(
    pane: PaneNode | null,
    activePaneId: string | undefined,
): string | null {
    if (!pane) return null;
    return (
        findLeafById(pane, activePaneId)?.sessionId ??
        collectSessionIds(pane)[0] ??
        null
    );
}

function collectSessionIds(pane: PaneNode | null): string[] {
    if (!pane) return [];
    if (pane.type === 'leaf') return [pane.sessionId];
    return pane.children.flatMap((child) => collectSessionIds(child));
}

export const useTabStore = create<TabStore>((set, get) => ({
    tabs: [],
    activeTabId: null,
    activePaneByTab: {},

    createTab: (name, iconColor = null) => {
        const id = generateTabId();
        set((state) => {
            const newState = {
                tabs: [
                    ...state.tabs,
                    {
                        id,
                        name,
                        paneLayout: null,
                        iconColor: iconColor ?? null,
                        pinned: false,
                        profileId: null,
                        mcpExcluded: false,
                        environmentId: null,
                        username: null,
                    },
                ],
                activeTabId: id,
            };
            persistTabState({ ...state, ...newState });
            return newState;
        });
        return id;
    },

    closeTab: (id) => {
        const tab = get().tabs.find((t) => t.id === id);
        if (tab?.pinned) return;
        get().removeTabs([id]);
    },

    removeTabs: (ids) => {
        if (ids.length === 0) return;
        const idSet = new Set(ids);
        const sessionIds: string[] = [];
        for (const tab of get().tabs) {
            if (idSet.has(tab.id)) {
                sessionIds.push(...collectSessionIds(tab.paneLayout));
            }
        }
        set((state) => {
            const tabs = state.tabs.filter((t) => !idSet.has(t.id));
            const activeTabId =
                state.activeTabId && idSet.has(state.activeTabId)
                    ? (tabs[tabs.length - 1]?.id ?? null)
                    : state.activeTabId;
            const activePaneByTab = { ...state.activePaneByTab };
            for (const id of ids) delete activePaneByTab[id];
            const newState = { tabs, activeTabId, activePaneByTab };
            persistTabState({ ...state, ...newState });
            return newState;
        });
        const { disconnect, removeSession } = useConnectionStore.getState();
        const { clearSession } = useSftpStore.getState();
        for (const sessionId of sessionIds) {
            void disconnect(sessionId).catch(() => {});
            removeSession(sessionId);
            clearSession(sessionId);
        }
    },

    switchTab: (id) => {
        set((state) => {
            const newState = { activeTabId: id };
            persistTabState({ ...state, ...newState });
            return newState;
        });
    },

    renameTab: (id, name) =>
        set((state) => {
            const tabs = state.tabs.map((t) =>
                t.id === id ? { ...t, name } : t,
            );
            const newState = { tabs };
            persistTabState({ ...state, ...newState });
            const tab = tabs.find((t) => t.id === id);
            if (tab?.pinned) {
                void persistPinnedTab(tab, state.tabs.indexOf(tab));
            }
            if (tab) {
                const sessionIds = collectSessionIds(tab.paneLayout);
                for (const sid of sessionIds) {
                    void setSessionDisplayName(sid, name).catch((e) =>
                        console.error(
                            '[tabStore] Failed to update session display name:',
                            e,
                        ),
                    );
                }
            }
            return newState;
        }),

    reorderTabs: (fromId, toId) =>
        set((state) => {
            if (fromId === toId) return {};
            const fromIndex = state.tabs.findIndex((t) => t.id === fromId);
            const toIndex = state.tabs.findIndex((t) => t.id === toId);
            if (fromIndex === -1 || toIndex === -1) return {};
            const tabs = [...state.tabs];
            const [moved] = tabs.splice(fromIndex, 1);
            tabs.splice(toIndex, 0, moved);
            const newState = { tabs };
            persistTabState({ ...state, ...newState });
            for (let i = 0; i < tabs.length; i++) {
                if (tabs[i].pinned) {
                    void persistPinnedTab(tabs[i], i);
                }
            }
            return newState;
        }),

    setPaneLayout: (tabId, layout) =>
        set((state) => {
            const tabs = state.tabs.map((t) =>
                t.id === tabId ? { ...t, paneLayout: layout } : t,
            );
            const newState = { tabs };
            persistTabState({ ...state, ...newState });
            return newState;
        }),

    setActivePane: (paneId) =>
        set((state) => {
            if (!state.activeTabId) return {};
            const activePaneByTab = {
                ...state.activePaneByTab,
                [state.activeTabId]: paneId,
            };
            persistTabState({ ...state, activePaneByTab });
            return { activePaneByTab };
        }),

    clearActivePane: (tabId) =>
        set((state) => {
            const activePaneByTab = { ...state.activePaneByTab };
            delete activePaneByTab[tabId];
            const newState = { activePaneByTab };
            persistTabState({ ...state, ...newState });
            return newState;
        }),

    getActiveTab: () => {
        const { tabs, activeTabId } = get();
        return tabs.find((t) => t.id === activeTabId) ?? null;
    },

    findTabBySessionId: (sessionId) => {
        const { tabs } = get();
        for (const tab of tabs) {
            const ids = collectSessionIds(tab.paneLayout);
            if (ids.includes(sessionId)) return tab;
        }
        return null;
    },

    togglePin: (id) => {
        const tab = get().tabs.find((t) => t.id === id);
        if (!tab) return;
        const newPinned = !tab.pinned;
        const sessions = useConnectionStore.getState().sessions;
        const sessionIds = collectSessionIds(tab.paneLayout);
        let profileId: string | null = tab.profileId;
        let mcpExcluded = tab.mcpExcluded;
        let username: string | null = tab.username;
        if (newPinned) {
            for (const sid of sessionIds) {
                const s = sessions[sid];
                if (s?.terminalType === 'ssh') {
                    profileId = s.profileId ?? null;
                    mcpExcluded = s.mcpExcluded;
                    username = s.username ?? null;
                    break;
                }
            }
        }
        const environmentId = newPinned
            ? useEnvironmentStore.getState().activeEnvironmentId
            : tab.environmentId;
        set((state) => {
            const tabs = state.tabs.map((t) =>
                t.id === id
                    ? {
                          ...t,
                          pinned: newPinned,
                          profileId,
                          mcpExcluded,
                          environmentId,
                          username,
                      }
                    : t,
            );
            const newState = { tabs };
            persistTabState({ ...state, ...newState });
            return newState;
        });
        if (newPinned) {
            const sortOrder = get().tabs.findIndex((t) => t.id === id);
            persistPinnedTab(
                {
                    ...tab,
                    pinned: true,
                    profileId,
                    mcpExcluded,
                    environmentId,
                    username,
                },
                sortOrder,
            );
        } else {
            void deletePinnedTab(id).catch((e) => {
                console.error('[tabStore] Failed to delete pinned tab:', e);
            });
        }
    },

    syncPinnedTab: (pinnedTab) => {
        set((state) => {
            const existingIdx = state.tabs.findIndex(
                (t) => t.id === pinnedTab.id,
            );
            const tabFromDb: Tab = {
                id: pinnedTab.id,
                name: pinnedTab.name,
                paneLayout: null,
                iconColor: pinnedTab.iconColor,
                pinned: true,
                profileId: pinnedTab.profileId,
                mcpExcluded: pinnedTab.mcpExcluded,
                environmentId: pinnedTab.environmentId,
                username: pinnedTab.username,
            };
            let tabs: Tab[];
            if (existingIdx >= 0) {
                tabs = state.tabs.map((t) =>
                    t.id === pinnedTab.id
                        ? { ...tabFromDb, paneLayout: t.paneLayout }
                        : t,
                );
            } else {
                tabs = [...state.tabs, tabFromDb];
            }
            const newState = { tabs };
            persistTabState({ ...state, ...newState });
            return newState;
        });
    },

    restoreFromStorage: (validSessionIds) => {
        const persisted = loadPersistedTabState();
        if (!persisted) return;

        function filterPanes(pane: PaneNode | null): PaneNode | null {
            if (!pane) return null;
            if (pane.type === 'leaf') {
                if ((pane.contentType as unknown as string) === 'sftp')
                    return null;
                if (validSessionIds.has(pane.sessionId)) return pane;
                return null;
            }
            const children = pane.children
                .map((child) => filterPanes(child))
                .filter((child): child is PaneNode => child !== null);
            if (children.length === 0) return null;
            if (children.length === 1) return children[0];
            return { ...pane, children };
        }

        const tabs = persisted.tabs
            .map((tab) => {
                const normalizedTab: Tab = {
                    id: tab.id,
                    name: tab.name,
                    paneLayout: tab.paneLayout,
                    iconColor: tab.iconColor,
                    pinned: tab.pinned ?? false,
                    profileId: tab.profileId ?? null,
                    mcpExcluded: tab.mcpExcluded ?? false,
                    environmentId: tab.environmentId ?? null,
                    username: tab.username ?? null,
                };
                if (normalizedTab.pinned) {
                    return { ...normalizedTab, paneLayout: null };
                }
                const filteredLayout = filterPanes(normalizedTab.paneLayout);
                return { ...normalizedTab, paneLayout: filteredLayout };
            })
            .filter((tab) => tab.pinned || tab.paneLayout !== null);

        if (tabs.length === 0) {
            clearPersistedTabState();
            set({ tabs: [], activeTabId: null, activePaneByTab: {} });
            return;
        }

        const activeTabId =
            persisted.activeTabId &&
            tabs.some((t) => t.id === persisted.activeTabId)
                ? persisted.activeTabId
                : tabs[0].id;

        const activePaneByTab: Record<string, string> = {};
        for (const tab of tabs) {
            const paneId = persisted.activePaneByTab[tab.id];
            if (paneId) {
                activePaneByTab[tab.id] = paneId;
            }
        }

        const newState = { tabs, activeTabId, activePaneByTab };
        persistTabState(newState);
        set(newState);
    },

    clearStored: () => {
        clearPersistedTabState();
    },
}));
