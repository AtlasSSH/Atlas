import { useEffect, useRef } from 'react';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { WebglAddon } from '@xterm/addon-webgl';
import { SearchAddon } from '@xterm/addon-search';
import '@xterm/xterm/css/xterm.css';
import { writeTerminal, resizeTerminal } from '@/lib/ipc';
import { useTerminalStore } from '@/stores/terminalStore';
import { getTerminalTheme } from '@/lib/terminal-themes';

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

        try {
            term.loadAddon(new WebglAddon());
        } catch {
            // WebGL not available, fall back to canvas renderer
        }

        term.open(containerRef.current);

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
    }, [sessionId]);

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

    // Handle exit
    useEffect(() => {
        const term = termRef.current;
        if (!term || !buffer?.exited) return;

        term.write(`\r\n\x1b[90m[Process exited with code ${buffer.exitCode}]\x1b[0m\r\n`);
    }, [buffer?.exited, buffer?.exitCode]);

    return (
        <div
            ref={containerRef}
            className="h-full w-full overflow-hidden"
        />
    );
}
