import { useEffect, useRef, useState } from 'react';
import { getCurrentWebview } from '@tauri-apps/api/webview';
import { getCurrentWindow } from '@tauri-apps/api/window';

interface UseDragDropUploadOptions {
    dropZoneRef: React.RefObject<HTMLElement | null>;
    onDrop: (paths: string[]) => void;
    enabled?: boolean;
}

interface PhysicalOffset {
    x: number;
    y: number;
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
        let titlebarOffset: PhysicalOffset | null = null;

        function setDragOver(value: boolean) {
            if (isDragOverRef.current !== value) {
                isDragOverRef.current = value;
                setIsDragOver(value);
            }
        }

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

        function isInsideDropZone(x: number, y: number): boolean {
            const el = dropZoneRef.current;
            if (!el) return false;
            const rect = el.getBoundingClientRect();
            const dpr = window.devicePixelRatio || 1;
            const ox = titlebarOffset?.x ?? 0;
            const oy = titlebarOffset?.y ?? 0;
            const cssX = (x - ox) / dpr;
            const cssY = (y - oy) / dpr;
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
                if (p.type === 'enter') {
                    if (titlebarOffset === null) {
                        computeTitlebarOffset();
                    }
                    if (titlebarOffset === null) {
                        setDragOver(true);
                    } else {
                        setDragOver(
                            isInsideDropZone(p.position.x, p.position.y),
                        );
                    }
                } else if (p.type === 'over') {
                    if (titlebarOffset === null) {
                        setDragOver(true);
                    } else {
                        setDragOver(
                            isInsideDropZone(p.position.x, p.position.y),
                        );
                    }
                } else if (p.type === 'drop') {
                    setDragOver(false);
                    if (isInsideDropZone(p.position.x, p.position.y)) {
                        onDropRef.current(p.paths);
                    } else if (p.paths.length > 0) {
                        onDropRef.current(p.paths);
                    }
                } else if (p.type === 'leave') {
                    setDragOver(false);
                    titlebarOffset = null;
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
