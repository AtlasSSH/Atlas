import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import {
    Field,
    FieldContent,
    FieldDescription,
    FieldError,
    FieldGroup,
    FieldTitle,
} from '@/components/ui/field';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import {
    BotIcon,
    CopyIcon,
    CheckIcon,
    LoaderIcon,
    ZapIcon,
} from 'lucide-react';
import {
    getMcpStatus,
    startMcpServer,
    stopMcpServer,
    setMcpYoloMode,
    setMcpCommandAllowlist,
} from '@/lib/ipc';
import { useSettingsStore } from '@/stores/settingsStore';
import type { McpStatus } from '@/types/ipc';
import { extractErrorMessage } from '@/lib/errors';

export function McpSettingsPanel() {
    const { settings, updateSettings } = useSettingsStore();
    const [status, setStatus] = useState<McpStatus | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [copied, setCopied] = useState(false);
    const [showYoloConfirm, setShowYoloConfirm] = useState(false);
    const [allowlistText, setAllowlistText] = useState(
        settings.mcp.commandAllowlist.join('\n'),
    );
    const [allowlistError, setAllowlistError] = useState<string | null>(null);

    useEffect(() => {
        setAllowlistText(settings.mcp.commandAllowlist.join('\n'));
    }, [settings.mcp.commandAllowlist]);

    const refreshStatus = useCallback(async () => {
        try {
            const s = await getMcpStatus();
            setStatus(s);
        } catch (e) {
            setError(extractErrorMessage(e));
        }
    }, []);

    useEffect(() => {
        refreshStatus();
    }, [refreshStatus]);

    const handleToggle = useCallback(
        async (enabled: boolean) => {
            setBusy(true);
            setError(null);
            try {
                await updateSettings({ mcp: { ...settings.mcp, enabled } });
                if (enabled) {
                    await startMcpServer();
                } else {
                    await stopMcpServer();
                }
                await refreshStatus();
            } catch (e) {
                setError(extractErrorMessage(e));
            } finally {
                setBusy(false);
            }
        },
        [settings.mcp, updateSettings, refreshStatus],
    );

    const handlePortChange = useCallback(
        async (port: number) => {
            await updateSettings({ mcp: { ...settings.mcp, port } });
        },
        [settings.mcp, updateSettings],
    );

    const handleYoloToggle = useCallback(
        async (enabled: boolean) => {
            if (enabled) {
                setShowYoloConfirm(true);
                return;
            }
            setBusy(true);
            setError(null);
            try {
                await updateSettings({
                    mcp: { ...settings.mcp, yoloMode: false },
                });
                await setMcpYoloMode(false);
            } catch (e) {
                setError(extractErrorMessage(e));
            } finally {
                setBusy(false);
            }
        },
        [settings.mcp, updateSettings],
    );

    const handleYoloConfirm = useCallback(async () => {
        setShowYoloConfirm(false);
        setBusy(true);
        setError(null);
        try {
            await updateSettings({ mcp: { ...settings.mcp, yoloMode: true } });
            await setMcpYoloMode(true);
        } catch (e) {
            setError(extractErrorMessage(e));
        } finally {
            setBusy(false);
        }
    }, [settings.mcp, updateSettings]);

    const handleAllowlistBlur = useCallback(async () => {
        const patterns = allowlistText
            .split('\n')
            .map((pattern) => pattern.trim())
            .filter(Boolean);

        setAllowlistError(null);

        for (const pattern of patterns) {
            try {
                new RegExp(pattern);
            } catch (e) {
                setAllowlistError(
                    `Invalid regex "${pattern}": ${
                        e instanceof Error ? e.message : String(e)
                    }`,
                );
                return;
            }
        }

        const unchanged =
            patterns.length === settings.mcp.commandAllowlist.length &&
            patterns.every(
                (pattern, i) => pattern === settings.mcp.commandAllowlist[i],
            );
        if (unchanged) return;

        setBusy(true);
        try {
            await setMcpCommandAllowlist(patterns);
            await updateSettings({
                mcp: { ...settings.mcp, commandAllowlist: patterns },
            });
        } catch (e) {
            setAllowlistError(extractErrorMessage(e));
        } finally {
            setBusy(false);
        }
    }, [allowlistText, settings.mcp, updateSettings]);

    const handleRestart = useCallback(async () => {
        setBusy(true);
        setError(null);
        try {
            await stopMcpServer();
            await startMcpServer();
            await refreshStatus();
        } catch (e) {
            setError(extractErrorMessage(e));
        } finally {
            setBusy(false);
        }
    }, [refreshStatus]);

    const handleCopyUrl = useCallback(() => {
        if (status?.url) {
            navigator.clipboard.writeText(status.url);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
        }
    }, [status]);

    const running = status?.running ?? false;
    const url = status?.url ?? `http://localhost:${settings.mcp.port}/sse`;

    return (
        <div className='space-y-4'>
            <FieldGroup>
                <Field orientation='horizontal'>
                    <FieldContent>
                        <FieldTitle>Enable MCP Server</FieldTitle>
                        <FieldDescription>
                            Allow AI clients to connect to Atlas and interact
                            with connected SSH sessions. Commands are visible in
                            the terminal. Destructive operations require
                            approval.
                        </FieldDescription>
                    </FieldContent>
                    <Switch
                        checked={settings.mcp.enabled}
                        onCheckedChange={handleToggle}
                        disabled={busy}
                    />
                </Field>

                <Field orientation='horizontal'>
                    <FieldContent>
                        <FieldTitle>Port</FieldTitle>
                        <FieldDescription>
                            The port the MCP server listens on. Restart the
                            server after changing.
                        </FieldDescription>
                    </FieldContent>
                    <Input
                        type='number'
                        className='w-24'
                        value={settings.mcp.port}
                        onChange={(e) => {
                            const port = parseInt(e.target.value, 10);
                            if (!isNaN(port) && port > 0 && port < 65536) {
                                handlePortChange(port);
                            }
                        }}
                        disabled={busy}
                    />
                </Field>

                <Field orientation='horizontal'>
                    <FieldContent>
                        <FieldTitle>YOLO Mode</FieldTitle>
                        <FieldDescription>
                            Auto-approve all non-deletion operations. Deletion
                            commands (rm, rmdir, delete, etc.) still require
                            explicit approval unless they match the allowlist
                            below.
                        </FieldDescription>
                    </FieldContent>
                    <Switch
                        checked={settings.mcp.yoloMode}
                        onCheckedChange={handleYoloToggle}
                        disabled={busy}
                    />
                </Field>

                <Field data-invalid={allowlistError ? true : undefined}>
                    <FieldContent>
                        <FieldTitle>Deletion Allowlist</FieldTitle>
                        <FieldDescription>
                            Regex patterns (Rust syntax) matched against the
                            entire command. Deletion commands that match a
                            pattern are auto-approved in YOLO mode. One pattern
                            per line, for example <code>rm -rf /tmp/.*</code>.
                        </FieldDescription>
                    </FieldContent>
                    <Textarea
                        value={allowlistText}
                        onChange={(e) => setAllowlistText(e.target.value)}
                        onBlur={handleAllowlistBlur}
                        placeholder={'rm -rf /tmp/.*\nrm -rf ~/.cache/.*'}
                        disabled={busy}
                        aria-invalid={allowlistError ? true : undefined}
                    />
                    {allowlistError && (
                        <FieldError>{allowlistError}</FieldError>
                    )}
                </Field>

                <Field orientation='horizontal'>
                    <FieldContent>
                        <FieldTitle>Server Status</FieldTitle>
                        <FieldDescription>
                            {running ? (
                                <span className='flex items-center gap-1.5'>
                                    <span className='inline-block size-2 rounded-full bg-green-500' />
                                    Running on port {status?.port}
                                </span>
                            ) : (
                                <span className='flex items-center gap-1.5'>
                                    <span className='bg-muted-foreground inline-block size-2 rounded-full' />
                                    Stopped
                                </span>
                            )}
                        </FieldDescription>
                    </FieldContent>
                    {running && (
                        <Button
                            variant='outline'
                            size='sm'
                            disabled={busy}
                            onClick={handleRestart}
                        >
                            {busy ? (
                                <LoaderIcon className='size-4 animate-spin' />
                            ) : (
                                <BotIcon className='size-4' />
                            )}
                            Restart
                        </Button>
                    )}
                </Field>

                {running && (
                    <Field orientation='horizontal'>
                        <FieldContent>
                            <FieldTitle>Connection URL</FieldTitle>
                            <FieldDescription>
                                Share this URL with your AI client to connect.
                            </FieldDescription>
                        </FieldContent>
                        <div className='flex items-center gap-2'>
                            <code className='bg-muted rounded-md px-2 py-1 text-xs'>
                                {url}
                            </code>
                            <Button
                                variant='ghost'
                                size='sm'
                                onClick={handleCopyUrl}
                            >
                                {copied ? (
                                    <CheckIcon className='size-4' />
                                ) : (
                                    <CopyIcon className='size-4' />
                                )}
                            </Button>
                        </div>
                    </Field>
                )}
            </FieldGroup>

            {error && (
                <Alert variant='destructive'>
                    <BotIcon className='size-4' />
                    <AlertTitle>Error</AlertTitle>
                    <AlertDescription>{error}</AlertDescription>
                </Alert>
            )}

            <AlertDialog
                open={showYoloConfirm}
                onOpenChange={(open) => {
                    if (!open) setShowYoloConfirm(false);
                }}
            >
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle className='flex items-center gap-2'>
                            <ZapIcon className='size-5 text-yellow-500' />
                            Enable YOLO Mode?
                        </AlertDialogTitle>
                        <AlertDialogDescription asChild>
                            <div className='space-y-2'>
                                <p>
                                    YOLO mode will auto-approve all non-deletion
                                    operations from AI clients without asking
                                    for your confirmation.
                                </p>
                                <p className='font-medium'>
                                    Deletion commands will still require
                                    approval unless they match your allowlist:
                                </p>
                                <ul className='list-disc pl-4 text-sm'>
                                    <li>rm, rmdir, unlink, shred</li>
                                    <li>
                                        delete_file and delete_directory tools
                                    </li>
                                </ul>
                                <p className='text-muted-foreground text-xs'>
                                    This is a security-relevant setting. Only
                                    enable if you trust the AI client.
                                </p>
                            </div>
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction onClick={handleYoloConfirm}>
                            Enable YOLO Mode
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    );
}
