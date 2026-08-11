import { useEffect } from 'react';
import { listen } from '@tauri-apps/api/event';
import { EVENT_NAMES } from '@/lib/events';
import type {
    TerminalDataEvent,
    TerminalExitEvent,
    ConnectionStateEvent,
    ConnectionErrorEvent,
    HostKeyRequiredEvent,
    HostKeyChangedEvent,
    PassphraseRequiredEvent,
    ReconnectAttemptEvent,
} from '@/types/events';
import { useConnectionStore } from '@/stores/connectionStore';
import { useTerminalStore } from '@/stores/terminalStore';

export function useTerminalEvents() {
    const updateSessionState = useConnectionStore((s) => s.updateSessionState);
    const setSessionError = useConnectionStore((s) => s.setSessionError);
    const appendData = useTerminalStore((s) => s.appendData);
    const setExited = useTerminalStore((s) => s.setExited);
    const setHostKeyRequest = useTerminalStore((s) => s.setHostKeyRequest);
    const setHostKeyChangedRequest = useTerminalStore(
        (s) => s.setHostKeyChangedRequest,
    );
    const setPassphraseRequest = useTerminalStore(
        (s) => s.setPassphraseRequest,
    );

    useEffect(() => {
        const unlisteners: Promise<() => void>[] = [];

        unlisteners.push(
            listen<TerminalDataEvent>(EVENT_NAMES.TERMINAL_DATA, (e) => {
                appendData(e.payload.sessionId, e.payload.data);
            }),
        );

        unlisteners.push(
            listen<TerminalExitEvent>(EVENT_NAMES.TERMINAL_EXIT, (e) => {
                setExited(e.payload.sessionId, e.payload.exitCode, e.payload.exitReason);
                updateSessionState(e.payload.sessionId, 'disconnected');
            }),
        );

        unlisteners.push(
            listen<ConnectionStateEvent>(
                EVENT_NAMES.CONNECTION_STATE,
                (e) => {
                    updateSessionState(e.payload.sessionId, e.payload.state);
                },
            ),
        );

        unlisteners.push(
            listen<ConnectionErrorEvent>(
                EVENT_NAMES.CONNECTION_ERROR,
                (e) => {
                    setSessionError(e.payload.sessionId, e.payload.error);
                },
            ),
        );

        unlisteners.push(
            listen<HostKeyRequiredEvent>(
                EVENT_NAMES.HOST_KEY_REQUIRED,
                (e) => {
                    setHostKeyRequest(e.payload);
                },
            ),
        );

        unlisteners.push(
            listen<HostKeyChangedEvent>(
                EVENT_NAMES.HOST_KEY_CHANGED,
                (e) => {
                    setHostKeyChangedRequest(e.payload);
                },
            ),
        );

        unlisteners.push(
            listen<PassphraseRequiredEvent>(
                EVENT_NAMES.PASSPHRASE_REQUIRED,
                (e) => {
                    setPassphraseRequest(e.payload);
                },
            ),
        );

        unlisteners.push(
            listen<ReconnectAttemptEvent>(
                EVENT_NAMES.RECONNECT_ATTEMPT,
                (e) => {
                    updateSessionState(e.payload.sessionId, 'reconnecting');
                },
            ),
        );

        return () => {
            unlisteners.forEach((p) => p.then((un) => un()));
        };
    }, [
        appendData,
        setExited,
        updateSessionState,
        setSessionError,
        setHostKeyRequest,
        setHostKeyChangedRequest,
        setPassphraseRequest,
    ]);
}
