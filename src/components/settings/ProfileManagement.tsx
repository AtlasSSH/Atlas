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
import { Checkbox } from '@/components/ui/checkbox';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import {
    DownloadIcon,
    UploadIcon,
    CopyIcon,
    Trash2Icon,
    RefreshCwIcon,
} from 'lucide-react';
import {
    Tooltip,
    TooltipTrigger,
    TooltipContent,
} from '@/components/ui/tooltip';
import {
    getServerProfiles,
    deleteServerProfile,
    duplicateServerProfile,
    exportProfiles,
    exportAllProfiles,
    importProfiles,
} from '@/lib/ipc';
import type { ServerProfile, ExportResult, ImportResult } from '@/types/domain';
import { extractErrorMessage } from '@/lib/errors';

export function ProfileManagement() {
    const [profiles, setProfiles] = useState<ServerProfile[]>([]);
    const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [resultDialog, setResultDialog] = useState<{
        title: string;
        content: ExportResult | ImportResult;
    } | null>(null);
    const [deleteTarget, setDeleteTarget] = useState<ServerProfile | null>(
        null,
    );

    const refresh = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const list = await getServerProfiles();
            setProfiles(list);
        } catch (e) {
            setError(extractErrorMessage(e));
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        refresh();
    }, [refresh]);

    const toggleSelect = (id: string) => {
        setSelectedIds((prev) => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return next;
        });
    };

    const toggleSelectAll = () => {
        setSelectedIds((prev) => {
            if (prev.size === profiles.length) return new Set();
            return new Set(profiles.map((p) => p.id));
        });
    };

    const handleExportSelected = async () => {
        setError(null);
        try {
            const ids = Array.from(selectedIds);
            const result = await exportProfiles(ids);
            setResultDialog({ title: 'Export Complete', content: result });
            setSelectedIds(new Set());
        } catch (e) {
            setError(extractErrorMessage(e));
        }
    };

    const handleExportAll = async () => {
        setError(null);
        try {
            const result = await exportAllProfiles();
            setResultDialog({ title: 'Export Complete', content: result });
        } catch (e) {
            setError(extractErrorMessage(e));
        }
    };

    const handleImport = async () => {
        setError(null);
        try {
            const result = await importProfiles();
            setResultDialog({ title: 'Import Complete', content: result });
            await refresh();
        } catch (e) {
            setError(extractErrorMessage(e));
        }
    };

    const handleDuplicate = async (id: string) => {
        setError(null);
        try {
            await duplicateServerProfile(id);
            await refresh();
        } catch (e) {
            setError(extractErrorMessage(e));
        }
    };

    const handleDelete = async () => {
        if (!deleteTarget) return;
        setError(null);
        try {
            await deleteServerProfile(deleteTarget.id);
            setDeleteTarget(null);
            await refresh();
        } catch (e) {
            setError(String(e));
        }
    };

    const isExportResult = (
        content: ExportResult | ImportResult,
    ): content is ExportResult => 'filePath' in content;

    return (
        <Card className='max-w-3xl'>
            <CardHeader>
                <div className='flex items-center justify-between'>
                    <div>
                        <CardTitle>Profile Management</CardTitle>
                        <CardDescription>
                            Export, import, duplicate, and delete server
                            profiles.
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
                        <Button
                            variant='outline'
                            size='sm'
                            onClick={handleImport}
                        >
                            <UploadIcon className='mr-1 size-4' />
                            Import
                        </Button>
                        <Button
                            variant='outline'
                            size='sm'
                            onClick={handleExportSelected}
                            disabled={selectedIds.size === 0}
                        >
                            <DownloadIcon className='mr-1 size-4' />
                            Export ({selectedIds.size})
                        </Button>
                        <Button
                            variant='outline'
                            size='sm'
                            onClick={handleExportAll}
                        >
                            <DownloadIcon className='mr-1 size-4' />
                            Export All
                        </Button>
                    </div>
                </div>
            </CardHeader>
            <CardContent>
                <Separator className='mb-4' />
                {error && (
                    <div className='bg-destructive/10 text-destructive mb-4 rounded-md p-3 text-sm'>
                        {error}
                    </div>
                )}
                {loading ? (
                    <div className='text-muted-foreground text-sm'>
                        Loading profiles...
                    </div>
                ) : profiles.length === 0 ? (
                    <div className='text-muted-foreground py-8 text-center text-sm'>
                        No server profiles configured.
                    </div>
                ) : (
                    <div className='space-y-2'>
                        <div className='flex items-center gap-2 pb-2'>
                            <Checkbox
                                checked={
                                    selectedIds.size === profiles.length &&
                                    profiles.length > 0
                                }
                                onCheckedChange={toggleSelectAll}
                            />
                            <span className='text-muted-foreground text-xs'>
                                {selectedIds.size} of {profiles.length} selected
                            </span>
                        </div>
                        {profiles.map((profile) => (
                            <div
                                key={profile.id}
                                className='border-border flex items-center gap-3 rounded-md border p-3'
                            >
                                <Checkbox
                                    checked={selectedIds.has(profile.id)}
                                    onCheckedChange={() =>
                                        toggleSelect(profile.id)
                                    }
                                />
                                <div className='min-w-0 flex-1'>
                                    <div className='flex items-center gap-2'>
                                        <span className='truncate text-sm font-medium'>
                                            {profile.name}
                                        </span>
                                        <Badge
                                            variant='secondary'
                                            className='shrink-0'
                                        >
                                            {profile.authType}
                                        </Badge>
                                    </div>
                                    <div className='text-muted-foreground truncate text-xs'>
                                        {profile.username}@{profile.hostname}:
                                        {profile.port}
                                    </div>
                                </div>
                                <div className='flex shrink-0 gap-1'>
                                    <Tooltip>
                                        <TooltipTrigger asChild>
                                            <Button
                                                variant='ghost'
                                                size='icon'
                                                onClick={() =>
                                                    handleDuplicate(profile.id)
                                                }
                                            >
                                                <CopyIcon className='size-4' />
                                            </Button>
                                        </TooltipTrigger>
                                        <TooltipContent side='top'>
                                            Duplicate
                                        </TooltipContent>
                                    </Tooltip>
                                    <Tooltip>
                                        <TooltipTrigger asChild>
                                            <Button
                                                variant='ghost'
                                                size='icon'
                                                className='text-destructive'
                                                onClick={() =>
                                                    setDeleteTarget(profile)
                                                }
                                            >
                                                <Trash2Icon className='size-4' />
                                            </Button>
                                        </TooltipTrigger>
                                        <TooltipContent side='top'>
                                            Delete
                                        </TooltipContent>
                                    </Tooltip>
                                </div>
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
                        <DialogTitle>Delete Profile</DialogTitle>
                        <DialogDescription>
                            Are you sure you want to delete{' '}
                            <strong>{deleteTarget?.name}</strong>? This action
                            cannot be undone.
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
            <Dialog
                open={!!resultDialog}
                onOpenChange={(open) => !open && setResultDialog(null)}
            >
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>{resultDialog?.title}</DialogTitle>
                    </DialogHeader>
                    {resultDialog && (
                        <div className='space-y-2 text-sm'>
                            {isExportResult(resultDialog.content) ? (
                                <>
                                    <p>
                                        Exported{' '}
                                        <strong>
                                            {resultDialog.content.exportedCount}
                                        </strong>{' '}
                                        profile(s) to:
                                    </p>
                                    <p className='bg-muted rounded p-2 font-mono text-xs'>
                                        {resultDialog.content.filePath}
                                    </p>
                                    {resultDialog.content.skippedCount > 0 && (
                                        <p className='text-muted-foreground'>
                                            {resultDialog.content.skippedCount}{' '}
                                            skipped
                                        </p>
                                    )}
                                </>
                            ) : (
                                <>
                                    <p>
                                        Imported{' '}
                                        <strong>
                                            {resultDialog.content.importedCount}
                                        </strong>{' '}
                                        profile(s)
                                        {resultDialog.content
                                            .importedFoldersCount > 0 && (
                                            <>
                                                {' '}
                                                and{' '}
                                                <strong>
                                                    {
                                                        resultDialog.content
                                                            .importedFoldersCount
                                                    }
                                                </strong>{' '}
                                                folder(s)
                                            </>
                                        )}
                                        .
                                    </p>
                                    {resultDialog.content.skippedCount > 0 && (
                                        <p className='text-muted-foreground'>
                                            {resultDialog.content.skippedCount}{' '}
                                            skipped
                                        </p>
                                    )}
                                </>
                            )}
                            {resultDialog.content.errors.length > 0 && (
                                <div className='bg-destructive/10 text-destructive rounded-md p-3 text-xs'>
                                    {resultDialog.content.errors.map(
                                        (err, i) => (
                                            <div key={i}>{err}</div>
                                        ),
                                    )}
                                </div>
                            )}
                        </div>
                    )}
                    <DialogFooter>
                        <Button onClick={() => setResultDialog(null)}>
                            Close
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </Card>
    );
}
