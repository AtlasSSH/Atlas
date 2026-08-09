import { useState, useCallback, useEffect } from 'react';
import type { VisibleItem } from '@/lib/tree';

interface UseTreeKeyboardNavOptions {
    onConnect: (profileId: string) => void;
    onToggle: (folderId: string) => void;
}

export function useTreeKeyboardNav(
    items: VisibleItem[],
    { onConnect, onToggle }: UseTreeKeyboardNavOptions,
) {
    const [focusedIndex, setFocusedIndex] = useState(-1);

    useEffect(() => {
        if (focusedIndex >= items.length) {
            setFocusedIndex(items.length - 1);
        }
    }, [items.length, focusedIndex]);

    const handleKeyDown = useCallback(
        (e: React.KeyboardEvent) => {
            if (items.length === 0) return;

            const current = focusedIndex >= 0 ? focusedIndex : -1;

            switch (e.key) {
                case 'ArrowDown': {
                    e.preventDefault();
                    setFocusedIndex(Math.min(current + 1, items.length - 1));
                    break;
                }
                case 'ArrowUp': {
                    e.preventDefault();
                    setFocusedIndex(Math.max(current - 1, 0));
                    break;
                }
                case 'Enter': {
                    e.preventDefault();
                    if (current >= 0 && current < items.length) {
                        const item = items[current];
                        if (item.type === 'profile' && item.profile) {
                            onConnect(item.profile.id);
                        } else if (item.type === 'folder') {
                            onToggle(item.id);
                        }
                    }
                    break;
                }
                case ' ': {
                    e.preventDefault();
                    if (current >= 0 && current < items.length) {
                        const item = items[current];
                        if (item.type === 'folder') {
                            onToggle(item.id);
                        }
                    }
                    break;
                }
                case 'ArrowRight': {
                    e.preventDefault();
                    if (current >= 0 && current < items.length) {
                        const item = items[current];
                        if (item.type === 'folder') {
                            onToggle(item.id);
                        }
                    }
                    break;
                }
                case 'ArrowLeft': {
                    e.preventDefault();
                    if (current >= 0 && current < items.length) {
                        const item = items[current];
                        if (item.type === 'folder') {
                            onToggle(item.id);
                        }
                    }
                    break;
                }
            }
        },
        [items, focusedIndex, onConnect, onToggle],
    );

    const focusedId =
        focusedIndex >= 0 && focusedIndex < items.length
            ? items[focusedIndex].id
            : null;

    return { focusedId, setFocusedIndex, handleKeyDown };
}
