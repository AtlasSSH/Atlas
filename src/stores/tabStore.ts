import { create } from 'zustand';
import { useConnectionStore } from '@/stores/connectionStore';

export type PaneContentType = 'terminal' | 'sftp';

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
}

interface TabStore {
    tabs: Tab[];
    activeTabId: string | null;
    activePaneByTab: Record<string, string>;
    createTab: (name: string) => string;
    closeTab: (id: string) => void;
    switchTab: (id: string) => void;
    renameTab: (id: string, name: string) => void;
    setPaneLayout: (tabId: string, layout: PaneNode) => void;
    setActivePane: (paneId: string) => void;
    clearActivePane: (tabId: string) => void;
    getActiveTab: () => Tab | null;
}

let tabCounter = 0;

function generateTabId(): string {
    tabCounter += 1;
    return `tab-${Date.now()}-${tabCounter}`;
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

function collectSessionIds(pane: PaneNode | null): string[] {
    if (!pane) return [];
    if (pane.type === 'leaf') return [pane.sessionId];
    return pane.children.flatMap((child) => collectSessionIds(child));
}

export const useTabStore = create<TabStore>((set, get) => ({
    tabs: [],
    activeTabId: null,
    activePaneByTab: {},

    createTab: (name) => {
        const id = generateTabId();
        set((state) => ({
            tabs: [...state.tabs, { id, name, paneLayout: null }],
            activeTabId: id,
        }));
        return id;
    },

    closeTab: (id) => {
        const tab = get().tabs.find((t) => t.id === id);
        const sessionIds = collectSessionIds(tab?.paneLayout ?? null);
        set((state) => {
            const tabs = state.tabs.filter((t) => t.id !== id);
            const activeTabId =
                state.activeTabId === id
                    ? (tabs[tabs.length - 1]?.id ?? null)
                    : state.activeTabId;
            const activePaneByTab = { ...state.activePaneByTab };
            delete activePaneByTab[id];
            return { tabs, activeTabId, activePaneByTab };
        });
        const { disconnect, removeSession } =
            useConnectionStore.getState();
        for (const sessionId of sessionIds) {
            void disconnect(sessionId).catch(() => {});
            removeSession(sessionId);
        }
    },

    switchTab: (id) => set({ activeTabId: id }),

    renameTab: (id, name) =>
        set((state) => ({
            tabs: state.tabs.map((t) => (t.id === id ? { ...t, name } : t)),
        })),

    setPaneLayout: (tabId, layout) =>
        set((state) => ({
            tabs: state.tabs.map((t) =>
                t.id === tabId ? { ...t, paneLayout: layout } : t,
            ),
        })),

    setActivePane: (paneId) =>
        set((state) => {
            if (!state.activeTabId) return {};
            return {
                activePaneByTab: {
                    ...state.activePaneByTab,
                    [state.activeTabId]: paneId,
                },
            };
        }),

    clearActivePane: (tabId) =>
        set((state) => {
            const activePaneByTab = { ...state.activePaneByTab };
            delete activePaneByTab[tabId];
            return { activePaneByTab };
        }),

    getActiveTab: () => {
        const { tabs, activeTabId } = get();
        return tabs.find((t) => t.id === activeTabId) ?? null;
    },
}));
