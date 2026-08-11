import { useCallback, useRef, useState } from 'react';
import type { ColumnWidths } from '@/types/domain';

type ColumnKey = keyof ColumnWidths;

const MIN_WIDTH = 40;

const COLUMN_ORDER: ColumnKey[] = ['name', 'size', 'modified', 'permissions'];

function toWidthsRecord(
    cw: ColumnWidths | null,
): Record<ColumnKey, number | null> {
    return {
        name: cw?.name ?? null,
        size: cw?.size ?? null,
        modified: cw?.modified ?? null,
        permissions: cw?.permissions ?? null,
    };
}

function toColumnWidths(
    widths: Record<ColumnKey, number | null>,
): ColumnWidths {
    return {
        name: widths.name,
        size: widths.size,
        modified: widths.modified,
        permissions: widths.permissions,
    };
}

export function useColumnResize(
    initialWidths: ColumnWidths | null,
    onWidthsChange: (widths: ColumnWidths) => void,
) {
    const [widths, setWidths] = useState<Record<ColumnKey, number | null>>(() =>
        toWidthsRecord(initialWidths),
    );

    const dragStartX = useRef(0);
    const dragStartWidth = useRef(0);
    const dragColumn = useRef<ColumnKey | null>(null);

    const handleMouseMove = useCallback((e: MouseEvent) => {
        if (!dragColumn.current) return;
        const delta = e.clientX - dragStartX.current;
        const newWidth = Math.max(
            MIN_WIDTH,
            Math.round(dragStartWidth.current + delta),
        );
        setWidths((prev) => {
            if (prev[dragColumn.current!] === newWidth) return prev;
            return { ...prev, [dragColumn.current!]: newWidth };
        });
    }, []);

    const handleMouseUp = useCallback(() => {
        dragColumn.current = null;
        document.removeEventListener('mousemove', handleMouseMove);
        document.removeEventListener('mouseup', handleMouseUp);
        document.body.style.cursor = '';
        document.body.style.userSelect = '';
        setWidths((prev) => {
            onWidthsChange(toColumnWidths(prev));
            return prev;
        });
    }, [handleMouseMove, onWidthsChange]);

    const handleMouseDown = useCallback(
        (columnKey: ColumnKey, e: React.MouseEvent) => {
            e.preventDefault();
            e.stopPropagation();

            const th = (e.currentTarget as HTMLElement).parentElement;

            // Ensure all widths are set (not null) so table-layout: fixed works properly
            setWidths((prev) => {
                const resolved = { ...prev };
                for (const key of COLUMN_ORDER) {
                    if (resolved[key] === null) {
                        const idx = COLUMN_ORDER.indexOf(key);
                        const thEl = th?.parentElement?.children[idx] as
                            HTMLElement | undefined;
                        resolved[key] = thEl
                            ? Math.round(thEl.getBoundingClientRect().width)
                            : 100;
                    }
                }
                dragStartWidth.current = resolved[columnKey] ?? 100;
                return resolved;
            });

            dragStartX.current = e.clientX;
            dragColumn.current = columnKey;
            document.body.style.cursor = 'col-resize';
            document.body.style.userSelect = 'none';
            document.addEventListener('mousemove', handleMouseMove);
            document.addEventListener('mouseup', handleMouseUp);
        },
        [handleMouseMove, handleMouseUp],
    );

    const handleDoubleClick = useCallback(
        (columnKey: ColumnKey) => {
            setWidths((prev) => {
                const next = { ...prev, [columnKey]: null };
                onWidthsChange(toColumnWidths(next));
                return next;
            });
        },
        [onWidthsChange],
    );

    return { widths, handleMouseDown, handleDoubleClick };
}
