import { create } from 'zustand';
import type { EditSessionInfo } from '@/types/ipc';

interface EditSessionStore {
    sessions: Record<string, EditSessionInfo>;
    setSessions: (sessions: EditSessionInfo[]) => void;
    addSession: (session: EditSessionInfo) => void;
    removeSession: (editId: string) => void;
    updateSession: (editId: string, patch: Partial<EditSessionInfo>) => void;
}

export const useEditSessionStore = create<EditSessionStore>((set) => ({
    sessions: {},

    setSessions: (sessions) =>
        set(() => {
            const map: Record<string, EditSessionInfo> = {};
            for (const s of sessions) {
                map[s.editId] = s;
            }
            return { sessions: map };
        }),

    addSession: (session) =>
        set((state) => ({
            sessions: { ...state.sessions, [session.editId]: session },
        })),

    removeSession: (editId) =>
        set((state) => {
            const sessions = { ...state.sessions };
            delete sessions[editId];
            return { sessions };
        }),

    updateSession: (editId, patch) =>
        set((state) => {
            const sessions = { ...state.sessions };
            if (sessions[editId]) {
                sessions[editId] = { ...sessions[editId], ...patch };
            }
            return { sessions };
        }),
}));
