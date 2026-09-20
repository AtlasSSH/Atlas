import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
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
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import {
    CloudIcon,
    KeyRoundIcon,
    RefreshCwIcon,
    UploadIcon,
    DownloadIcon,
    ZapIcon,
    TrashIcon,
    TriangleAlertIcon,
    CheckCircleIcon,
} from 'lucide-react';
import { useSyncStore } from '@/stores/syncStore';
import { extractErrorMessage } from '@/lib/errors';
import type { SyncFileConfig } from '@/types/ipc';

const PROVIDER_PRESETS: { label: string; endpoint: string; region: string }[] =
    [
        { label: 'AWS S3', endpoint: '', region: 'us-east-1' },
        {
            label: 'Cloudflare R2',
            endpoint: 'https://<account-id>.r2.cloudflarestorage.com',
            region: 'auto',
        },
        {
            label: 'Backblaze B2',
            endpoint: 'https://s3.<region>.backblazeb2.com',
            region: 'us-west-004',
        },
        {
            label: 'MinIO',
            endpoint: 'http://localhost:9000',
            region: 'us-east-1',
        },
        { label: 'Custom', endpoint: '', region: 'us-east-1' },
    ];

export function SyncSettingsPanel() {
    const {
        config,
        loading,
        error,
        actionLoading,
        lastSyncResult,
        loadConfig,
        saveConfig,
        saveCredentials,
        removeCredentials,
        testConnection,
        doSyncNow,
        doSyncPull,
        doSyncPush,
        clearError,
    } = useSyncStore();

    const [enabled, setEnabled] = useState(false);
    const [endpoint, setEndpoint] = useState('');
    const [region, setRegion] = useState('us-east-1');
    const [bucket, setBucket] = useState('');
    const [objectKey, setObjectKey] = useState('');
    const [autoPush, setAutoPush] = useState(true);
    const [pullInterval, setPullInterval] = useState('300');
    const [providerIdx, setProviderIdx] = useState('0');

    const [accessKey, setAccessKey] = useState('');
    const [secretKey, setSecretKey] = useState('');
    const [passphrase, setPassphrase] = useState('');
    const [showCredsForm, setShowCredsForm] = useState(false);
    const [confirmClearCreds, setConfirmClearCreds] = useState(false);
    const [status, setStatus] = useState<{
        type: 'success' | 'error';
        message: string;
    } | null>(null);

    useEffect(() => {
        loadConfig();
    }, [loadConfig]);

    useEffect(() => {
        if (config) {
            setEnabled(config.enabled);
            setEndpoint(config.endpoint ?? '');
            setRegion(config.region);
            setBucket(config.bucket);
            setObjectKey(config.objectKey ?? '');
            setAutoPush(config.autoPush ?? true);
            setPullInterval(String(config.pullIntervalSecs ?? 300));
        }
    }, [config]);

    useEffect(() => {
        if (error) {
            setStatus({ type: 'error', message: error });
            clearError();
        }
    }, [error, clearError]);

    useEffect(() => {
        if (lastSyncResult) {
            setStatus({ type: 'success', message: lastSyncResult });
        }
    }, [lastSyncResult]);

    const handleProviderChange = useCallback((value: string) => {
        const idx = parseInt(value, 10);
        setProviderIdx(value);
        const preset = PROVIDER_PRESETS[idx];
        if (preset) {
            setEndpoint(preset.endpoint);
            setRegion(preset.region);
        }
    }, []);

    const handleSaveConfig = useCallback(async () => {
        setStatus(null);
        const cfg: SyncFileConfig = {
            enabled,
            endpoint: endpoint || null,
            region,
            bucket,
            objectKey: objectKey || null,
            autoPush,
            pullIntervalSecs: parseInt(pullInterval, 10) || 300,
        };
        try {
            await saveConfig(cfg);
            setStatus({ type: 'success', message: 'Configuration saved' });
        } catch (e) {
            setStatus({ type: 'error', message: extractErrorMessage(e) });
        }
    }, [
        enabled,
        endpoint,
        region,
        bucket,
        objectKey,
        autoPush,
        pullInterval,
        saveConfig,
    ]);

    const handleSaveCredentials = useCallback(async () => {
        setStatus(null);
        if (!accessKey || !secretKey || !passphrase) {
            setStatus({
                type: 'error',
                message: 'All credential fields are required',
            });
            return;
        }
        try {
            await saveCredentials(accessKey, secretKey, passphrase);
            setAccessKey('');
            setSecretKey('');
            setPassphrase('');
            setShowCredsForm(false);
            setStatus({
                type: 'success',
                message: 'Credentials saved to OS keyring',
            });
        } catch (e) {
            setStatus({ type: 'error', message: extractErrorMessage(e) });
        }
    }, [accessKey, secretKey, passphrase, saveCredentials]);

    const handleClearCredentials = useCallback(async () => {
        setConfirmClearCreds(false);
        setStatus(null);
        try {
            await removeCredentials();
            setStatus({ type: 'success', message: 'Credentials cleared' });
        } catch (e) {
            setStatus({ type: 'error', message: extractErrorMessage(e) });
        }
    }, [removeCredentials]);

    const handleTestConnection = useCallback(async () => {
        setStatus(null);
        try {
            await testConnection();
        } catch (e) {
            setStatus({ type: 'error', message: extractErrorMessage(e) });
        }
    }, [testConnection]);

    const handleSyncNow = useCallback(async () => {
        setStatus(null);
        try {
            await doSyncNow();
        } catch (e) {
            setStatus({ type: 'error', message: extractErrorMessage(e) });
        }
    }, [doSyncNow]);

    const handleSyncPull = useCallback(async () => {
        setStatus(null);
        try {
            await doSyncPull();
        } catch (e) {
            setStatus({ type: 'error', message: extractErrorMessage(e) });
        }
    }, [doSyncPull]);

    const handleSyncPush = useCallback(async () => {
        setStatus(null);
        try {
            await doSyncPush();
        } catch (e) {
            setStatus({ type: 'error', message: extractErrorMessage(e) });
        }
    }, [doSyncPush]);

    if (loading) {
        return (
            <FieldGroup>
                <p className='text-muted-foreground text-sm'>
                    Loading sync configuration...
                </p>
            </FieldGroup>
        );
    }

    const hasCredentials = config?.hasCredentials ?? false;

    return (
        <FieldGroup>
            {status && (
                <Alert
                    variant={
                        status.type === 'error' ? 'destructive' : 'default'
                    }
                >
                    {status.type === 'error' ? (
                        <TriangleAlertIcon className='h-4 w-4' />
                    ) : (
                        <CheckCircleIcon className='h-4 w-4' />
                    )}
                    <AlertTitle>
                        {status.type === 'error' ? 'Error' : 'Success'}
                    </AlertTitle>
                    <AlertDescription>{status.message}</AlertDescription>
                </Alert>
            )}

            <Field>
                <FieldTitle>Cloud Sync</FieldTitle>
                <FieldDescription>
                    Synchronize your profiles, folders, environments, pinned
                    tabs, and settings across devices using S3-compatible cloud
                    storage. Data is encrypted with AES-256-GCM before upload.
                </FieldDescription>
                <FieldContent>
                    <div className='flex items-center gap-3'>
                        <Switch
                            checked={enabled}
                            onCheckedChange={setEnabled}
                        />
                        <span className='text-muted-foreground text-sm'>
                            {enabled ? 'Enabled' : 'Disabled'}
                        </span>
                    </div>
                </FieldContent>
            </Field>

            <Field>
                <FieldTitle>Provider Preset</FieldTitle>
                <FieldDescription>
                    Select a provider to pre-fill endpoint and region.
                </FieldDescription>
                <FieldContent>
                    <Select
                        value={providerIdx}
                        onValueChange={handleProviderChange}
                    >
                        <SelectTrigger className='w-full'>
                            <SelectValue placeholder='Select provider' />
                        </SelectTrigger>
                        <SelectContent>
                            {PROVIDER_PRESETS.map((preset, i) => (
                                <SelectItem key={i} value={String(i)}>
                                    {preset.label}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                </FieldContent>
            </Field>

            <Field>
                <FieldTitle>Endpoint</FieldTitle>
                <FieldDescription>
                    S3-compatible endpoint URL. Leave empty for AWS S3.
                </FieldDescription>
                <FieldContent>
                    <Input
                        value={endpoint}
                        onChange={(e) => setEndpoint(e.target.value)}
                        placeholder='https://s3.example.com'
                    />
                </FieldContent>
            </Field>

            <Field>
                <FieldTitle>Region</FieldTitle>
                <FieldDescription>
                    AWS region or provider-specific region.
                </FieldDescription>
                <FieldContent>
                    <Input
                        value={region}
                        onChange={(e) => setRegion(e.target.value)}
                        placeholder='us-east-1'
                    />
                </FieldContent>
            </Field>

            <Field>
                <FieldTitle>Bucket</FieldTitle>
                <FieldDescription>
                    S3 bucket name for sync data storage.
                </FieldDescription>
                <FieldContent>
                    <Input
                        value={bucket}
                        onChange={(e) => setBucket(e.target.value)}
                        placeholder='my-sync-bucket'
                    />
                </FieldContent>
            </Field>

            <Field>
                <FieldTitle>Object Key</FieldTitle>
                <FieldDescription>
                    Path within the bucket for the encrypted sync file. Defaults
                    to atlas/sync-data.enc
                </FieldDescription>
                <FieldContent>
                    <Input
                        value={objectKey}
                        onChange={(e) => setObjectKey(e.target.value)}
                        placeholder='atlas/sync-data.enc'
                    />
                </FieldContent>
            </Field>

            <Field>
                <FieldTitle>Auto Push</FieldTitle>
                <FieldDescription>
                    Automatically push changes to cloud after 5 seconds of
                    inactivity.
                </FieldDescription>
                <FieldContent>
                    <div className='flex items-center gap-3'>
                        <Switch
                            checked={autoPush}
                            onCheckedChange={setAutoPush}
                        />
                        <span className='text-muted-foreground text-sm'>
                            {autoPush ? 'On' : 'Off'}
                        </span>
                    </div>
                </FieldContent>
            </Field>

            <Field>
                <FieldTitle>Pull Interval (seconds)</FieldTitle>
                <FieldDescription>
                    How often to check for remote changes. Default: 300 (5
                    minutes).
                </FieldDescription>
                <FieldContent>
                    <Input
                        type='number'
                        value={pullInterval}
                        onChange={(e) => setPullInterval(e.target.value)}
                        placeholder='300'
                        min='60'
                    />
                </FieldContent>
            </Field>

            <div className='flex gap-2'>
                <Button onClick={handleSaveConfig} disabled={actionLoading}>
                    <CloudIcon className='mr-2 h-4 w-4' />
                    Save Configuration
                </Button>
            </div>

            <div className='from-border h-px bg-linear-to-r' />

            <Field>
                <FieldTitle>Credentials</FieldTitle>
                <FieldDescription>
                    S3 access key, secret key, and encryption passphrase stored
                    in the OS keyring.
                </FieldDescription>
                <FieldContent>
                    <div className='flex items-center gap-2'>
                        <span className='text-muted-foreground text-sm'>
                            Status:{' '}
                            {hasCredentials
                                ? 'Credentials set'
                                : 'No credentials'}
                        </span>
                    </div>
                    <div className='mt-2 flex gap-2'>
                        <Button
                            variant='outline'
                            size='sm'
                            onClick={() => setShowCredsForm(!showCredsForm)}
                        >
                            <KeyRoundIcon className='mr-2 h-4 w-4' />
                            {hasCredentials
                                ? 'Update Credentials'
                                : 'Set Credentials'}
                        </Button>
                        {hasCredentials && (
                            <Button
                                variant='outline'
                                size='sm'
                                onClick={() => setConfirmClearCreds(true)}
                            >
                                <TrashIcon className='mr-2 h-4 w-4' />
                                Clear
                            </Button>
                        )}
                    </div>
                </FieldContent>
            </Field>

            {showCredsForm && (
                <FieldGroup>
                    <Field>
                        <FieldTitle>Access Key</FieldTitle>
                        <FieldContent>
                            <Input
                                value={accessKey}
                                onChange={(e) => setAccessKey(e.target.value)}
                                placeholder='AKIA...'
                            />
                        </FieldContent>
                    </Field>
                    <Field>
                        <FieldTitle>Secret Key</FieldTitle>
                        <FieldContent>
                            <Input
                                type='password'
                                value={secretKey}
                                onChange={(e) => setSecretKey(e.target.value)}
                                placeholder='...'
                            />
                        </FieldContent>
                    </Field>
                    <Field>
                        <FieldTitle>Encryption Passphrase</FieldTitle>
                        <FieldDescription>
                            Used to derive the AES-256 encryption key. Remember
                            this — it cannot be recovered.
                        </FieldDescription>
                        <FieldContent>
                            <Input
                                type='password'
                                value={passphrase}
                                onChange={(e) => setPassphrase(e.target.value)}
                                placeholder='...'
                            />
                        </FieldContent>
                    </Field>
                    <div className='flex gap-2'>
                        <Button
                            onClick={handleSaveCredentials}
                            disabled={actionLoading}
                        >
                            Save Credentials
                        </Button>
                        <Button
                            variant='outline'
                            onClick={() => setShowCredsForm(false)}
                        >
                            Cancel
                        </Button>
                    </div>
                </FieldGroup>
            )}

            <AlertDialog
                open={confirmClearCreds}
                onOpenChange={setConfirmClearCreds}
            >
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Clear credentials?</AlertDialogTitle>
                        <AlertDialogDescription>
                            This will remove the S3 access key, secret key, and
                            encryption passphrase from the OS keyring. You will
                            need to re-enter them to use cloud sync again.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction onClick={handleClearCredentials}>
                            Clear
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            <div className='from-border h-px bg-linear-to-r' />

            <Field>
                <FieldTitle>Sync Actions</FieldTitle>
                <FieldDescription>
                    Manually trigger sync operations. These require credentials
                    to be set.
                </FieldDescription>
                <FieldContent>
                    <div className='flex flex-wrap gap-2'>
                        <Button
                            variant='outline'
                            size='sm'
                            onClick={handleTestConnection}
                            disabled={actionLoading || !hasCredentials}
                        >
                            <ZapIcon className='mr-2 h-4 w-4' />
                            Test Connection
                        </Button>
                        <Button
                            variant='outline'
                            size='sm'
                            onClick={handleSyncNow}
                            disabled={actionLoading || !hasCredentials}
                        >
                            <RefreshCwIcon className='mr-2 h-4 w-4' />
                            Sync Now
                        </Button>
                        <Button
                            variant='outline'
                            size='sm'
                            onClick={handleSyncPull}
                            disabled={actionLoading || !hasCredentials}
                        >
                            <DownloadIcon className='mr-2 h-4 w-4' />
                            Pull
                        </Button>
                        <Button
                            variant='outline'
                            size='sm'
                            onClick={handleSyncPush}
                            disabled={actionLoading || !hasCredentials}
                        >
                            <UploadIcon className='mr-2 h-4 w-4' />
                            Push
                        </Button>
                    </div>
                </FieldContent>
            </Field>
        </FieldGroup>
    );
}
