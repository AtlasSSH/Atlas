import { useEffect, useRef, useState } from 'react';
import { getCurrentWebview } from '@tauri-apps/api/webview';

interface UseDragDropUploadOptions {
    dropZoneRef: React.RefObject<HTMLElement | null>;
    onDrop: (paths: string[]) => void;
    enabled?: boolean;
}

export function useDragDropUpload({
    dropZoneRef,
    onDrop,
    enabled = true,
}: UseDragDropUploadOptions) {
    const [isDragOver, setIsDragOver] = useState(false);
    const isDragOverRef = useRef(false);
    const onDropRef = useRef(onDrop);
    onDropRef.current = onDrop;

    useEffect(() => {
        if (!enabled) {
            isDragOverRef.current = false;
            setIsDragOver(false);
            return;
        }

        let cancelled = false;
        let unlisten: (() => void) | undefined;

        function setDragOver(value: boolean) {
            if (isDragOverRef.current !== value) {
                isDragOverRef.current = value;
                setIsDragOver(value);
            }
        }

        function isInsideDropZone(x: number, y: number): boolean {
            const el = dropZoneRef.current;
            if (!el) return false;
            const rect = el.getBoundingClientRect();
            const dpr = window.devicePixelRatio || 1;
            const cssX = x / dpr;
            const cssY = y / dpr;
            return (
                cssX >= rect.left &&
                cssX <= rect.right &&
                cssY >= rect.top &&
                cssY <= rect.bottom
            );
        }

        getCurrentWebview()
            .onDragDropEvent((event) => {
                if (cancelled) return;
                const p = event.payload;
                if (p.type === 'enter' || p.type === 'over') {
                    setDragOver(
                        isInsideDropZone(p.position.x, p.position.y),
                    );
                } else if (p.type === 'drop') {
                    setDragOver(false);
                    if (isInsideDropZone(p.position.x, p.position.y)) {
                        onDropRef.current(p.paths);
                    }
                } else if (p.type === 'leave') {
                    setDragOver(false);
                }
            })
            .then((un) => {
                if (cancelled) {
                    un();
                } else {
                    unlisten = un;
                }
            });

        return () => {
            cancelled = true;
            unlisten?.();
        };
    }, [enabled, dropZoneRef]);

    return { isDragOver };
}
