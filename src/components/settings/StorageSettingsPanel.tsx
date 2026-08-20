import { useCallback, useEffect, useState } from 'react';
import { relaunch } from '@tauri-apps/plugin-process';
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
    FolderOpenIcon,
    FolderOutputIcon,
    DatabaseIcon,
    TriangleAlertIcon,
    RotateCcwIcon,
} from 'lucide-react';
import {
    getDbInfo,
    getErrorLogInfo,
    migrateDatabase,
    openDbFolder,
    openErrorLogFolder,
    pickLocalFolder,
    resetDbLocation,
    resetErrorLogLocation,
    setErrorLogLocation,
} from '@/lib/ipc';
import { extractErrorMessage } from '@/lib/errors';
import type { DbInfo, ErrorLogInfo } from '@/types/ipc';

function formatFileSize(bytes: number): string {
    if (bytes === 0) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(1024));
    const idx = Math.min(i, units.length - 1);
    return `${(bytes / Math.pow(1024, idx)).toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
}

export function StorageSettingsPanel() {
    const [dbInfo, setDbInfo] = useState<DbInfo | null>(null);
    const [errorLogInfo, setErrorLogInfo] = useState<ErrorLogInfo | null>(null);
    const [loading, setLoading] = useState(true);
    const [migrating, setMigrating] = useState(false);
    const [confirmPath, setConfirmPath] = useState<string | null>(null);
    const [confirmReset, setConfirmReset] = useState(false);
    const [confirmErrorLogPath, setConfirmErrorLogPath] = useState<
        string | null
    >(null);
    const [confirmErrorLogReset, setConfirmErrorLogReset] = useState(false);
    const [status, setStatus] = useState<{
        type: 'success' | 'error';
        message: string;
    } | null>(null);

    const refreshDbInfo = useCallback(async () => {
        try {
            const [db, log] = await Promise.all([
                getDbInfo(),
                getErrorLogInfo(),
            ]);
            setDbInfo(db);
            setErrorLogInfo(log);
        } catch (e) {
            setStatus({ type: 'error', message: extractErrorMessage(e) });
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        refreshDbInfo();
    }, [refreshDbInfo]);

    const handleOpenFolder = useCallback(async () => {
        try {
            await openDbFolder();
        } catch (e) {
            setStatus({ type: 'error', message: extractErrorMessage(e) });
        }
    }, []);

    const handleChangeLocation = useCallback(async () => {
        try {
            const folder = await pickLocalFolder();
            if (!folder) return;
            setConfirmPath(folder);
        } catch (e) {
            setStatus({ type: 'error', message: extractErrorMessage(e) });
        }
    }, []);

    const handleConfirmMigrate = useCallback(async () => {
        if (!confirmPath) return;
        const newPath = `${confirmPath}/atlas.db`;
        setConfirmPath(null);
        setMigrating(true);
        setStatus(null);
        try {
            const result = await migrateDatabase(newPath);
            if (result.success) {
                setStatus({ type: 'success', message: result.message });
                await relaunch();
            } else {
                setStatus({ type: 'error', message: result.message });
            }
        } catch (e) {
            setStatus({ type: 'error', message: extractErrorMessage(e) });
        } finally {
            setMigrating(false);
        }
    }, [confirmPath]);

    const handleConfirmReset = useCallback(async () => {
        setConfirmReset(false);
        setMigrating(true);
        setStatus(null);
        try {
            const result = await resetDbLocation();
            if (result.success) {
                setStatus({ type: 'success', message: result.message });
                await relaunch();
            } else {
                setStatus({ type: 'error', message: result.message });
            }
        } catch (e) {
            setStatus({ type: 'error', message: extractErrorMessage(e) });
        } finally {
            setMigrating(false);
        }
    }, []);

    const handleOpenErrorLogFolder = useCallback(async () => {
        try {
            await openErrorLogFolder();
        } catch (e) {
            setStatus({ type: 'error', message: extractErrorMessage(e) });
        }
    }, []);

    const handleChangeErrorLogLocation = useCallback(async () => {
        try {
            const folder = await pickLocalFolder();
            if (!folder) return;
            setConfirmErrorLogPath(folder);
        } catch (e) {
            setStatus({ type: 'error', message: extractErrorMessage(e) });
        }
    }, []);

    const handleConfirmErrorLogMigrate = useCallback(async () => {
        if (!confirmErrorLogPath) return;
        const newPath = `${confirmErrorLogPath}/atlas-error.log`;
        setConfirmErrorLogPath(null);
        setMigrating(true);
        setStatus(null);
        try {
            const result = await setErrorLogLocation(newPath);
            if (result.success) {
                setStatus({ type: 'success', message: result.message });
                await relaunch();
            } else {
                setStatus({ type: 'error', message: result.message });
            }
        } catch (e) {
            setStatus({ type: 'error', message: extractErrorMessage(e) });
        } finally {
            setMigrating(false);
        }
    }, [confirmErrorLogPath]);

    const handleConfirmErrorLogReset = useCallback(async () => {
        setConfirmErrorLogReset(false);
        setMigrating(true);
        setStatus(null);
        try {
            const result = await resetErrorLogLocation();
            if (result.success) {
                setStatus({ type: 'success', message: result.message });
                await relaunch();
            } else {
                setStatus({ type: 'error', message: result.message });
            }
        } catch (e) {
            setStatus({ type: 'error', message: extractErrorMessage(e) });
        } finally {
            setMigrating(false);
        }
    }, []);

    return (
        <div className='space-y-4'>
            <Alert>
                <TriangleAlertIcon className='size-4' />
                <AlertTitle>Cloud sync warning</AlertTitle>
                <AlertDescription>
                    SQLite databases on cloud-synced folders (iCloud Drive,
                    OneDrive, Dropbox) may corrupt if accessed from multiple
                    devices simultaneously. Use with caution.
                </AlertDescription>
            </Alert>

            <FieldGroup>
                <Field orientation='horizontal'>
                    <FieldContent>
                        <FieldTitle>Database location</FieldTitle>
                        <FieldDescription>
                            {loading
                                ? 'Loading...'
                                : dbInfo
                                  ? `${dbInfo.path} (${formatFileSize(dbInfo.sizeBytes)})`
                                  : 'Not available'}
                        </FieldDescription>
                    </FieldContent>
                    <Button
                        variant='outline'
                        size='sm'
                        disabled={loading || migrating}
                        onClick={handleOpenFolder}
                    >
                        <FolderOpenIcon className='size-4' />
                        Open Folder
                    </Button>
                </Field>

                <Field orientation='horizontal'>
                    <FieldContent>
                        <FieldTitle>Change database location</FieldTitle>
                        <FieldDescription>
                            Migrate the database to a new folder. The app will
                            restart after migration.
                        </FieldDescription>
                    </FieldContent>
                    <Button
                        variant='outline'
                        size='sm'
                        disabled={loading || migrating}
                        onClick={handleChangeLocation}
                    >
                        <FolderOutputIcon className='size-4' />
                        Change Location...
                    </Button>
                </Field>

                <Field orientation='horizontal'>
                    <FieldContent>
                        <FieldTitle>Reset to default location</FieldTitle>
                        <FieldDescription>
                            Reset the database path to the default app data
                            directory. The app will restart.
                        </FieldDescription>
                    </FieldContent>
                    <Button
                        variant='outline'
                        size='sm'
                        disabled={loading || migrating}
                        onClick={() => setConfirmReset(true)}
                    >
                        <RotateCcwIcon className='size-4' />
                        Reset to Default
                    </Button>
                </Field>
            </FieldGroup>

            <FieldGroup>
                <Field orientation='horizontal'>
                    <FieldContent>
                        <FieldTitle>Error log location</FieldTitle>
                        <FieldDescription>
                            {loading
                                ? 'Loading...'
                                : errorLogInfo
                                  ? `${errorLogInfo.path} (${formatFileSize(errorLogInfo.sizeBytes)})`
                                  : 'Not available'}
                        </FieldDescription>
                    </FieldContent>
                    <Button
                        variant='outline'
                        size='sm'
                        disabled={loading || migrating}
                        onClick={handleOpenErrorLogFolder}
                    >
                        <FolderOpenIcon className='size-4' />
                        Open Folder
                    </Button>
                </Field>

                <Field orientation='horizontal'>
                    <FieldContent>
                        <FieldTitle>Change error log location</FieldTitle>
                        <FieldDescription>
                            Change where the error log file is stored. The app
                            will restart after changing.
                        </FieldDescription>
                    </FieldContent>
                    <Button
                        variant='outline'
                        size='sm'
                        disabled={loading || migrating}
                        onClick={handleChangeErrorLogLocation}
                    >
                        <FolderOutputIcon className='size-4' />
                        Change Location...
                    </Button>
                </Field>

                <Field orientation='horizontal'>
                    <FieldContent>
                        <FieldTitle>Reset to default location</FieldTitle>
                        <FieldDescription>
                            Reset the error log path to the default app data
                            directory. The app will restart.
                        </FieldDescription>
                    </FieldContent>
                    <Button
                        variant='outline'
                        size='sm'
                        disabled={loading || migrating}
                        onClick={() => setConfirmErrorLogReset(true)}
                    >
                        <RotateCcwIcon className='size-4' />
                        Reset to Default
                    </Button>
                </Field>
            </FieldGroup>

            {status && (
                <Alert
                    variant={
                        status.type === 'error' ? 'destructive' : 'default'
                    }
                >
                    <DatabaseIcon className='size-4' />
                    <AlertTitle>
                        {status.type === 'success' ? 'Success' : 'Error'}
                    </AlertTitle>
                    <AlertDescription>{status.message}</AlertDescription>
                </Alert>
            )}

            <AlertDialog
                open={confirmReset}
                onOpenChange={(open) => !open && setConfirmReset(false)}
            >
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>
                            Reset database location?
                        </AlertDialogTitle>
                        <AlertDialogDescription>
                            The database path will be reset to the default app
                            data directory. The app will restart and use the
                            default database location. The database file at the
                            current custom location will not be deleted.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction
                            onClick={handleConfirmReset}
                            disabled={migrating}
                        >
                            {migrating ? 'Resetting...' : 'Reset & Restart'}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            <AlertDialog
                open={confirmPath !== null}
                onOpenChange={(open) => !open && setConfirmPath(null)}
            >
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Migrate database?</AlertDialogTitle>
                        <AlertDialogDescription>
                            The database will be copied to {confirmPath}
                            /atlas.db and the app will restart. Ensure the
                            target folder is on a synced volume if you want
                            cloud sync. Current connections will be closed.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction
                            onClick={handleConfirmMigrate}
                            disabled={migrating}
                        >
                            {migrating ? 'Migrating...' : 'Migrate & Restart'}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            <AlertDialog
                open={confirmErrorLogReset}
                onOpenChange={(open) => !open && setConfirmErrorLogReset(false)}
            >
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>
                            Reset error log location?
                        </AlertDialogTitle>
                        <AlertDialogDescription>
                            The error log path will be reset to the default app
                            data directory. The app will restart and use the
                            default error log location.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction
                            onClick={handleConfirmErrorLogReset}
                            disabled={migrating}
                        >
                            {migrating ? 'Resetting...' : 'Reset & Restart'}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            <AlertDialog
                open={confirmErrorLogPath !== null}
                onOpenChange={(open) => !open && setConfirmErrorLogPath(null)}
            >
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>
                            Change error log location?
                        </AlertDialogTitle>
                        <AlertDialogDescription>
                            The error log will be moved to {confirmErrorLogPath}
                            /atlas-error.log and the app will restart. A fresh
                            log file will be created at the new location.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction
                            onClick={handleConfirmErrorLogMigrate}
                            disabled={migrating}
                        >
                            {migrating ? 'Changing...' : 'Change & Restart'}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    );
}
