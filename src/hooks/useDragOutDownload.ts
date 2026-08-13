import { useCallback, useRef } from 'react';
import { startSftpDrag } from '@/lib/ipc';
import type { SftpDragItem } from '@/lib/ipc';
import type { FileEntry } from '@/types/domain';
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

export function useDragOutDownload({
    sessionId,
    selectedPaths,
    entries,
    onError,
}: UseDragOutDownloadOptions): UseDragOutDownloadResult {
    const dragInProgressRef = useRef(false);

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
            }));

            const transferIds = items.map(() => crypto.randomUUID());

            const store = useTransferStore.getState();
            selectedEntries.forEach((entry, i) => {
                store.addTransfer({
                    id: transferIds[i],
                    sessionId,
                    direction: 'download',
                    localPath: '',
                    remotePath: entry.path,
                    totalBytes: null,
                    transferredBytes: 0,
                    speedBps: null,
                    etaSecs: null,
                    status: 'running',
                    error: null,
                    label: null,
                });
            });

            dragInProgressRef.current = true;

            setTimeout(() => {
                startSftpDrag(sessionId, items, transferIds)
                    .catch((err) => {
                        onError(
                            err instanceof Error
                                ? err.message
                                : 'Failed to start drag download',
                        );
                        transferIds.forEach((id) => {
                            useTransferStore.getState().removeTransfer(id);
                        });
                    })
                    .finally(() => {
                        dragInProgressRef.current = false;
                    });
            }, 0);
        },
        [sessionId, selectedPaths, entries, onError],
    );

    return { handleDragStart };
}
