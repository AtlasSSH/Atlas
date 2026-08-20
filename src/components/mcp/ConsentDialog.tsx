import { useEffect, useState } from 'react';
import { listen } from '@tauri-apps/api/event';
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
import { respondToConsent } from '@/lib/ipc';
import type { McpConsentRequest } from '@/types/ipc';
import { cn } from '@/lib/utils';

const TOOL_LABELS: Record<string, string> = {
    execute_command: 'Execute Command',
    create_directory: 'Create Directory',
    create_file: 'Create File',
    delete_file: 'Delete File',
    delete_directory: 'Delete Directory',
    rename_file: 'Rename File',
    upload_file: 'Upload File',
    download_file: 'Download File',
    reconnect_session: 'Reconnect Session',
};

function formatParams(params: Record<string, unknown>): string {
    return Object.entries(params)
        .filter(([key]) => key !== 'sessionId')
        .map(([key, value]) => {
            const val =
                typeof value === 'string'
                    ? value.length > 200
                        ? value.slice(0, 200) + '...'
                        : value
                    : JSON.stringify(value);
            return `${key}: ${val}`;
        })
        .join('\n');
}

export function ConsentDialog() {
    const [request, setRequest] = useState<McpConsentRequest | null>(null);
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        const unlisten = listen<McpConsentRequest>(
            'mcp:consent-request',
            (event) => {
                setRequest(event.payload);
            },
        );

        return () => {
            unlisten.then((fn) => fn());
        };
    }, []);

    const handleRespond = async (approved: boolean) => {
        if (!request) return;
        setBusy(true);
        try {
            await respondToConsent(request.requestId, approved);
        } catch (e) {
            console.error('Failed to respond to consent:', e);
        } finally {
            setBusy(false);
            setRequest(null);
        }
    };

    const toolLabel = request
        ? (TOOL_LABELS[request.toolName] ?? request.toolName)
        : '';
    const paramsText = request ? formatParams(request.params) : '';

    return (
        <AlertDialog
            open={request !== null}
            onOpenChange={(open) => {
                if (!open && !busy) {
                    handleRespond(false);
                }
            }}
        >
            <AlertDialogContent>
                <AlertDialogHeader>
                    <AlertDialogTitle>
                        AI requests permission: {toolLabel}
                    </AlertDialogTitle>
                    <AlertDialogDescription asChild>
                        <div className='space-y-2'>
                            <p>
                                An AI client is requesting to perform an
                                operation on session{' '}
                                <span className='font-medium'>
                                    {request?.sessionName}
                                </span>
                                .
                            </p>
                            <pre
                                className={cn(
                                    'bg-muted max-h-48 overflow-auto rounded-md p-3 text-xs',
                                    'break-all whitespace-pre-wrap',
                                )}
                            >
                                {paramsText}
                            </pre>
                            <p className='text-muted-foreground text-xs'>
                                Approve to allow this operation. Deny to reject
                                it.
                            </p>
                        </div>
                    </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                    <AlertDialogCancel
                        disabled={busy}
                        onClick={() => handleRespond(false)}
                    >
                        Deny
                    </AlertDialogCancel>
                    <AlertDialogAction
                        disabled={busy}
                        onClick={() => handleRespond(true)}
                    >
                        Approve
                    </AlertDialogAction>
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
    );
}
