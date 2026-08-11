import { useEffect } from 'react';
import { listen } from '@tauri-apps/api/event';
import { EVENT_NAMES } from '@/lib/events';
import type {
    TransferProgressEvent,
    TransferCompleteEvent,
    TransferErrorEvent,
} from '@/types/events';
import { useTransferStore } from '@/stores/transferStore';

export function useTransferEvents() {
    const updateProgress = useTransferStore((s) => s.updateProgress);
    const addTransfer = useTransferStore((s) => s.addTransfer);

    useEffect(() => {
        const unlisteners: Promise<() => void>[] = [];

        unlisteners.push(
            listen<TransferProgressEvent>(
                EVENT_NAMES.TRANSFER_PROGRESS,
                (e) => {
                    updateProgress(e.payload.transferId, {
                        sessionId: e.payload.sessionId,
                        transferredBytes: e.payload.transferredBytes,
                        totalBytes: e.payload.totalBytes,
                        speedBps: e.payload.speedBps,
                        etaSecs: e.payload.etaSecs,
                    });
                },
            ),
        );

        unlisteners.push(
            listen<TransferCompleteEvent>(
                EVENT_NAMES.TRANSFER_COMPLETE,
                (e) => {
                    updateProgress(e.payload.transferId, {
                        status: 'completed',
                    });
                },
            ),
        );

        unlisteners.push(
            listen<TransferErrorEvent>(EVENT_NAMES.TRANSFER_ERROR, (e) => {
                updateProgress(e.payload.transferId, {
                    status: 'failed',
                    error: e.payload.error,
                });
            }),
        );

        return () => {
            unlisteners.forEach((p) => p.then((un) => un()));
        };
    }, [addTransfer, updateProgress]);
}
