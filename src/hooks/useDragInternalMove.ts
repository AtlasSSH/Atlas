import { useEffect, useRef, useState } from 'react';
import { listen } from '@tauri-apps/api/event';

import { EVENT_NAMES, type SftpDragEndedItem } from '@/types/events';

interface UseDragInternalMoveOptions {
    sessionId: string;
    onInternalDrop: (items: SftpDragEndedItem[], targetFolder: string) => void;
    onDragEnd?: () => void;
    enabled?: boolean;
}

interface UseDragInternalMoveResult {
    dropTargetPath: string | null;
}

function findFolderPathAtPoint(cssX: number, cssY: number): string | null {
    const el = document.elementFromPoint(cssX, cssY);
    if (!el) return null;
    let node: HTMLElement | null = el as HTMLElement;
    while (node) {
        const folderPath = node.getAttribute('data-folder-path');
        if (folderPath) return folderPath;
        node = node.parentElement;
    }
    return null;
}

export function useDragInternalMove({
    sessionId,
    onInternalDrop,
    onDragEnd,
    enabled = true,
}: UseDragInternalMoveOptions): UseDragInternalMoveResult {
    const [dropTargetPath, setDropTargetPath] = useState<string | null>(null);
    const dropTargetRef = useRef<string | null>(null);
    const onInternalDropRef = useRef(onInternalDrop);
    onInternalDropRef.current = onInternalDrop;
    const onDragEndRef = useRef(onDragEnd);
    onDragEndRef.current = onDragEnd;

    useEffect(() => {
        if (!enabled) {
            dropTargetRef.current = null;
            setDropTargetPath(null);
            return;
        }

        let cancelled = false;

        function updateDropTarget(folderPath: string | null) {
            if (dropTargetRef.current !== folderPath) {
                dropTargetRef.current = folderPath;
                setDropTargetPath(folderPath);
            }
        }

        const unlistenMoved = listen<{
            sessionId: string;
            x: number;
            y: number;
        }>(EVENT_NAMES.SFTP_DRAG_MOVED, (e) => {
            if (cancelled) return;
            if (e.payload.sessionId !== sessionId) return;
            updateDropTarget(findFolderPathAtPoint(e.payload.x, e.payload.y));
        });

        const unlistenEnded = listen<{
            sessionId: string;
            operation: string;
            x: number;
            y: number;
            items: SftpDragEndedItem[];
        }>(EVENT_NAMES.SFTP_DRAG_ENDED, (e) => {
            if (cancelled) return;
            if (e.payload.sessionId !== sessionId) return;

            const target =
                dropTargetRef.current ??
                findFolderPathAtPoint(e.payload.x, e.payload.y);

            updateDropTarget(null);
            onDragEndRef.current?.();

            if (target) {
                onInternalDropRef.current(e.payload.items, target);
            }
        });

        return () => {
            cancelled = true;
            unlistenMoved.then((un) => un());
            unlistenEnded.then((un) => un());
        };
    }, [enabled, sessionId]);

    return { dropTargetPath };
}
