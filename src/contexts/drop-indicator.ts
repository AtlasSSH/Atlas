import { useSyncExternalStore } from 'react';
import type { DropIndicator } from '@/lib/tree';

type Listener = () => void;

let currentIndicator: DropIndicator | null = null;
const listeners = new Set<Listener>();

function emit() {
    for (const l of listeners) l();
}

function subscribe(listener: Listener): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
}

function getSnapshot(): DropIndicator | null {
    return currentIndicator;
}

export const dropIndicatorStore = {
    set(value: DropIndicator | null) {
        if (
            currentIndicator?.targetId === value?.targetId &&
            currentIndicator?.position === value?.position
        ) {
            return;
        }
        currentIndicator = value;
        emit();
    },
    clear() {
        if (currentIndicator === null) return;
        currentIndicator = null;
        emit();
    },
};

const emptyDropPos = null;

export function useDropIndicatorFor(
    targetId: string,
): DropIndicator['position'] | null {
    const indicator = useSyncExternalStore(subscribe, getSnapshot);
    return indicator?.targetId === targetId ? indicator.position : emptyDropPos;
}
