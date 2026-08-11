import { useState } from 'react';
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
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Spinner } from '@/components/ui/spinner';
import type { Folder } from '@/types/domain';
import { extractErrorMessage } from '@/lib/errors';

interface FolderDeleteDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    folder: Folder | null;
    onConfirm: () => Promise<void>;
}

export function FolderDeleteDialog({
    open,
    onOpenChange,
    folder,
    onConfirm,
}: FolderDeleteDialogProps) {
    const [deleting, setDeleting] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const handleConfirm = async () => {
        setError(null);
        setDeleting(true);
        try {
            await onConfirm();
            onOpenChange(false);
        } catch (e) {
            setError(extractErrorMessage(e));
        } finally {
            setDeleting(false);
        }
    };

    const handleOpenChange = (open: boolean) => {
        if (!open) {
            setError(null);
        }
        onOpenChange(open);
    };

    return (
        <AlertDialog open={open} onOpenChange={handleOpenChange}>
            <AlertDialogContent>
                <AlertDialogHeader>
                    <AlertDialogTitle>Delete Folder</AlertDialogTitle>
                    <AlertDialogDescription>
                        Delete folder{' '}
                        <span className='font-mono'>{folder?.name}</span> and
                        all sub-folders? Connections will be moved to their
                        parent folder. This action cannot be undone.
                    </AlertDialogDescription>
                </AlertDialogHeader>
                {error && (
                    <Alert variant='destructive'>
                        <AlertDescription>{error}</AlertDescription>
                    </Alert>
                )}
                <AlertDialogFooter>
                    <AlertDialogCancel disabled={deleting}>
                        Cancel
                    </AlertDialogCancel>
                    <AlertDialogAction
                        variant='destructive'
                        onClick={handleConfirm}
                        disabled={deleting}
                    >
                        {deleting && <Spinner data-icon='inline-start' />}
                        Delete
                    </AlertDialogAction>
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
    );
}
