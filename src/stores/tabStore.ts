import { create } from 'zustand';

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
    createTab: (name: string) => string;
    closeTab: (id: string) => void;
    switchTab: (id: string) => void;
    renameTab: (id: string, name: string) => void;
    setPaneLayout: (tabId: string, layout: PaneNode) => void;
    getActiveTab: () => Tab | null;
}

let tabCounter = 0;

function generateTabId(): string {
    tabCounter += 1;
    return `tab-${Date.now()}-${tabCounter}`;
}

export const useTabStore = create<TabStore>((set, get) => ({
    tabs: [],
    activeTabId: null,

    createTab: (name) => {
        const id = generateTabId();
        set((state) => ({
            tabs: [...state.tabs, { id, name, paneLayout: null }],
            activeTabId: id,
        }));
        return id;
    },

    closeTab: (id) =>
        set((state) => {
            const tabs = state.tabs.filter((t) => t.id !== id);
            const activeTabId =
                state.activeTabId === id
                    ? (tabs[tabs.length - 1]?.id ?? null)
                    : state.activeTabId;
            return { tabs, activeTabId };
        }),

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

    getActiveTab: () => {
        const { tabs, activeTabId } = get();
        return tabs.find((t) => t.id === activeTabId) ?? null;
    },
}));
