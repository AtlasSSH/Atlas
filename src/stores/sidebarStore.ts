import { create } from 'zustand';

export type SidebarTab = 'profiles' | 'sftp';

interface SidebarStore {
    activeTab: SidebarTab;
    setActiveTab: (tab: SidebarTab) => void;
}

const STORAGE_KEY = 'klyra-sidebar-tab';

function loadPersistedTab(): SidebarTab {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw === 'profiles' || raw === 'sftp') return raw;
    } catch {
        // localStorage might be unavailable
    }
    return 'profiles';
}

function persistTab(tab: SidebarTab) {
    try {
        localStorage.setItem(STORAGE_KEY, tab);
    } catch {
        // ignore
    }
}

export const useSidebarStore = create<SidebarStore>((set) => ({
    activeTab: loadPersistedTab(),
    setActiveTab: (tab) => {
        persistTab(tab);
        set({ activeTab: tab });
    },
}));
