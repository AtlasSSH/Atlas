import { useCallback, useRef } from 'react';
import { startSftpDrag } from '@/lib/ipc';
import type { SftpDragItem } from '@/lib/ipc';
import type { FileEntry } from '@/types/domain';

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

            dragInProgressRef.current = true;

            startSftpDrag(sessionId, items)
                .catch((err) => {
                    onError(
                        err instanceof Error
                            ? err.message
                            : 'Failed to start drag download',
                    );
                })
                .finally(() => {
                    dragInProgressRef.current = false;
                });
        },
        [sessionId, selectedPaths, entries, onError],
    );

    return { handleDragStart };
}
