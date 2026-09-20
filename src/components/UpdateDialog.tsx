import { useEffect, useState, useCallback } from 'react';
import { listen } from '@tauri-apps/api/event';
import { toast } from 'sonner';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { DownloadIcon, RefreshCwIcon } from 'lucide-react';
import {
    checkForUpdates,
    downloadAndInstallUpdate,
    type UpdateInfo,
} from '@/lib/ipc';

interface UpdateProgressPayload {
    contentLength: number | null;
    chunkLength: number;
}

export function UpdateDialog() {
    const [open, setOpen] = useState(false);
    const [updateInfo, setUpdateInfo] = useState<UpdateInfo | null>(null);
    const [downloading, setDownloading] = useState(false);
    const [downloaded, setDownloaded] = useState(false);
    const [progress, setProgress] = useState(0);
    const [error, setError] = useState<string | null>(null);

    const handleCheck = useCallback(async () => {
        try {
            const info = await checkForUpdates();
            if (info) {
                setUpdateInfo(info);
                toast.info(`Atlas ${info.version} is available`, {
                    id: 'app-update',
                    description:
                        info.notes ?? 'A new version of Atlas is available.',
                    duration: Infinity,
                    action: {
                        label: 'View',
                        onClick: () => {
                            toast.dismiss('app-update');
                            setOpen(true);
                        },
                    },
                });
            }
        } catch (e) {
            tracing_error(e);
        }
    }, []);

    useEffect(() => {
        const timer = setTimeout(() => {
            void handleCheck();
        }, 3000);
        return () => clearTimeout(timer);
    }, [handleCheck]);

    useEffect(() => {
        if (!downloading) return;

        const unlistenProgress = listen<UpdateProgressPayload>(
            'update-progress',
            (e) => {
                const { contentLength, chunkLength } = e.payload;
                setProgress((prev) => {
                    if (contentLength && contentLength > 0) {
                        return Math.min(
                            100,
                            ((prev * contentLength + chunkLength) /
                                contentLength) *
                                100,
                        );
                    }
                    return prev + 5;
                });
            },
        );

        const unlistenDownloaded = listen('update-downloaded', () => {
            setDownloaded(true);
            setDownloading(false);
            setProgress(100);
        });

        return () => {
            void unlistenProgress.then((fn) => fn());
            void unlistenDownloaded.then((fn) => fn());
        };
    }, [downloading]);

    const handleUpdate = async () => {
        setError(null);
        setDownloading(true);
        setProgress(0);
        try {
            await downloadAndInstallUpdate();
        } catch (e) {
            setError(String(e));
            setDownloading(false);
        }
    };

    const handleDismiss = () => {
        if (downloading) return;
        setOpen(false);
        setUpdateInfo(null);
        setError(null);
        setProgress(0);
        setDownloaded(false);
    };

    return (
        <Dialog
            open={open}
            onOpenChange={(v) => {
                if (!v) handleDismiss();
            }}
        >
            <DialogContent showCloseButton={!downloading && !downloaded}>
                <DialogHeader>
                    <DialogTitle>
                        {downloaded
                            ? 'Update ready'
                            : `Atlas ${updateInfo?.version} is available`}
                    </DialogTitle>
                    <DialogDescription>
                        {downloaded
                            ? 'The update has been downloaded. The app will restart automatically.'
                            : (updateInfo?.notes ??
                              'A new version of Atlas is available.')}
                    </DialogDescription>
                </DialogHeader>

                {updateInfo?.pubDate && !downloading && !downloaded && (
                    <p className='text-muted-foreground text-xs'>
                        Published:{' '}
                        {new Date(updateInfo.pubDate).toLocaleDateString()}
                    </p>
                )}

                {downloading && (
                    <div className='space-y-2'>
                        <Progress value={progress} />
                        <p className='text-muted-foreground text-xs'>
                            Downloading... {Math.round(progress)}%
                        </p>
                    </div>
                )}

                {error && <p className='text-destructive text-sm'>{error}</p>}

                <DialogFooter>
                    {downloaded ? (
                        <div className='text-muted-foreground flex items-center gap-2 text-sm'>
                            <RefreshCwIcon className='size-4 animate-spin' />
                            Restarting...
                        </div>
                    ) : downloading ? (
                        <Button disabled>
                            <DownloadIcon className='size-4 animate-pulse' />
                            Installing...
                        </Button>
                    ) : (
                        <>
                            <Button variant='outline' onClick={handleDismiss}>
                                Later
                            </Button>
                            <Button onClick={handleUpdate}>
                                <DownloadIcon data-icon='inline-start' />
                                Update now
                            </Button>
                        </>
                    )}
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

function tracing_error(e: unknown) {
    console.error('[updater] Failed to check for updates:', e);
}
