import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { WebglAddon } from '@xterm/addon-webgl';
import { SearchAddon } from '@xterm/addon-search';
import { Channel } from '@tauri-apps/api/core';
import '@xterm/xterm/css/xterm.css';
import {
    writeTerminal,
    resizeTerminal,
    registerTerminalChannel,
    unregisterTerminalChannel,
} from '@/lib/ipc';
import { readText, writeText } from '@tauri-apps/plugin-clipboard-manager';
import { useTerminalStore } from '@/stores/terminalStore';
import { useConnectionStore } from '@/stores/connectionStore';
import { useSettingsStore } from '@/stores/settingsStore';
import { useTabStore } from '@/stores/tabStore';
import { getTerminalTheme } from '@/lib/terminal-themes';
import { SessionExitOverlay } from '@/components/terminal/SessionExitOverlay';
import { TerminalSearchBar } from '@/components/terminal/TerminalSearchBar';
import { Spinner } from '@/components/ui/spinner';
import { Button } from '@/components/ui/button';
import { AlertCircle, XIcon } from 'lucide-react';

interface TerminalViewProps {
    sessionId: string;
    isActive: boolean;
}

export function TerminalView({ sessionId, isActive }: TerminalViewProps) {
    const containerRef = useRef<HTMLDivElement>(null);
    const termRef = useRef<Terminal | null>(null);
    const fitRef = useRef<FitAddon | null>(null);
    const searchRef = useRef<SearchAddon | null>(null);
    const isActiveRef = useRef(isActive);
    isActiveRef.current = isActive;

    const [searchVisible, setSearchVisible] = useState(false);
    const [searchMatchInfo, setSearchMatchInfo] = useState<{
        resultIndex: number;
        resultCount: number;
    } | null>(null);
    const searchQueryRef = useRef('');
    const searchOptsRef = useRef({ caseSensitive: false, regex: false });

    const buffer = useTerminalStore((s) => s.buffers[sessionId]);
    const promptOpen = useTerminalStore(
        (s) =>
            s.passphraseRequests.length > 0 ||
            s.hostKeyRequests.length > 0 ||
            s.hostKeyChangedRequests.length > 0,
    );
    const promptOpenRef = useRef(promptOpen);
    promptOpenRef.current = promptOpen;
    const resetSession = useTerminalStore((s) => s.resetSession);
    const session = useConnectionStore((s) => s.sessions[sessionId]);
    const reconnect = useConnectionStore((s) => s.reconnect);
    const shortcuts = useSettingsStore((s) => s.settings.shortcuts);
    const terminalSettings = useSettingsStore((s) => s.settings.terminal);

    const effectiveSettings = useMemo(
        () => ({
            fontFamily:
                session?.terminalPrefs?.fontFamily ??
                terminalSettings.fontFamily,
            fontSize:
                session?.terminalPrefs?.fontSize ?? terminalSettings.fontSize,
            cursorStyle: terminalSettings.cursorStyle,
            cursorBlink: terminalSettings.cursorBlink,
            scrollback: terminalSettings.scrollback,
            webglRendering: terminalSettings.webglRendering,
            copyOnSelect: terminalSettings.copyOnSelect,
        }),
        [
            session?.terminalPrefs?.fontFamily,
            session?.terminalPrefs?.fontSize,
            terminalSettings.fontFamily,
            terminalSettings.fontSize,
            terminalSettings.cursorStyle,
            terminalSettings.cursorBlink,
            terminalSettings.scrollback,
            terminalSettings.webglRendering,
            terminalSettings.copyOnSelect,
        ],
    );

    const handleReconnect = useCallback(async () => {
        const term = termRef.current;
        if (!term) return;
        const profileId = session?.profileId ?? null;
        if (!profileId) return;
        if (session?.state === 'reconnecting') return;

        resetSession(sessionId);
        term.reset();

        try {
            await reconnect(sessionId, profileId);
            void resizeTerminal(sessionId, term.cols, term.rows).catch(
                () => {},
            );
        } catch {
            // Error is shown via overlay (session state becomes 'failed')
        }
    }, [
        sessionId,
        reconnect,
        resetSession,
        session?.profileId,
        session?.state,
    ]);

    const handleCloseTab = useCallback(() => {
        const tab = useTabStore.getState().findTabBySessionId(sessionId);
        if (tab) {
            useTabStore.getState().closeTab(tab.id);
        }
    }, [sessionId]);

    useEffect(() => {
        if (!containerRef.current) return;
        if (session?.state !== 'connected') return;

        const term = new Terminal({
            fontFamily: effectiveSettings.fontFamily,
            fontSize: effectiveSettings.fontSize,
            cursorStyle: effectiveSettings.cursorStyle as
                'block' | 'bar' | 'underline',
            cursorBlink: effectiveSettings.cursorBlink,
            scrollback: effectiveSettings.scrollback,
            allowProposedApi: true,
            theme: getTerminalTheme(),
        });

        const fit = new FitAddon();
        const search = new SearchAddon();

        term.loadAddon(fit);
        term.loadAddon(search);

        term.open(containerRef.current);

        const doInitialFit = () => {
            fit.fit();
            if (effectiveSettings.webglRendering) {
                try {
                    term.loadAddon(new WebglAddon());
                } catch {
                    // WebGL not available, fall back to canvas renderer
                }
            }
            if (isActiveRef.current && !promptOpenRef.current) term.focus();
        };

        if (document.fonts?.ready) {
            document.fonts.ready.then(doInitialFit);
        } else {
            doInitialFit();
        }

        termRef.current = term;
        fitRef.current = fit;
        searchRef.current = search;

        const onDataDisposable = term.onData((data) => {
            void writeTerminal(sessionId, data).catch(() => {});
        });

        const onResizeDisposable = term.onResize(({ cols, rows }) => {
            const proposed = fit.proposeDimensions();
            if (
                proposed &&
                (proposed.cols !== cols || proposed.rows !== rows)
            ) {
                requestAnimationFrame(() => fit.fit());
                return;
            }
            void resizeTerminal(sessionId, cols, rows).catch(() => {});
        });

        const onSelectionChangeDisposable = effectiveSettings.copyOnSelect
            ? term.onSelectionChange(() => {
                  const sel = term.getSelection();
                  if (sel) {
                      void writeText(sel);
                      term.clearSelection();
                  }
              })
            : { dispose: () => {} };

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

        let flushed = false;
        const pendingChunks: string[] = [];

        const dataChannel = new Channel<string>();
        dataChannel.onmessage = (data: string) => {
            if (flushed) {
                term.write(data);
            } else {
                pendingChunks.push(data);
            }
        };

        void registerTerminalChannel(sessionId, dataChannel)
            .then((scrollback) => {
                if (scrollback) term.write(scrollback);
                for (const chunk of pendingChunks) term.write(chunk);
                flushed = true;
            })
            .catch(() => {});

        const handleClick = () => term.focus();
        containerRef.current.addEventListener('click', handleClick);

        const handleContextMenu = (e: MouseEvent) => {
            e.preventDefault();
            const sel = term.getSelection();
            if (sel) {
                void writeText(sel);
                term.clearSelection();
            } else {
                void readText()
                    .then((text) => {
                        if (text)
                            void writeTerminal(sessionId, text).catch(() => {});
                    })
                    .catch(() => {});
            }
        };
        containerRef.current.addEventListener('contextmenu', handleContextMenu);

        return () => {
            flushed = true;
            void unregisterTerminalChannel(sessionId).catch(() => {});
            fontReadyDone = true;
            onDataDisposable.dispose();
            onResizeDisposable.dispose();
            onSelectionChangeDisposable.dispose();
            resizeObserver.disconnect();
            if (containerRef.current) {
                containerRef.current.removeEventListener('click', handleClick);
                containerRef.current.removeEventListener(
                    'contextmenu',
                    handleContextMenu,
                );
            }
            term.dispose();
            termRef.current = null;
            fitRef.current = null;
            searchRef.current = null;
        };
    }, [
        sessionId,
        effectiveSettings.fontFamily,
        effectiveSettings.fontSize,
        effectiveSettings.cursorStyle,
        effectiveSettings.cursorBlink,
        effectiveSettings.scrollback,
        effectiveSettings.webglRendering,
        effectiveSettings.copyOnSelect,
    ]);

    // Re-fit and focus when this terminal becomes active
    useEffect(() => {
        if (!isActive) return;
        const term = termRef.current;
        const fit = fitRef.current;
        if (!term || !fit) return;
        requestAnimationFrame(() => {
            fit.fit();
            void resizeTerminal(sessionId, term.cols, term.rows).catch(
                () => {},
            );
            if (!buffer?.exited && !promptOpenRef.current) term.focus();
        });
    }, [isActive, buffer?.exited, promptOpen]);

    // Blur terminal when session exits so keyboard shortcuts reach the window handler
    useEffect(() => {
        if (!buffer?.exited) return;
        termRef.current?.blur();
    }, [buffer?.exited]);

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

    // Live-update terminal options when settings change (without re-creating terminal)
    useEffect(() => {
        const term = termRef.current;
        const fit = fitRef.current;
        if (!term) return;
        term.options.fontFamily = effectiveSettings.fontFamily;
        term.options.fontSize = effectiveSettings.fontSize;
        term.options.cursorStyle = effectiveSettings.cursorStyle as
            'block' | 'bar' | 'underline';
        term.options.cursorBlink = effectiveSettings.cursorBlink;
        term.options.scrollback = effectiveSettings.scrollback;
        if (fit) fit.fit();
    }, [
        effectiveSettings.fontFamily,
        effectiveSettings.fontSize,
        effectiveSettings.cursorStyle,
        effectiveSettings.cursorBlink,
        effectiveSettings.scrollback,
    ]);

    // Write accumulated buffer data to terminal — handled via Channel API in terminal creation effect

    // Global keyboard shortcuts for exited sessions (works without xterm focus)
    useEffect(() => {
        if (!buffer?.exited || !isActive) return;

        const handler = (e: KeyboardEvent) => {
            const key = e.key.toLowerCase();

            if (
                key === shortcuts.reconnectKey &&
                session?.terminalType === 'ssh' &&
                session?.profileId &&
                session?.state !== 'reconnecting'
            ) {
                e.preventDefault();
                void handleReconnect();
            } else if (key === shortcuts.closeTabKey) {
                e.preventDefault();
                handleCloseTab();
            }
        };

        window.addEventListener('keydown', handler);
        return () => window.removeEventListener('keydown', handler);
    }, [
        buffer?.exited,
        isActive,
        shortcuts.reconnectKey,
        shortcuts.closeTabKey,
        session?.terminalType,
        session?.profileId,
        session?.state,
        handleReconnect,
        handleCloseTab,
    ]);

    // Ctrl+Shift+F to toggle search bar (only when terminal is active and not exited)
    useEffect(() => {
        if (!isActive || buffer?.exited) return;

        const handler = (e: KeyboardEvent) => {
            if (
                e.ctrlKey &&
                e.shiftKey &&
                e.key.toLowerCase() === shortcuts.searchKey
            ) {
                e.preventDefault();
                setSearchVisible((v) => !v);
            }
        };

        window.addEventListener('keydown', handler);
        return () => window.removeEventListener('keydown', handler);
    }, [isActive, buffer?.exited, shortcuts.searchKey]);

    // Wire SearchAddon onDidChangeResults event
    useEffect(() => {
        const search = searchRef.current;
        if (!search || !searchVisible) return;

        const disposable = search.onDidChangeResults?.((result) => {
            if (result) {
                setSearchMatchInfo({
                    resultIndex: result.resultIndex,
                    resultCount: result.resultCount,
                });
            } else {
                setSearchMatchInfo(null);
            }
        });

        return () => {
            disposable?.dispose();
        };
    }, [searchVisible]);

    const handleSearch = useCallback(
        (query: string, opts: { caseSensitive: boolean; regex: boolean }) => {
            searchQueryRef.current = query;
            searchOptsRef.current = opts;
            const search = searchRef.current;
            if (!search || !query) {
                setSearchMatchInfo(null);
                return;
            }
            search.findNext(query, {
                caseSensitive: opts.caseSensitive,
                regex: opts.regex,
                decorations: {
                    activeMatchColorOverviewRuler: '#f38ba8',
                    matchOverviewRuler: '#585b70',
                },
            });
        },
        [],
    );

    const handleSearchNext = useCallback(() => {
        const search = searchRef.current;
        if (!search || !searchQueryRef.current) return;
        search.findNext(searchQueryRef.current, {
            caseSensitive: searchOptsRef.current.caseSensitive,
            regex: searchOptsRef.current.regex,
            decorations: {
                activeMatchColorOverviewRuler: '#f38ba8',
                matchOverviewRuler: '#585b70',
            },
        });
    }, []);

    const handleSearchPrevious = useCallback(() => {
        const search = searchRef.current;
        if (!search || !searchQueryRef.current) return;
        search.findPrevious(searchQueryRef.current, {
            caseSensitive: searchOptsRef.current.caseSensitive,
            regex: searchOptsRef.current.regex,
            decorations: {
                activeMatchColorOverviewRuler: '#f38ba8',
                matchOverviewRuler: '#585b70',
            },
        });
    }, []);

    const handleSearchClose = useCallback(() => {
        searchRef.current?.clearDecorations();
        setSearchVisible(false);
        setSearchMatchInfo(null);
        termRef.current?.focus();
    }, []);

    const isPreConnected =
        session?.state === 'connecting' ||
        session?.state === 'authenticating' ||
        session?.state === 'host_key_verification';
    const isFailed = session?.state === 'failed';
    const showOverlay = (isPreConnected || isFailed) && !buffer?.exited;

    const connectingLabel =
        session?.state === 'authenticating'
            ? 'Authenticating...'
            : session?.state === 'host_key_verification'
              ? 'Verifying host key...'
              : 'Connecting...';

    return (
        <div className='relative h-full w-full overflow-hidden'>
            <div ref={containerRef} className='h-full w-full overflow-hidden' />
            {searchVisible && (
                <TerminalSearchBar
                    onSearch={handleSearch}
                    onNext={handleSearchNext}
                    onPrevious={handleSearchPrevious}
                    onClose={handleSearchClose}
                    matchInfo={searchMatchInfo}
                />
            )}
            {showOverlay && (
                <div className='bg-background/80 absolute inset-0 flex flex-col items-center justify-center gap-3 backdrop-blur-sm'>
                    {isPreConnected ? (
                        <>
                            <Spinner className='size-6' />
                            <span className='text-muted-foreground text-sm'>
                                {connectingLabel}
                            </span>
                        </>
                    ) : (
                        <>
                            <AlertCircle className='text-destructive size-6' />
                            <span className='text-destructive max-w-xs px-4 text-center text-sm'>
                                {session?.error ?? 'Connection failed'}
                            </span>
                            <Button
                                variant='outline'
                                size='sm'
                                onClick={handleCloseTab}
                            >
                                <XIcon className='size-4' />
                                Close Tab
                            </Button>
                        </>
                    )}
                </div>
            )}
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
