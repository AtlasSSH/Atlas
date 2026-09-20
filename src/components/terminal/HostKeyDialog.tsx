import { useState, useRef } from 'react';
import {
    AlertDialog,
    AlertDialogContent,
    AlertDialogHeader,
    AlertDialogTitle,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogAction,
    AlertDialogCancel,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { useTerminalStore } from '@/stores/terminalStore';
import { confirmHostKey } from '@/lib/ipc';

export function HostKeyDialog() {
    const hostKeyRequest = useTerminalStore(
        (s) => s.hostKeyRequests[0] ?? null,
    );
    const clearHostKeyRequest = useTerminalStore((s) => s.clearHostKeyRequest);
    const [loading, setLoading] = useState(false);
    const actingRef = useRef(false);

    if (!hostKeyRequest) return null;

    const handleAction = async (
        action: 'accept' | 'accept_once' | 'reject',
    ) => {
        if (actingRef.current) return;
        actingRef.current = true;
        setLoading(true);
        try {
            await confirmHostKey(hostKeyRequest.requestId, action);
        } finally {
            setLoading(false);
            clearHostKeyRequest();
            actingRef.current = false;
        }
    };

    return (
        <AlertDialog
            open={!!hostKeyRequest}
            onOpenChange={(open) => {
                if (!open && !actingRef.current) {
                    void handleAction('reject');
                }
            }}
        >
            <AlertDialogContent>
                <AlertDialogHeader>
                    <AlertDialogTitle>Unknown Host Key</AlertDialogTitle>
                    <AlertDialogDescription asChild>
                        <div className='space-y-3'>
                            <p>
                                The authenticity of host{' '}
                                <span className='text-foreground font-medium'>
                                    {hostKeyRequest.hostname}:
                                    {hostKeyRequest.port}
                                </span>{' '}
                                cannot be established.
                            </p>
                            <div className='bg-muted space-y-1.5 rounded-md p-3 font-mono text-xs'>
                                <div className='flex justify-between gap-4'>
                                    <span className='text-muted-foreground'>
                                        Algorithm:
                                    </span>
                                    <span className='text-foreground'>
                                        {hostKeyRequest.algorithm}
                                    </span>
                                </div>
                                <div className='flex justify-between gap-4'>
                                    <span className='text-muted-foreground'>
                                        Fingerprint:
                                    </span>
                                    <span className='text-foreground break-all'>
                                        {hostKeyRequest.fingerprint}
                                    </span>
                                </div>
                            </div>
                            <p className='text-muted-foreground'>
                                Do you want to continue connecting?
                            </p>
                        </div>
                    </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                    <AlertDialogCancel
                        disabled={loading}
                        onClick={(e) => {
                            e.preventDefault();
                            void handleAction('reject');
                        }}
                    >
                        Reject
                    </AlertDialogCancel>
                    <AlertDialogAction
                        disabled={loading}
                        onClick={(e) => {
                            e.preventDefault();
                            void handleAction('accept_once');
                        }}
                    >
                        Accept Once
                    </AlertDialogAction>
                    <AlertDialogAction
                        disabled={loading}
                        onClick={(e) => {
                            e.preventDefault();
                            void handleAction('accept');
                        }}
                    >
                        Accept & Save
                    </AlertDialogAction>
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
    );
}

export function HostKeyChangedDialog() {
    const hostKeyChangedRequest = useTerminalStore(
        (s) => s.hostKeyChangedRequests[0] ?? null,
    );
    const clearHostKeyChangedRequest = useTerminalStore(
        (s) => s.clearHostKeyChangedRequest,
    );
    const [loading, setLoading] = useState(false);
    const actingRef = useRef(false);

    if (!hostKeyChangedRequest) return null;

    const handleAction = async (
        action: 'accept' | 'accept_once' | 'reject',
    ) => {
        if (actingRef.current) return;
        actingRef.current = true;
        setLoading(true);
        try {
            await confirmHostKey(hostKeyChangedRequest.requestId, action);
        } finally {
            setLoading(false);
            clearHostKeyChangedRequest();
            actingRef.current = false;
        }
    };

    return (
        <AlertDialog
            open={!!hostKeyChangedRequest}
            onOpenChange={(open) => {
                if (!open && !actingRef.current) {
                    void handleAction('reject');
                }
            }}
        >
            <AlertDialogContent>
                <AlertDialogHeader>
                    <AlertDialogTitle>Host Key Changed</AlertDialogTitle>
                    <AlertDialogDescription asChild>
                        <div className='space-y-3'>
                            <p>
                                The host key for{' '}
                                <span className='text-foreground font-medium'>
                                    {hostKeyChangedRequest.hostname}:
                                    {hostKeyChangedRequest.port}
                                </span>{' '}
                                has changed. This could be a security issue.
                            </p>
                            <div className='bg-muted space-y-1.5 rounded-md p-3 font-mono text-xs'>
                                <div className='flex justify-between gap-4'>
                                    <span className='text-muted-foreground'>
                                        Algorithm:
                                    </span>
                                    <span className='text-foreground'>
                                        {hostKeyChangedRequest.algorithm}
                                    </span>
                                </div>
                                <div className='flex justify-between gap-4'>
                                    <span className='text-muted-foreground'>
                                        Old fingerprint:
                                    </span>
                                    <Badge
                                        variant='destructive'
                                        className='font-mono text-xs break-all'
                                    >
                                        {hostKeyChangedRequest.oldFingerprint}
                                    </Badge>
                                </div>
                                <div className='flex justify-between gap-4'>
                                    <span className='text-muted-foreground'>
                                        New fingerprint:
                                    </span>
                                    <Badge
                                        variant='secondary'
                                        className='font-mono text-xs break-all'
                                    >
                                        {hostKeyChangedRequest.newFingerprint}
                                    </Badge>
                                </div>
                            </div>
                            <p className='text-muted-foreground'>
                                Do you want to update the known host key?
                            </p>
                        </div>
                    </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                    <AlertDialogCancel
                        disabled={loading}
                        onClick={(e) => {
                            e.preventDefault();
                            void handleAction('reject');
                        }}
                    >
                        Reject
                    </AlertDialogCancel>
                    <AlertDialogAction
                        disabled={loading}
                        onClick={(e) => {
                            e.preventDefault();
                            void handleAction('accept');
                        }}
                    >
                        Update & Continue
                    </AlertDialogAction>
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
    );
}
