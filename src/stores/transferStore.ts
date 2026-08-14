import { create } from 'zustand';
import type { TransferMeta } from '@/types/domain';

interface TransferStore {
    transfers: Record<string, TransferMeta>;
    cancelTransfer: (id: string) => Promise<void>;
    retryTransfer: (id: string) => Promise<void>;
    clearCompleted: () => Promise<void>;
    updateProgress: (id: string, progress: Partial<TransferMeta>) => void;
    addTransfer: (transfer: TransferMeta) => void;
    removeTransfer: (id: string) => void;
}

export const useTransferStore = create<TransferStore>((set) => ({
    transfers: {},

    addTransfer: (transfer) =>
        set((state) => ({
            transfers: { ...state.transfers, [transfer.id]: transfer },
        })),

    cancelTransfer: async (id) => {
        const { cancelTransfer: cancel } = await import('@/lib/ipc');
        await cancel(id);
        set((state) => {
            const transfers = { ...state.transfers };
            if (transfers[id]) {
                transfers[id] = { ...transfers[id], status: 'cancelled' };
            }
            return { transfers };
        });
        setTimeout(() => {
            const transfers = useTransferStore.getState().transfers;
            const t = transfers[id];
            if (t && (t.status === 'completed' || t.status === 'cancelled')) {
                useTransferStore.getState().removeTransfer(id);
            }
        }, 5000);
    },

    retryTransfer: async (id) => {
        const { retryTransfer: retry } = await import('@/lib/ipc');
        await retry(id);
        set((state) => {
            const transfers = { ...state.transfers };
            if (transfers[id]) {
                transfers[id] = {
                    ...transfers[id],
                    status: 'running',
                    error: null,
                };
            }
            return { transfers };
        });
    },

    clearCompleted: async () => {
        const { clearCompletedTransfers } = await import('@/lib/ipc');
        await clearCompletedTransfers();
        set((state) => {
            const transfers: Record<string, TransferMeta> = {};
            for (const [id, t] of Object.entries(state.transfers)) {
                if (
                    t.status === 'running' ||
                    t.status === 'queued' ||
                    t.status === 'paused'
                ) {
                    transfers[id] = t;
                }
            }
            return { transfers };
        });
    },

    updateProgress: (id, progress) =>
        set((state) => {
            const transfers = { ...state.transfers };
            if (transfers[id]) {
                transfers[id] = { ...transfers[id], ...progress };
            }
            return { transfers };
        }),

    removeTransfer: (id) =>
        set((state) => {
            const transfers = { ...state.transfers };
            delete transfers[id];
            return { transfers };
        }),
}));
