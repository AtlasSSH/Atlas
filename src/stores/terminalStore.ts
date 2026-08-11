import { create } from 'zustand';
import type {
    HostKeyRequiredEvent,
    HostKeyChangedEvent,
    PassphraseRequiredEvent,
} from '@/types/events';

interface TerminalBuffer {
    data: string;
    exited: boolean;
    exitCode: number | null;
}

interface TerminalStore {
    buffers: Record<string, TerminalBuffer>;
    hostKeyRequest: HostKeyRequiredEvent | null;
    hostKeyChangedRequest: HostKeyChangedEvent | null;
    passphraseRequest: PassphraseRequiredEvent | null;

    appendData: (sessionId: string, data: string) => void;
    setExited: (sessionId: string, exitCode: number) => void;
    clearBuffer: (sessionId: string) => void;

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

    appendData: (sessionId, data) =>
        set((state) => {
            const existing = state.buffers[sessionId];
            return {
                buffers: {
                    ...state.buffers,
                    [sessionId]: {
                        data: (existing?.data ?? '') + data,
                        exited: existing?.exited ?? false,
                        exitCode: existing?.exitCode ?? null,
                    },
                },
            };
        }),

    setExited: (sessionId, exitCode) =>
        set((state) => {
            const existing = state.buffers[sessionId];
            return {
                buffers: {
                    ...state.buffers,
                    [sessionId]: {
                        data: existing?.data ?? '',
                        exited: true,
                        exitCode,
                    },
                },
            };
        }),

    clearBuffer: (sessionId) =>
        set((state) => {
            const buffers = { ...state.buffers };
            delete buffers[sessionId];
            return { buffers };
        }),

    setHostKeyRequest: (req) => set({ hostKeyRequest: req }),
    setHostKeyChangedRequest: (req) => set({ hostKeyChangedRequest: req }),
    setPassphraseRequest: (req) => set({ passphraseRequest: req }),
    clearHostKeyRequest: () => set({ hostKeyRequest: null }),
    clearHostKeyChangedRequest: () => set({ hostKeyChangedRequest: null }),
    clearPassphraseRequest: () => set({ passphraseRequest: null }),
}));
