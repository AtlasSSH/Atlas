import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import {
    Field,
    FieldContent,
    FieldDescription,
    FieldGroup,
    FieldTitle,
} from '@/components/ui/field';
import { FolderOpenIcon, DatabaseIcon } from 'lucide-react';
import {
    getDbInfo,
    getErrorLogInfo,
    openDbFolder,
    openErrorLogFolder,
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

    const handleOpenErrorLogFolder = useCallback(async () => {
        try {
            await openErrorLogFolder();
        } catch (e) {
            setStatus({ type: 'error', message: extractErrorMessage(e) });
        }
    }, []);

    return (
        <div className='space-y-4'>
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
                        disabled={loading}
                        onClick={handleOpenFolder}
                    >
                        <FolderOpenIcon className='size-4' />
                        Open Folder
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
                        disabled={loading}
                        onClick={handleOpenErrorLogFolder}
                    >
                        <FolderOpenIcon className='size-4' />
                        Open Folder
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
        </div>
    );
}
