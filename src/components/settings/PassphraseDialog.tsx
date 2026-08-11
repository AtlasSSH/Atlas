import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { confirmKeyPassphrase } from '@/lib/ipc';
import { extractErrorMessage } from '@/lib/errors';

interface PassphraseDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    keyPath: string | null;
    onSuccess: () => void;
}

export function PassphraseDialog({
    open,
    onOpenChange,
    keyPath,
    onSuccess,
}: PassphraseDialogProps) {
    const [passphrase, setPassphrase] = useState('');
    const [error, setError] = useState<string | null>(null);
    const [submitting, setSubmitting] = useState(false);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!keyPath) return;
        setError(null);
        setSubmitting(true);
        try {
            await confirmKeyPassphrase(keyPath, passphrase);
            setPassphrase('');
            onOpenChange(false);
            onSuccess();
        } catch (e) {
            setError(extractErrorMessage(e));
        } finally {
            setSubmitting(false);
        }
    };

    const handleClose = (open: boolean) => {
        if (!open) setPassphrase('');
        setError(null);
        onOpenChange(open);
    };

    return (
        <Dialog open={open} onOpenChange={handleClose}>
            <DialogContent className='max-w-sm'>
                <DialogHeader>
                    <DialogTitle>Passphrase Required</DialogTitle>
                    <DialogDescription>
                        This SSH key is encrypted. Enter the passphrase to
                        decrypt it.
                    </DialogDescription>
                </DialogHeader>
                {error && (
                    <div className='bg-destructive/10 text-destructive rounded-md p-3 text-sm'>
                        {error}
                    </div>
                )}
                <form onSubmit={handleSubmit} className='space-y-4'>
                    <div className='space-y-2'>
                        <Label htmlFor='passphrase'>Passphrase</Label>
                        <Input
                            id='passphrase'
                            type='password'
                            value={passphrase}
                            onChange={(e) => setPassphrase(e.target.value)}
                            autoFocus
                            autoComplete='off'
                        />
                    </div>
                    <DialogFooter>
                        <Button
                            type='button'
                            variant='outline'
                            onClick={() => handleClose(false)}
                        >
                            Cancel
                        </Button>
                        <Button
                            type='submit'
                            disabled={submitting || !passphrase}
                        >
                            {submitting ? 'Decrypting...' : 'Decrypt'}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}
