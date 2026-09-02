import { useEffect, useRef } from 'react';
import { listen } from '@tauri-apps/api/event';
import { EVENT_NAMES } from '@/lib/events';
import type {
    TransferProgressEvent,
    TransferCompleteEvent,
    TransferErrorEvent,
} from '@/types/events';
import { useTransferStore } from '@/stores/transferStore';

interface SpeedSample {
    lastTime: number;
    lastBytes: number;
}

function calcSpeed(
    sample: SpeedSample | undefined,
    now: number,
    transferred: number,
): { speedBps: number | null; etaSecs: number | null; sample: SpeedSample } {
    const newSample: SpeedSample = { lastTime: now, lastBytes: transferred };
    if (!sample) return { speedBps: null, etaSecs: null, sample: newSample };
    const elapsed = (now - sample.lastTime) / 1000;
    if (elapsed < 0.001) return { speedBps: null, etaSecs: null, sample };
    const delta = transferred - sample.lastBytes;
    if (delta <= 0) return { speedBps: null, etaSecs: null, sample: newSample };
    const speed = delta / elapsed;
    return { speedBps: speed, etaSecs: null, sample: newSample };
}

function calcEta(
    speed: number | null,
    transferred: number,
    total: number | null,
): number | null {
    if (!speed || speed <= 0 || !total || total <= 0) return null;
    const remaining = total - transferred;
    if (remaining <= 0) return null;
    return remaining / speed;
}

export function useTransferEvents() {
    const updateProgress = useTransferStore((s) => s.updateProgress);
    const addTransfer = useTransferStore((s) => s.addTransfer);
    const removeTransfer = useTransferStore((s) => s.removeTransfer);
    const speedSamplesRef = useRef<Map<string, SpeedSample>>(new Map());

    useEffect(() => {
        const unlisteners: Promise<() => void>[] = [];

        unlisteners.push(
            listen<TransferProgressEvent>(
                EVENT_NAMES.TRANSFER_PROGRESS,
                (e) => {
                    let speedBps = e.payload.speedBps;
                    let etaSecs = e.payload.etaSecs;

                    if (speedBps === null || speedBps === undefined) {
                        const now = performance.now();
                        const samples = speedSamplesRef.current;
                        const result = calcSpeed(
                            samples.get(e.payload.transferId),
                            now,
                            e.payload.transferredBytes,
                        );
                        samples.set(e.payload.transferId, result.sample);
                        speedBps = result.speedBps;
                        if (etaSecs === null || etaSecs === undefined) {
                            etaSecs = calcEta(
                                speedBps,
                                e.payload.transferredBytes,
                                e.payload.totalBytes ?? null,
                            );
                        }
                    }

                    updateProgress(e.payload.transferId, {
                        sessionId: e.payload.sessionId,
                        transferredBytes: e.payload.transferredBytes,
                        totalBytes: e.payload.totalBytes,
                        speedBps,
                        etaSecs,
                    });
                },
            ),
        );

        unlisteners.push(
            listen<TransferCompleteEvent>(
                EVENT_NAMES.TRANSFER_COMPLETE,
                (e) => {
                    speedSamplesRef.current.delete(e.payload.transferId);
                    updateProgress(e.payload.transferId, {
                        status: 'completed',
                    });
                    setTimeout(() => {
                        const transfers = useTransferStore.getState().transfers;
                        const t = transfers[e.payload.transferId];
                        if (
                            t &&
                            (t.status === 'completed' ||
                                t.status === 'cancelled')
                        ) {
                            removeTransfer(e.payload.transferId);
                        }
                    }, 5000);
                },
            ),
        );

        unlisteners.push(
            listen<TransferErrorEvent>(EVENT_NAMES.TRANSFER_ERROR, (e) => {
                speedSamplesRef.current.delete(e.payload.transferId);
                updateProgress(e.payload.transferId, {
                    status: 'failed',
                    error: e.payload.error,
                });
            }),
        );

        return () => {
            unlisteners.forEach((p) => p.then((un) => un()));
        };
    }, [addTransfer, updateProgress, removeTransfer]);
}
