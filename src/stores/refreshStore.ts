import { create } from 'zustand';

interface RefreshState {
    profilesVersion: number;
    foldersVersion: number;
    settingsVersion: number;
    bumpProfiles: () => void;
    bumpFolders: () => void;
    bumpSettings: () => void;
}

export const useRefreshStore = create<RefreshState>((set) => ({
    profilesVersion: 0,
    foldersVersion: 0,
    settingsVersion: 0,
    bumpProfiles: () => set((s) => ({ profilesVersion: s.profilesVersion + 1 })),
    bumpFolders: () => set((s) => ({ foldersVersion: s.foldersVersion + 1 })),
    bumpSettings: () => set((s) => ({ settingsVersion: s.settingsVersion + 1 })),
}));
