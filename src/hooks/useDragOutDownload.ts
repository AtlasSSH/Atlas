import { useState, useCallback, useRef } from 'react';
import { startDrag } from '@crabnebula/tauri-plugin-drag';
import { prepareDragDownload, cleanupDragTemp } from '@/lib/ipc';
import type { FileEntry } from '@/types/domain';

interface UseDragOutDownloadOptions {
    sessionId: string;
    selectedPaths: Set<string>;
    entries: FileEntry[];
    onError: (msg: string) => void;
}

interface UseDragOutDownloadResult {
    isPreparing: boolean;
    handleDragStart: (e: React.DragEvent, entryPath: string) => void;
}

export function useDragOutDownload({
    sessionId,
    selectedPaths,
    entries,
    onError,
}: UseDragOutDownloadOptions): UseDragOutDownloadResult {
    const [isPreparing, setIsPreparing] = useState(false);
    const dragInProgressRef = useRef(false);

    const handleDragStart = useCallback(
        (e: React.DragEvent, entryPath: string) => {
            e.preventDefault();

            if (dragInProgressRef.current || isPreparing) return;

            const pathsToDownload = selectedPaths.has(entryPath)
                ? Array.from(selectedPaths)
                : [entryPath];

            const selectedEntries = entries.filter((e) =>
                pathsToDownload.includes(e.path),
            );

            if (selectedEntries.length === 0) return;

            dragInProgressRef.current = true;
            setIsPreparing(true);

            (async () => {
                let tempDir: string | null = null;
                try {
                    const result = await prepareDragDownload(
                        sessionId,
                        selectedEntries.map((e) => e.path),
                    );
                    tempDir = result.tempDir;

                    await startDrag(
                        { item: result.localPaths, icon: '' },
                        () => {
                            if (tempDir) {
                                cleanupDragTemp(tempDir).catch(() => {});
                            }
                            dragInProgressRef.current = false;
                            setIsPreparing(false);
                        },
                    );
                } catch (err) {
                    if (tempDir) {
                        cleanupDragTemp(tempDir).catch(() => {});
                    }
                    onError(
                        err instanceof Error
                            ? err.message
                            : 'Failed to prepare drag download',
                    );
                    dragInProgressRef.current = false;
                    setIsPreparing(false);
                }
            })();
        },
        [sessionId, selectedPaths, entries, isPreparing, onError],
    );

    return { isPreparing, handleDragStart };
}
