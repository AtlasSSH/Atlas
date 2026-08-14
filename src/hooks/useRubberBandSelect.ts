import { useCallback, useRef, useState, useEffect } from 'react';
import type { RefObject } from 'react';

const DRAG_THRESHOLD = 3;

interface Rect {
    left: number;
    top: number;
    width: number;
    height: number;
}

interface RubberBandState {
    isDragging: boolean;
    rect: Rect | null;
    onMouseDown: (e: React.MouseEvent) => void;
}

export function useRubberBandSelect(
    containerRef: RefObject<HTMLDivElement | null>,
    onSelect: (paths: Set<string>, additive: boolean) => void,
): RubberBandState {
    const [isDragging, setIsDragging] = useState(false);
    const [rect, setRect] = useState<Rect | null>(null);

    const originRef = useRef<{ x: number; y: number } | null>(null);
    const additiveRef = useRef(false);
    const movedRef = useRef(false);

    const computeSelection = useCallback(() => {
        const container = containerRef.current;
        if (!container || !originRef.current) return;

        const containerRect = container.getBoundingClientRect();
        const scrollLeft = container.scrollLeft;
        const scrollTop = container.scrollTop;

        const origin = originRef.current;
        const currentX = lastMouseRef.current.x;
        const currentY = lastMouseRef.current.y;

        const left = Math.min(origin.x, currentX);
        const top = Math.min(origin.y, currentY);
        const width = Math.abs(currentX - origin.x);
        const height = Math.abs(currentY - origin.y);

        setRect({ left, top, width, height });

        const selLeft = left + containerRect.left - scrollLeft;
        const selTop = top + containerRect.top - scrollTop;
        const selRight = selLeft + width;
        const selBottom = selTop + height;

        const rows =
            container.querySelectorAll<HTMLElement>('[data-row-index]');
        const paths = new Set<string>();
        rows.forEach((row) => {
            const rowRect = row.getBoundingClientRect();
            const intersects =
                rowRect.left < selRight &&
                rowRect.right > selLeft &&
                rowRect.top < selBottom &&
                rowRect.bottom > selTop;
            if (intersects) {
                const path = row.getAttribute('data-row-path');
                if (path) paths.add(path);
            }
        });

        onSelect(paths, additiveRef.current);
    }, [containerRef, onSelect]);

    const lastMouseRef = useRef({ x: 0, y: 0 });

    const handleMouseMove = useCallback(
        (e: MouseEvent) => {
            const container = containerRef.current;
            if (!container || !originRef.current) return;

            const containerRect = container.getBoundingClientRect();
            const x = e.clientX - containerRect.left + container.scrollLeft;
            const y = e.clientY - containerRect.top + container.scrollTop;

            lastMouseRef.current = { x, y };

            if (!movedRef.current) {
                const dx = Math.abs(x - originRef.current.x);
                const dy = Math.abs(y - originRef.current.y);
                if (dx < DRAG_THRESHOLD && dy < DRAG_THRESHOLD) return;
                movedRef.current = true;
                setIsDragging(true);
            }

            computeSelection();
        },
        [containerRef, computeSelection],
    );

    const handleMouseUp = useCallback(() => {
        originRef.current = null;
        movedRef.current = false;
        setIsDragging(false);
        setRect(null);
        window.removeEventListener('mousemove', handleMouseMove);
        window.removeEventListener('mouseup', handleMouseUp);
    }, [handleMouseMove]);

    const onMouseDown = useCallback(
        (e: React.MouseEvent) => {
            const target = e.target as HTMLElement;
            if (target.closest('tr')) return;
            if (target.closest('[data-resize-handle]')) return;

            const container = containerRef.current;
            if (!container) return;

            const containerRect = container.getBoundingClientRect();
            const x = e.clientX - containerRect.left + container.scrollLeft;
            const y = e.clientY - containerRect.top + container.scrollTop;

            originRef.current = { x, y };
            lastMouseRef.current = { x, y };
            additiveRef.current = e.ctrlKey || e.metaKey;
            movedRef.current = false;

            window.addEventListener('mousemove', handleMouseMove);
            window.addEventListener('mouseup', handleMouseUp);
        },
        [containerRef, handleMouseMove, handleMouseUp],
    );

    useEffect(() => {
        return () => {
            window.removeEventListener('mousemove', handleMouseMove);
            window.removeEventListener('mouseup', handleMouseUp);
        };
    }, [handleMouseMove, handleMouseUp]);

    return { isDragging, rect, onMouseDown };
}
