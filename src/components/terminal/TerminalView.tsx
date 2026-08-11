import { useCallback, useEffect, useRef } from 'react';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { WebglAddon } from '@xterm/addon-webgl';
import { SearchAddon } from '@xterm/addon-search';
import '@xterm/xterm/css/xterm.css';
import { writeTerminal, resizeTerminal } from '@/lib/ipc';
import { useTerminalStore } from '@/stores/terminalStore';
import { useConnectionStore } from '@/stores/connectionStore';
import { useSettingsStore } from '@/stores/settingsStore';
import { useTabStore } from '@/stores/tabStore';
import { getTerminalTheme } from '@/lib/terminal-themes';
import { SessionExitOverlay } from '@/components/terminal/SessionExitOverlay';

interface TerminalViewProps {
    sessionId: string;
    isActive: boolean;
}

export function TerminalView({ sessionId, isActive }: TerminalViewProps) {
    const containerRef = useRef<HTMLDivElement>(null);
    const termRef = useRef<Terminal | null>(null);
    const fitRef = useRef<FitAddon | null>(null);
    const searchRef = useRef<SearchAddon | null>(null);
    const lastDataRef = useRef<string>('');
    const isActiveRef = useRef(isActive);
    isActiveRef.current = isActive;

    const buffer = useTerminalStore((s) => s.buffers[sessionId]);
    const resetSession = useTerminalStore((s) => s.resetSession);
    const session = useConnectionStore((s) => s.sessions[sessionId]);
    const reconnect = useConnectionStore((s) => s.reconnect);
    const shortcuts = useSettingsStore((s) => s.settings.shortcuts);

    const exitedRef = useRef(false);
    const reconnectKeyRef = useRef(shortcuts.reconnectKey);
    const closeTabKeyRef = useRef(shortcuts.closeTabKey);
    const isSshRef = useRef(session?.terminalType === 'ssh');
    const profileIdRef = useRef(session?.profileId ?? null);
    const isReconnectingRef = useRef(false);

    exitedRef.current = buffer?.exited ?? false;
    reconnectKeyRef.current = shortcuts.reconnectKey;
    closeTabKeyRef.current = shortcuts.closeTabKey;
    isSshRef.current = session?.terminalType === 'ssh';
    profileIdRef.current = session?.profileId ?? null;
    isReconnectingRef.current = session?.state === 'reconnecting';

    const handleReconnect = useCallback(async () => {
        const term = termRef.current;
        if (!term) return;
        const profileId = profileIdRef.current;
        if (!profileId) return;

        resetSession(sessionId);
        term.reset();
        lastDataRef.current = '';

        try {
            await reconnect(sessionId, profileId);
            void resizeTerminal(sessionId, term.cols, term.rows);
        } catch {
            // Error is shown via overlay (session state becomes 'failed')
        }
    }, [sessionId, reconnect, resetSession]);

    const handleCloseTab = useCallback(() => {
        const tab = useTabStore.getState().findTabBySessionId(sessionId);
        if (tab) {
            useTabStore.getState().closeTab(tab.id);
        }
    }, [sessionId]);

    useEffect(() => {
        if (!containerRef.current) return;

        lastDataRef.current = '';

        const term = new Terminal({
            fontFamily: 'Geist Mono Variable, JetBrains Mono, monospace',
            fontSize: 14,
            cursorBlink: true,
            scrollback: 10000,
            allowProposedApi: true,
            theme: getTerminalTheme(),
        });

        const fit = new FitAddon();
        const search = new SearchAddon();

        term.loadAddon(fit);
        term.loadAddon(search);

        term.open(containerRef.current);

        try {
            term.loadAddon(new WebglAddon());
        } catch {
            // WebGL not available, fall back to canvas renderer
        }

        const doInitialFit = () => {
            fit.fit();
            if (isActiveRef.current) term.focus();
        };

        if (document.fonts?.ready) {
            document.fonts.ready.then(doInitialFit);
        } else {
            doInitialFit();
        }

        termRef.current = term;
        fitRef.current = fit;
        searchRef.current = search;

        term.attachCustomKeyEventHandler((event) => {
            if (event.type !== 'keydown') return true;
            if (!exitedRef.current) return true;

            const key = event.key.toLowerCase();

            if (
                key === reconnectKeyRef.current &&
                isSshRef.current &&
                profileIdRef.current &&
                !isReconnectingRef.current
            ) {
                void handleReconnect();
                return false;
            }

            if (key === closeTabKeyRef.current) {
                handleCloseTab();
                return false;
            }

            return false;
        });

        const onDataDisposable = term.onData((data) => {
            void writeTerminal(sessionId, data);
        });

        const onResizeDisposable = term.onResize(({ cols, rows }) => {
            void resizeTerminal(sessionId, cols, rows);
        });

        const resizeObserver = new ResizeObserver(() => {
            if (containerRef.current?.offsetParent !== null) {
                fit.fit();
            }
        });
        resizeObserver.observe(containerRef.current);

        let fontReadyDone = false;
        if (document.fonts?.ready) {
            document.fonts.ready.then(() => {
                if (fontReadyDone) return;
                fontReadyDone = true;
                fit.fit();
            });
        }

        const handleClick = () => term.focus();
        containerRef.current.addEventListener('click', handleClick);

        return () => {
            fontReadyDone = true;
            onDataDisposable.dispose();
            onResizeDisposable.dispose();
            resizeObserver.disconnect();
            if (containerRef.current) {
                containerRef.current.removeEventListener('click', handleClick);
            }
            term.dispose();
            termRef.current = null;
            fitRef.current = null;
            searchRef.current = null;
        };
    }, [sessionId, handleReconnect, handleCloseTab]);

    // Re-fit and focus when this terminal becomes active
    useEffect(() => {
        if (!isActive) return;
        const term = termRef.current;
        const fit = fitRef.current;
        if (!term || !fit) return;
        requestAnimationFrame(() => {
            fit.fit();
            term.focus();
        });
    }, [isActive]);

    // Update terminal theme when app theme changes
    useEffect(() => {
        const observer = new MutationObserver(() => {
            const term = termRef.current;
            if (term) {
                term.options.theme = getTerminalTheme();
            }
        });
        observer.observe(document.documentElement, {
            attributes: true,
            attributeFilter: ['class'],
        });
        return () => observer.disconnect();
    }, []);

    // Write accumulated buffer data to terminal
    useEffect(() => {
        const term = termRef.current;
        if (!term || !buffer) return;

        const newData = buffer.data;
        if (newData.length > lastDataRef.current.length) {
            const chunk = newData.slice(lastDataRef.current.length);
            term.write(chunk);
            lastDataRef.current = newData;
        }
    }, [buffer]);

    return (
        <div className="relative h-full w-full overflow-hidden">
            <div ref={containerRef} className="h-full w-full overflow-hidden" />
            {buffer?.exited && (
                <SessionExitOverlay
                    sessionId={sessionId}
                    exitCode={buffer.exitCode ?? -1}
                    exitReason={buffer.exitReason ?? 'exit'}
                    reconnectKey={shortcuts.reconnectKey}
                    closeTabKey={shortcuts.closeTabKey}
                    onReconnect={handleReconnect}
                    onCloseTab={handleCloseTab}
                />
            )}
        </div>
    );
}
