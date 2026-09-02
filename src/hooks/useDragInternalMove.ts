import { useEffect, useRef, useState } from 'react';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';

import { EVENT_NAMES, type SftpDragEndedItem } from '@/types/events';

interface PhysicalOffset {
    x: number;
    y: number;
}

interface UseDragInternalMoveOptions {
    sessionId: string;
    onInternalDrop: (items: SftpDragEndedItem[], targetFolder: string) => void;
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
    enabled = true,
}: UseDragInternalMoveOptions): UseDragInternalMoveResult {
    const [dropTargetPath, setDropTargetPath] = useState<string | null>(null);
    const dropTargetRef = useRef<string | null>(null);
    const onInternalDropRef = useRef(onInternalDrop);
    onInternalDropRef.current = onInternalDrop;

    useEffect(() => {
        if (!enabled) {
            dropTargetRef.current = null;
            setDropTargetPath(null);
            return;
        }

        let cancelled = false;
        let titlebarOffset: PhysicalOffset | null = null;

        async function computeTitlebarOffset() {
            const win = getCurrentWindow();
            const [inner, outer] = await Promise.all([
                win.innerPosition(),
                win.outerPosition(),
            ]);
            if (cancelled) return;
            titlebarOffset = {
                x: inner.x - outer.x,
                y: inner.y - outer.y,
            };
        }

        function screenToCss(
            x: number,
            y: number,
        ): { cssX: number; cssY: number } {
            const dpr = window.devicePixelRatio || 1;
            const ox = titlebarOffset?.x ?? 0;
            const oy = titlebarOffset?.y ?? 0;
            return {
                cssX: (x - ox) / dpr,
                cssY: (y - oy) / dpr,
            };
        }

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
            if (titlebarOffset === null) {
                computeTitlebarOffset();
                return;
            }
            const { cssX, cssY } = screenToCss(e.payload.x, e.payload.y);
            updateDropTarget(findFolderPathAtPoint(cssX, cssY));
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
                (titlebarOffset !== null
                    ? (() => {
                          const { cssX, cssY } = screenToCss(
                              e.payload.x,
                              e.payload.y,
                          );
                          return findFolderPathAtPoint(cssX, cssY);
                      })()
                    : null);

            updateDropTarget(null);

            if (e.payload.operation === 'none' && target) {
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
