import { useState, useEffect, useCallback } from 'react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogFooter,
} from '@/components/ui/dialog';
import { ScrollArea } from '@/components/ui/scroll-area';
import { KeyIcon, PlusIcon } from 'lucide-react';
import { listManagedKeys, importKey } from '@/lib/ipc';
import type { KeyMetadata } from '@/types/domain';
import { extractErrorMessage } from '@/lib/errors';
import { PassphraseDialog } from './PassphraseDialog';

interface KeyPickerProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onSelect: (key: KeyMetadata) => void;
    selectedPath?: string | null;
}

export function KeyPicker({
    open,
    onOpenChange,
    onSelect,
    selectedPath,
}: KeyPickerProps) {
    const [keys, setKeys] = useState<KeyMetadata[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [passphraseKeyPath, setPassphraseKeyPath] = useState<string | null>(
        null,
    );

    const refresh = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const keyList = await listManagedKeys();
            setKeys(keyList);
        } catch (e) {
            setError(extractErrorMessage(e));
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        if (open) refresh();
    }, [open, refresh]);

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

    const handleSelect = (key: KeyMetadata) => {
        onSelect(key);
        onOpenChange(false);
    };

    return (
        <>
            <Dialog open={open} onOpenChange={onOpenChange}>
                <DialogContent className='max-w-lg'>
                    <DialogHeader>
                        <DialogTitle>Select SSH Key</DialogTitle>
                    </DialogHeader>
                    {error && (
                        <div className='bg-destructive/10 text-destructive rounded-md p-3 text-sm'>
                            {error}
                        </div>
                    )}
                    <ScrollArea className='border-border h-[300px] rounded-md border p-2'>
                        {loading ? (
                            <div className='text-muted-foreground p-4 text-sm'>
                                Loading keys...
                            </div>
                        ) : keys.length === 0 ? (
                            <div className='text-muted-foreground flex flex-col items-center gap-2 p-8'>
                                <KeyIcon className='size-8 opacity-50' />
                                <p className='text-sm'>No managed SSH keys.</p>
                                <Button
                                    variant='outline'
                                    size='sm'
                                    onClick={handleImport}
                                >
                                    <PlusIcon data-icon='inline-start' />
                                    Import a key
                                </Button>
                            </div>
                        ) : (
                            <div className='space-y-1'>
                                {keys.map((key) => (
                                    <button
                                        key={key.managedPath}
                                        onClick={() => handleSelect(key)}
                                        className={`hover:bg-accent flex w-full items-center gap-3 rounded-md p-2 text-left transition-colors ${
                                            selectedPath === key.managedPath
                                                ? 'bg-accent'
                                                : ''
                                        }`}
                                    >
                                        <KeyIcon className='text-muted-foreground size-4 shrink-0' />
                                        <div className='min-w-0 flex-1'>
                                            <div className='flex items-center gap-2'>
                                                <span className='truncate text-sm font-medium'>
                                                    {key.filename}
                                                </span>
                                                <Badge
                                                    variant='secondary'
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
                                                {key.fingerprint}
                                            </div>
                                        </div>
                                    </button>
                                ))}
                            </div>
                        )}
                    </ScrollArea>
                    <DialogFooter>
                        <Button variant='outline' onClick={handleImport}>
                            <PlusIcon data-icon='inline-start' />
                            Import Key
                        </Button>
                        <Button
                            variant='outline'
                            onClick={() => onOpenChange(false)}
                        >
                            Cancel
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
        </>
    );
}
