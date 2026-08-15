import { useCallback, useState } from 'react';
import {
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
} from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { Button } from '@/components/ui/button';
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
    Field,
    FieldContent,
    FieldDescription,
    FieldGroup,
    FieldTitle,
} from '@/components/ui/field';
import {
    KeyRoundIcon,
    ShieldCheckIcon,
    Trash2Icon,
} from 'lucide-react';
import {
    clearSessionCredentials,
    forgetCachedPassphrase,
    listManagedKeys,
} from '@/lib/ipc';
import { extractErrorMessage } from '@/lib/errors';

type DialogKind = 'clear-credentials' | 'forget-passphrases' | null;

export function SecuritySettingsPanel() {
    const [dialog, setDialog] = useState<DialogKind>(null);
    const [status, setStatus] = useState<
        { type: 'success' | 'error'; message: string } | null
    >(null);
    const [busy, setBusy] = useState(false);

    const handleClearCredentials = useCallback(async () => {
        setDialog(null);
        setBusy(true);
        setStatus(null);
        try {
            await clearSessionCredentials();
            setStatus({
                type: 'success',
                message: 'Session credentials cleared successfully.',
            });
        } catch (e) {
            setStatus({
                type: 'error',
                message: extractErrorMessage(e),
            });
        } finally {
            setBusy(false);
        }
    }, []);

    const handleForgetPassphrases = useCallback(async () => {
        setDialog(null);
        setBusy(true);
        setStatus(null);
        try {
            const keys = await listManagedKeys();
            await Promise.all(
                keys.map((k) => forgetCachedPassphrase(k.managedPath)),
            );
            setStatus({
                type: 'success',
                message: `Forgot ${keys.length} cached passphrase${keys.length === 1 ? '' : 's'}.`,
            });
        } catch (e) {
            setStatus({
                type: 'error',
                message: extractErrorMessage(e),
            });
        } finally {
            setBusy(false);
        }
    }, []);

    return (
        <Card className='max-w-2xl'>
            <CardHeader>
                <CardTitle>Security</CardTitle>
                <CardDescription>
                    Manage cached credentials, host keys, and security
                    preferences.
                </CardDescription>
            </CardHeader>
            <CardContent>
                <Separator className='mb-4' />
                <FieldGroup>
                    <Field orientation='horizontal'>
                        <FieldContent>
                            <FieldTitle>Clear session credentials</FieldTitle>
                            <FieldDescription>
                                Remove all cached passwords from the OS
                                credential store. You will need to re-enter
                                passwords on next connection.
                            </FieldDescription>
                        </FieldContent>
                        <Button
                            variant='outline'
                            size='sm'
                            disabled={busy}
                            onClick={() => setDialog('clear-credentials')}
                        >
                            <Trash2Icon className='size-4' />
                            Clear
                        </Button>
                    </Field>

                    <Field orientation='horizontal'>
                        <FieldContent>
                            <FieldTitle>
                                Forget cached passphrases
                            </FieldTitle>
                            <FieldDescription>
                                Clear all in-memory SSH key passphrases. You
                                will be prompted again on next use.
                            </FieldDescription>
                        </FieldContent>
                        <Button
                            variant='outline'
                            size='sm'
                            disabled={busy}
                            onClick={() => setDialog('forget-passphrases')}
                        >
                            <KeyRoundIcon className='size-4' />
                            Forget
                        </Button>
                    </Field>
                </FieldGroup>

                {status && (
                    <Alert
                        variant={status.type === 'error' ? 'destructive' : 'default'}
                        className='mt-4'
                    >
                        <ShieldCheckIcon className='size-4' />
                        <AlertTitle>
                            {status.type === 'success' ? 'Success' : 'Error'}
                        </AlertTitle>
                        <AlertDescription>{status.message}</AlertDescription>
                    </Alert>
                )}

                <AlertDialog
                    open={dialog === 'clear-credentials'}
                    onOpenChange={(open) =>
                        !open && setDialog(null)
                    }
                >
                    <AlertDialogContent>
                        <AlertDialogHeader>
                            <AlertDialogTitle>
                                Clear session credentials?
                            </AlertDialogTitle>
                            <AlertDialogDescription>
                                This will remove all stored passwords from the
                                OS credential store. You will need to re-enter
                                them on your next connection. This action
                                cannot be undone.
                            </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                            <AlertDialogCancel>Cancel</AlertDialogCancel>
                            <AlertDialogAction
                                onClick={handleClearCredentials}
                            >
                                Clear credentials
                            </AlertDialogAction>
                        </AlertDialogFooter>
                    </AlertDialogContent>
                </AlertDialog>

                <AlertDialog
                    open={dialog === 'forget-passphrases'}
                    onOpenChange={(open) =>
                        !open && setDialog(null)
                    }
                >
                    <AlertDialogContent>
                        <AlertDialogHeader>
                            <AlertDialogTitle>
                                Forget cached passphrases?
                            </AlertDialogTitle>
                            <AlertDialogDescription>
                                This will clear all in-memory SSH key
                                passphrases. You will be prompted to enter them
                                again on next use.
                            </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                            <AlertDialogCancel>Cancel</AlertDialogCancel>
                            <AlertDialogAction
                                onClick={handleForgetPassphrases}
                            >
                                Forget passphrases
                            </AlertDialogAction>
                        </AlertDialogFooter>
                    </AlertDialogContent>
                </AlertDialog>
            </CardContent>
        </Card>
    );
}
