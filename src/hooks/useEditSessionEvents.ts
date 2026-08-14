import { useEffect } from 'react';
import { listen } from '@tauri-apps/api/event';
import { EVENT_NAMES } from '@/lib/events';
import type { EditStoppedEvent, EditSessionStartedEvent } from '@/types/events';
import { useEditSessionStore } from '@/stores/editSessionStore';

export function useEditSessionEvents(sessionId: string) {
    const setSessions = useEditSessionStore((s) => s.setSessions);
    const addSession = useEditSessionStore((s) => s.addSession);
    const removeSession = useEditSessionStore((s) => s.removeSession);

    useEffect(() => {
        const unlisteners: Promise<() => void>[] = [];

        unlisteners.push(
            listen<EditSessionStartedEvent>(
                EVENT_NAMES.EDIT_SESSION_STARTED,
                (e) => {
                    if (e.payload.sessionId !== sessionId) return;
                    addSession({
                        editId: e.payload.editId,
                        sessionId: e.payload.sessionId,
                        remotePath: e.payload.remotePath,
                        tempPath: e.payload.tempPath,
                        editorRunning: true,
                    });
                },
            ),
        );

        unlisteners.push(
            listen<EditStoppedEvent>(EVENT_NAMES.EDIT_STOPPED, (e) => {
                if (e.payload.sessionId !== sessionId) return;
                removeSession(e.payload.editId);
            }),
        );

        return () => {
            unlisteners.forEach((p) => p.then((un) => un()));
        };
    }, [sessionId, addSession, removeSession]);

    useEffect(() => {
        let cancelled = false;
        import('@/lib/ipc').then(({ listEditSessions }) => {
            if (cancelled) return;
            listEditSessions(sessionId)
                .then((sessions) => {
                    if (cancelled) return;
                    setSessions(sessions);
                })
                .catch((e) => {
                    console.error('Failed to list edit sessions:', e);
                });
        });
        return () => {
            cancelled = true;
        };
    }, [sessionId, setSessions]);
}
