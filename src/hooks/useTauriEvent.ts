import { useEffect, useRef } from 'react';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import type { EventName } from '@/lib/events';

export function useTauriEvent<T>(
    eventName: EventName,
    handler: (payload: T) => void,
): void {
    const handlerRef = useRef(handler);
    handlerRef.current = handler;

    useEffect(() => {
        let unlisten: UnlistenFn | undefined;
        let cancelled = false;

        listen<T>(eventName, (event) => {
            handlerRef.current(event.payload);
        }).then((unlistenFn) => {
            if (cancelled) {
                unlistenFn();
            } else {
                unlisten = unlistenFn;
            }
        });

        return () => {
            cancelled = true;
            unlisten?.();
        };
    }, [eventName]);
}
