import { useState, useEffect, useCallback } from 'react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
} from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import {
    KeyIcon,
    PlusIcon,
    Trash2Icon,
    RefreshCwIcon,
    FolderIcon,
} from 'lucide-react';
import {
    Tooltip,
    TooltipTrigger,
    TooltipContent,
} from '@/components/ui/tooltip';
import {
    listManagedKeys,
    importKey,
    deleteManagedKey,
    getKeyDirectory,
    setKeyDirectory,
} from '@/lib/ipc';
import type { KeyMetadata } from '@/types/domain';
import { extractErrorMessage } from '@/lib/errors';
import { PassphraseDialog } from './PassphraseDialog';

export function KeyBrowser() {
    const [keys, setKeys] = useState<KeyMetadata[]>([]);
    const [keysDir, setKeysDir] = useState<string>('');
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [deleteTarget, setDeleteTarget] = useState<KeyMetadata | null>(null);
    const [passphraseKeyPath, setPassphraseKeyPath] = useState<string | null>(
        null,
    );

    const refresh = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const [dir, keyList] = await Promise.all([
                getKeyDirectory(),
                listManagedKeys(),
            ]);
            setKeysDir(dir);
            setKeys(keyList);
        } catch (e) {
            setError(extractErrorMessage(e));
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        refresh();
    }, [refresh]);

    const handleImport = async () => {
        setError(null);
        try {
            await importKey();
            await refresh();
        } catch (e) {
            const code = (e as { code?: string }).code;
            if (code === 'KEY_ENCRYPTED') {
                const msg = (e as { message?: string }).message;
                setPassphraseKeyPath(msg ?? null);
            } else {
                setError(extractErrorMessage(e));
            }
        }
    };

    const handleDelete = async () => {
        if (!deleteTarget) return;
        setError(null);
        try {
            await deleteManagedKey(deleteTarget.managedPath);
            setDeleteTarget(null);
            await refresh();
        } catch (e) {
            setError(extractErrorMessage(e));
        }
    };

    const handleSetDirectory = async () => {
        setError(null);
        try {
            const dir = await getKeyDirectory();
            const newPath = window.prompt('Keys directory path:', dir);
            if (newPath && newPath !== dir) {
                await setKeyDirectory(newPath);
                await refresh();
            }
        } catch (e) {
            setError(extractErrorMessage(e));
        }
    };

    const keyTypeColor = (type: string) => {
        switch (type) {
            case 'ed25519':
                return 'default';
            case 'rsa':
                return 'secondary';
            case 'ecdsa':
                return 'outline';
            case 'dsa':
                return 'destructive';
            default:
                return 'secondary';
        }
    };

    return (
        <Card className='max-w-3xl'>
            <CardHeader>
                <div className='flex items-center justify-between'>
                    <div>
                        <CardTitle>SSH Key Management</CardTitle>
                        <CardDescription>
                            Import, browse, and delete managed SSH keys.
                        </CardDescription>
                    </div>
                    <div className='flex gap-2'>
                        <Tooltip>
                            <TooltipTrigger asChild>
                                <Button
                                    variant='outline'
                                    size='icon'
                                    onClick={refresh}
                                    disabled={loading}
                                >
                                    <RefreshCwIcon className='size-4' />
                                </Button>
                            </TooltipTrigger>
                            <TooltipContent side='bottom'>
                                Refresh
                            </TooltipContent>
                        </Tooltip>
                        <Button size='sm' onClick={handleImport}>
                            <PlusIcon className='mr-1 size-4' />
                            Import Key
                        </Button>
                    </div>
                </div>
            </CardHeader>
            <CardContent>
                <Separator className='mb-4' />
                <div className='text-muted-foreground mb-4 flex items-center gap-2 text-sm'>
                    <FolderIcon className='size-4' />
                    <span className='font-mono text-xs'>
                        {keysDir || '...'}
                    </span>
                    <Button
                        variant='ghost'
                        size='sm'
                        onClick={handleSetDirectory}
                    >
                        Change
                    </Button>
                </div>
                {error && (
                    <div className='bg-destructive/10 text-destructive mb-4 rounded-md p-3 text-sm'>
                        {error}
                    </div>
                )}
                {loading ? (
                    <div className='text-muted-foreground text-sm'>
                        Loading keys...
                    </div>
                ) : keys.length === 0 ? (
                    <div className='text-muted-foreground flex flex-col items-center gap-2 py-8'>
                        <KeyIcon className='size-8 opacity-50' />
                        <p className='text-sm'>No managed SSH keys yet.</p>
                        <Button
                            variant='outline'
                            size='sm'
                            onClick={handleImport}
                        >
                            <PlusIcon className='mr-1 size-4' />
                            Import your first key
                        </Button>
                    </div>
                ) : (
                    <div className='space-y-2'>
                        {keys.map((key) => (
                            <div
                                key={key.managedPath}
                                className='border-border flex items-center justify-between rounded-md border p-3'
                            >
                                <div className='flex min-w-0 items-center gap-3'>
                                    <KeyIcon className='text-muted-foreground size-4 shrink-0' />
                                    <div className='min-w-0'>
                                        <div className='flex items-center gap-2'>
                                            <span className='truncate text-sm font-medium'>
                                                {key.filename}
                                            </span>
                                            <Badge
                                                variant={keyTypeColor(
                                                    key.keyType,
                                                )}
                                                className='shrink-0'
                                            >
                                                {key.keyType}
                                            </Badge>
                                            {key.hasPassphrase && (
                                                <Badge
                                                    variant='outline'
                                                    className='shrink-0'
                                                >
                                                    encrypted
                                                </Badge>
                                            )}
                                        </div>
                                        <div className='text-muted-foreground truncate font-mono text-xs'>
                                            {key.bitSize
                                                ? `${key.bitSize} bits · `
                                                : ''}
                                            {key.fingerprint}
                                        </div>
                                        {key.publicKeyComment && (
                                            <div className='text-muted-foreground truncate text-xs'>
                                                {key.publicKeyComment}
                                            </div>
                                        )}
                                    </div>
                                </div>
                                <Tooltip>
                                    <TooltipTrigger asChild>
                                        <Button
                                            variant='ghost'
                                            size='icon'
                                            className='text-destructive shrink-0'
                                            onClick={() => setDeleteTarget(key)}
                                        >
                                            <Trash2Icon className='size-4' />
                                        </Button>
                                    </TooltipTrigger>
                                    <TooltipContent side='top'>
                                        Delete Key
                                    </TooltipContent>
                                </Tooltip>
                            </div>
                        ))}
                    </div>
                )}
            </CardContent>
            <Dialog
                open={!!deleteTarget}
                onOpenChange={(open) => !open && setDeleteTarget(null)}
            >
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Delete SSH Key</DialogTitle>
                        <DialogDescription>
                            Are you sure you want to delete{' '}
                            <span className='font-mono'>
                                {deleteTarget?.filename}
                            </span>
                            ? This action cannot be undone.
                        </DialogDescription>
                    </DialogHeader>
                    <DialogFooter>
                        <Button
                            variant='outline'
                            onClick={() => setDeleteTarget(null)}
                        >
                            Cancel
                        </Button>
                        <Button variant='destructive' onClick={handleDelete}>
                            Delete
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
            <PassphraseDialog
                open={passphraseKeyPath !== null}
                onOpenChange={(open) => !open && setPassphraseKeyPath(null)}
                keyPath={passphraseKeyPath}
                onSuccess={refresh}
            />
        </Card>
    );
}
