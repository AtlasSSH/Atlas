import { create } from 'zustand';
import type {
    HostKeyRequiredEvent,
    HostKeyChangedEvent,
    PassphraseRequiredEvent,
} from '@/types/events';

interface TerminalBuffer {
    exited: boolean;
    exitCode: number | null;
    exitReason: string | null;
}

interface TerminalStore {
    buffers: Record<string, TerminalBuffer>;
    hostKeyRequest: HostKeyRequiredEvent | null;
    hostKeyChangedRequest: HostKeyChangedEvent | null;
    passphraseRequest: PassphraseRequiredEvent | null;

    setExited: (
        sessionId: string,
        exitCode: number,
        exitReason: string,
    ) => void;
    clearBuffer: (sessionId: string) => void;
    resetSession: (sessionId: string) => void;

    setHostKeyRequest: (req: HostKeyRequiredEvent) => void;
    setHostKeyChangedRequest: (req: HostKeyChangedEvent) => void;
    setPassphraseRequest: (req: PassphraseRequiredEvent) => void;
    clearHostKeyRequest: () => void;
    clearHostKeyChangedRequest: () => void;
    clearPassphraseRequest: () => void;
}

export const useTerminalStore = create<TerminalStore>((set) => ({
    buffers: {},
    hostKeyRequest: null,
    hostKeyChangedRequest: null,
    passphraseRequest: null,

    setExited: (sessionId, exitCode, exitReason) =>
        set((state) => ({
            buffers: {
                ...state.buffers,
                [sessionId]: {
                    exited: true,
                    exitCode,
                    exitReason,
                },
            },
        })),

    clearBuffer: (sessionId) =>
        set((state) => {
            const buffers = { ...state.buffers };
            delete buffers[sessionId];
            return { buffers };
        }),

    resetSession: (sessionId) =>
        set((state) => ({
            buffers: {
                ...state.buffers,
                [sessionId]: {
                    exited: false,
                    exitCode: null,
                    exitReason: null,
                },
            },
        })),

    setHostKeyRequest: (req) => set({ hostKeyRequest: req }),
    setHostKeyChangedRequest: (req) => set({ hostKeyChangedRequest: req }),
    setPassphraseRequest: (req) => set({ passphraseRequest: req }),
    clearHostKeyRequest: () => set({ hostKeyRequest: null }),
    clearHostKeyChangedRequest: () => set({ hostKeyChangedRequest: null }),
    clearPassphraseRequest: () => set({ passphraseRequest: null }),
}));
