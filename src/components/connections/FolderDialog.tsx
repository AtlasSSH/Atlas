import { useState, useEffect } from 'react';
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
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field';
import { IconColorField } from '@/components/connections/IconColorField';
import { createFolder, updateFolder } from '@/lib/ipc';
import type { Folder } from '@/types/domain';
import { extractErrorMessage } from '@/lib/errors';

interface FolderDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    mode: 'create' | 'rename';
    folder?: Folder | null;
    parentId?: string | null;
    onDone: () => void;
}

export function FolderDialog({
    open,
    onOpenChange,
    mode,
    folder = null,
    parentId = null,
    onDone,
}: FolderDialogProps) {
    const [name, setName] = useState('');
    const [color, setColor] = useState<string | null>(null);
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (open) {
            setName(folder?.name ?? '');
            setColor(folder?.iconColor ?? null);
            setError(null);
        }
    }, [open, folder]);

    const handleClose = (open: boolean) => {
        if (!open) setError(null);
        onOpenChange(open);
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError(null);

        if (!name.trim()) {
            setError('Folder name is required.');
            return;
        }

        setSubmitting(true);
        try {
            if (mode === 'rename' && folder) {
                await updateFolder(folder.id, name.trim(), color);
            } else {
                await createFolder({
                    name: name.trim(),
                    parentId,
                    iconColor: color,
                });
            }
            onDone();
            handleClose(false);
        } catch (e) {
            setError(extractErrorMessage(e));
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <Dialog open={open} onOpenChange={handleClose}>
            <DialogContent className='max-w-md'>
                <DialogHeader>
                    <DialogTitle>
                        {mode === 'rename' ? 'Rename Folder' : 'New Folder'}
                    </DialogTitle>
                    <DialogDescription>
                        {mode === 'rename'
                            ? 'Update the folder name.'
                            : 'Create a new folder to organize your connections.'}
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
                            <FieldLabel htmlFor='folder-name'>Name</FieldLabel>
                            <Input
                                id='folder-name'
                                value={name}
                                onChange={(e) => setName(e.target.value)}
                                placeholder='Folder name'
                                autoFocus
                            />
                        </Field>
                        <IconColorField value={color} onChange={setColor} />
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
                                {mode === 'rename' ? 'Save' : 'Create'}
                            </Button>
                        </DialogFooter>
                    </FieldGroup>
                </form>
            </DialogContent>
        </Dialog>
    );
}
