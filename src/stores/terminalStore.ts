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
    hostKeyRequests: HostKeyRequiredEvent[];
    hostKeyChangedRequests: HostKeyChangedEvent[];
    passphraseRequests: PassphraseRequiredEvent[];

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
    hostKeyRequests: [],
    hostKeyChangedRequests: [],
    passphraseRequests: [],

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

    setHostKeyRequest: (req) =>
        set((state) => ({ hostKeyRequests: [...state.hostKeyRequests, req] })),
    setHostKeyChangedRequest: (req) =>
        set((state) => ({
            hostKeyChangedRequests: [...state.hostKeyChangedRequests, req],
        })),
    setPassphraseRequest: (req) =>
        set((state) => ({
            passphraseRequests: [...state.passphraseRequests, req],
        })),
    clearHostKeyRequest: () =>
        set((state) => ({ hostKeyRequests: state.hostKeyRequests.slice(1) })),
    clearHostKeyChangedRequest: () =>
        set((state) => ({
            hostKeyChangedRequests: state.hostKeyChangedRequests.slice(1),
        })),
    clearPassphraseRequest: () =>
        set((state) => ({
            passphraseRequests: state.passphraseRequests.slice(1),
        })),
}));
