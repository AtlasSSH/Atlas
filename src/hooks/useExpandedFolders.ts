import { useState, useCallback } from 'react';

const STORAGE_KEY = 'klyra:expanded-folders:v1';

function loadExpanded(): Set<string> | null {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return null;
        const ids = JSON.parse(raw) as string[];
        return new Set(ids);
    } catch {
        return null;
    }
}

function saveExpanded(ids: string[]) {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(ids));
    } catch {
        // ignore storage errors (incognito, quota, etc.)
    }
}

export function useExpandedFolders(folderIds: string[]) {
    const [expanded, setExpanded] = useState<Set<string>>(() => {
        const stored = loadExpanded();
        if (stored) return stored;
        return new Set(folderIds);
    });

    const toggle = useCallback((id: string) => {
        setExpanded((prev) => {
            const next = new Set(prev);
            if (next.has(id)) {
                next.delete(id);
            } else {
                next.add(id);
            }
            saveExpanded([...next]);
            return next;
        });
    }, []);

    const isExpanded = useCallback(
        (id: string) => expanded.has(id),
        [expanded],
    );

    return { expanded, toggle, isExpanded };
}
