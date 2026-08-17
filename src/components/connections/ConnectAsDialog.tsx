import { useState, useEffect, useCallback } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Spinner } from '@/components/ui/spinner';
import {
    Field,
    FieldDescription,
    FieldGroup,
    FieldLabel,
} from '@/components/ui/field';
import { connectSshInline } from '@/lib/ipc';
import type { ServerProfile } from '@/types/domain';
import { cn } from '@/lib/utils';
import { extractErrorMessage } from '@/lib/errors';

interface ConnectAsDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    profile: ServerProfile | null;
    onConnect: (sessionId: string, username: string) => void;
}

const HISTORY_KEY = 'atlas:connect-as-history';
const MAX_HISTORY = 10;

function loadHistory(profileId: string): string[] {
    try {
        const raw = localStorage.getItem(HISTORY_KEY);
        if (!raw) return [];
        const all = JSON.parse(raw) as Record<string, string[]>;
        return all[profileId] ?? [];
    } catch {
        return [];
    }
}

function saveHistory(profileId: string, usernames: string[]) {
    try {
        const raw = localStorage.getItem(HISTORY_KEY);
        const all = raw ? (JSON.parse(raw) as Record<string, string[]>) : {};
        all[profileId] = usernames;
        localStorage.setItem(HISTORY_KEY, JSON.stringify(all));
    } catch {
        // ignore storage errors
    }
}

export function ConnectAsDialog({
    open,
    onOpenChange,
    profile,
    onConnect,
}: ConnectAsDialogProps) {
    const [username, setUsername] = useState('');
    const [history, setHistory] = useState<string[]>([]);
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const handleClose = (open: boolean) => {
        if (!open) {
            setError(null);
        }
        onOpenChange(open);
    };

    useEffect(() => {
        if (open && profile) {
            setUsername(profile.username);
            setHistory(loadHistory(profile.id));
            setError(null);
        }
    }, [open, profile]);

    const doConnect = useCallback(
        async (usernameToUse: string) => {
            if (!profile || !usernameToUse.trim()) return;
            setError(null);
            setSubmitting(true);
            try {
                const sessionId = await connectSshInline({
                    hostname: profile.hostname,
                    port: profile.port,
                    username: usernameToUse.trim(),
                    authType: profile.authType,
                    privateKeyPath: profile.privateKeyPath,
                    profileId: profile.id,
                });

                const updated = [
                    usernameToUse.trim(),
                    ...history.filter((u) => u !== usernameToUse.trim()),
                ].slice(0, MAX_HISTORY);
                setHistory(updated);
                saveHistory(profile.id, updated);

                onConnect(sessionId, usernameToUse.trim());
                handleClose(false);
            } catch (e) {
                setError(extractErrorMessage(e));
            } finally {
                setSubmitting(false);
            }
        },
        [profile, history, onConnect],
    );

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        if (!username.trim()) {
            setError('Username is required.');
            return;
        }
        doConnect(username);
    };

    return (
        <>
            <Dialog open={open} onOpenChange={handleClose}>
                <DialogContent className='max-w-md'>
                    <DialogHeader>
                        <DialogTitle>Connect as...</DialogTitle>
                        <DialogDescription>
                            {profile
                                ? `${profile.hostname}:${profile.port}`
                                : ''}
                        </DialogDescription>
                    </DialogHeader>
                    {error && (
                        <Alert variant='destructive'>
                            <AlertDescription>{error}</AlertDescription>
                        </Alert>
                    )}
                    <form onSubmit={handleSubmit}>
                        <FieldGroup>
                            <Field>
                                <FieldLabel htmlFor='connectas-user'>
                                    Username
                                </FieldLabel>
                                <Input
                                    id='connectas-user'
                                    value={username}
                                    onChange={(e) =>
                                        setUsername(e.target.value)
                                    }
                                    placeholder='root'
                                    autoFocus
                                />
                                <FieldDescription>
                                    Uses the profile's saved authentication (
                                    {profile?.authType}).
                                </FieldDescription>
                            </Field>
                            {history.length > 0 && (
                                <Field>
                                    <FieldLabel>Recent</FieldLabel>
                                    <div className='flex flex-wrap gap-2'>
                                        {history.map((u) => (
                                            <Button
                                                key={u}
                                                type='button'
                                                variant='outline'
                                                size='sm'
                                                className={cn(
                                                    username === u &&
                                                        'border-primary',
                                                )}
                                                disabled={submitting}
                                                onClick={() => {
                                                    setUsername(u);
                                                    doConnect(u);
                                                }}
                                            >
                                                {u}
                                            </Button>
                                        ))}
                                    </div>
                                </Field>
                            )}
                            <DialogFooter>
                                <Button
                                    type='button'
                                    variant='outline'
                                    onClick={() => handleClose(false)}
                                    disabled={submitting}
                                >
                                    Cancel
                                </Button>
                                <Button type='submit' disabled={submitting}>
                                    {submitting && (
                                        <Spinner data-icon='inline-start' />
                                    )}
                                    Connect
                                </Button>
                            </DialogFooter>
                        </FieldGroup>
                    </form>
                </DialogContent>
            </Dialog>
        </>
    );
}
