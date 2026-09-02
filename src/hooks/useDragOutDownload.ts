import { useCallback, useEffect, useRef } from 'react';
import { listen } from '@tauri-apps/api/event';

import { startSftpDrag } from '@/lib/ipc';
import type { SftpDragItem } from '@/lib/ipc';
import { EVENT_NAMES } from '@/lib/events';
import type {
    TransferProgressEvent,
    TransferCompleteEvent,
    TransferErrorEvent,
    SftpDragEndedEvent,
} from '@/types/events';
import type { FileEntry, TransferStatus } from '@/types/domain';
import { useTransferStore } from '@/stores/transferStore';

interface UseDragOutDownloadOptions {
    sessionId: string;
    selectedPaths: Set<string>;
    entries: FileEntry[];
    onError: (msg: string) => void;
}

interface UseDragOutDownloadResult {
    handleDragStart: (e: React.DragEvent, entryPath: string) => void;
}

interface PendingMeta {
    remotePath: string;
    direction: 'download';
    sessionId: string;
    label: null;
    localPath: string;
    transferredBytes: number;
    totalBytes: number | null;
    speedBps: number | null;
    etaSecs: number | null;
    status: TransferStatus;
    error: string | null;
}

export function useDragOutDownload({
    sessionId,
    selectedPaths,
    entries,
    onError,
}: UseDragOutDownloadOptions): UseDragOutDownloadResult {
    const dragInProgressRef = useRef(false);
    const pendingMetaRef = useRef<Map<string, PendingMeta>>(new Map());
    const promotedIdsRef = useRef<Set<string>>(new Set());
    const onErrorRef = useRef(onError);
    onErrorRef.current = onError;

    const cleanupAll = useCallback(() => {
        const store = useTransferStore.getState();
        pendingMetaRef.current.clear();
        promotedIdsRef.current.forEach((id) => store.removeTransfer(id));
        promotedIdsRef.current.clear();
    }, []);

    useEffect(() => {
        const unlisteners: Promise<() => void>[] = [];

        unlisteners.push(
            listen<TransferProgressEvent>(
                EVENT_NAMES.TRANSFER_PROGRESS,
                (e) => {
                    const meta = pendingMetaRef.current.get(
                        e.payload.transferId,
                    );
                    if (!meta) return;
                    meta.transferredBytes = e.payload.transferredBytes;
                    meta.totalBytes = e.payload.totalBytes;
                    meta.speedBps = e.payload.speedBps;
                    meta.etaSecs = e.payload.etaSecs;
                    meta.status = 'running';
                    meta.error = null;
                },
            ),
        );

        unlisteners.push(
            listen<TransferErrorEvent>(EVENT_NAMES.TRANSFER_ERROR, (e) => {
                const meta = pendingMetaRef.current.get(e.payload.transferId);
                if (!meta) return;
                meta.status = 'failed';
                meta.error = e.payload.error;
            }),
        );

        unlisteners.push(
            listen<TransferCompleteEvent>(
                EVENT_NAMES.TRANSFER_COMPLETE,
                (e) => {
                    const meta = pendingMetaRef.current.get(
                        e.payload.transferId,
                    );
                    if (!meta) return;
                    meta.status = 'completed';
                },
            ),
        );

        unlisteners.push(
            listen<SftpDragEndedEvent>(EVENT_NAMES.SFTP_DRAG_ENDED, (e) => {
                if (e.payload.sessionId !== sessionId) return;
                if (e.payload.operation === 'none') {
                    cleanupAll();
                    return;
                }
                const el = document.elementFromPoint(e.payload.x, e.payload.y);
                if (el) {
                    cleanupAll();
                    return;
                }
                const store = useTransferStore.getState();
                pendingMetaRef.current.forEach((meta, id) => {
                    store.addTransfer({
                        id,
                        remotePath: meta.remotePath,
                        direction: meta.direction,
                        sessionId: meta.sessionId,
                        label: meta.label,
                        localPath: meta.localPath,
                        transferredBytes: meta.transferredBytes,
                        totalBytes: meta.totalBytes,
                        speedBps: meta.speedBps,
                        etaSecs: meta.etaSecs,
                        status: meta.status,
                        error: meta.error,
                    });
                    promotedIdsRef.current.add(id);
                });
                pendingMetaRef.current.clear();
            }),
        );

        return () => {
            unlisteners.forEach((p) => p.then((un) => un()));
        };
    }, [sessionId, cleanupAll]);

    const handleDragStart = useCallback(
        (e: React.DragEvent, entryPath: string) => {
            e.preventDefault();

            if (dragInProgressRef.current) return;

            const pathsToDrag = selectedPaths.has(entryPath)
                ? Array.from(selectedPaths)
                : [entryPath];

            const selectedEntries = entries.filter((entry) =>
                pathsToDrag.includes(entry.path),
            );

            if (selectedEntries.length === 0) return;

            const items: SftpDragItem[] = selectedEntries.map((entry) => ({
                remotePath: entry.path,
                name: entry.name,
                isDir: entry.isDir,
                size: entry.size,
            }));

            const transferIds = items.map(() => crypto.randomUUID());

            pendingMetaRef.current.clear();
            promotedIdsRef.current.clear();
            selectedEntries.forEach((entry, i) => {
                pendingMetaRef.current.set(transferIds[i], {
                    remotePath: entry.path,
                    direction: 'download',
                    sessionId,
                    label: null,
                    localPath: '',
                    transferredBytes: 0,
                    totalBytes: null,
                    speedBps: null,
                    etaSecs: null,
                    status: 'queued',
                    error: null,
                });
            });

            dragInProgressRef.current = true;

            setTimeout(() => {
                startSftpDrag(sessionId, items, transferIds)
                    .catch((err) => {
                        onErrorRef.current(
                            err instanceof Error
                                ? err.message
                                : 'Failed to start drag download',
                        );
                        cleanupAll();
                    })
                    .finally(() => {
                        dragInProgressRef.current = false;
                    });
            }, 0);
        },
        [sessionId, selectedPaths, entries, cleanupAll],
    );

    return { handleDragStart };
}
