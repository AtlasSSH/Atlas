import { create } from 'zustand';

export interface Workspace {
    id: string;
    name: string;
    stateJson: string;
    createdAt: string;
    updatedAt: string;
}

interface WorkspaceStore {
    workspaces: Workspace[];
    activeWorkspaceId: string | null;
    loadWorkspaces: () => Promise<void>;
    createWorkspace: (name: string) => Promise<void>;
    switchWorkspace: (id: string) => void;
    saveCurrentState: () => Promise<void>;
}

export const useWorkspaceStore = create<WorkspaceStore>((set, get) => ({
    workspaces: [],
    activeWorkspaceId: null,

    loadWorkspaces: async () => {
        // TODO: Load from Rust backend in Phase 5
        set({ workspaces: [], activeWorkspaceId: null });
    },

    createWorkspace: async (name) => {
        const workspace: Workspace = {
            id: `ws-${Date.now()}`,
            name,
            stateJson: '{}',
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
        };
        set((state) => ({
            workspaces: [...state.workspaces, workspace],
            activeWorkspaceId: workspace.id,
        }));
    },

    switchWorkspace: (id) => set({ activeWorkspaceId: id }),

    saveCurrentState: async () => {
        const { activeWorkspaceId } = get();
        if (!activeWorkspaceId) return;
        // TODO: Persist workspace state to backend in Phase 5
    },
}));
