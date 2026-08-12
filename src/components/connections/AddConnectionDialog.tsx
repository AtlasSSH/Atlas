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
import {
    Select,
    SelectContent,
    SelectGroup,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Spinner } from '@/components/ui/spinner';
import {
    Field,
    FieldDescription,
    FieldGroup,
    FieldLabel,
} from '@/components/ui/field';
import { KeyPicker } from '@/components/settings/KeyPicker';
import { IconColorField } from '@/components/connections/IconColorField';
import { ChevronDownIcon, KeyIcon } from 'lucide-react';
import {
    createServerProfile,
    storeCredential,
    updateServerProfile,
    getFolders,
} from '@/lib/ipc';
import type {
    AuthType,
    Folder,
    KeyMetadata,
    ServerProfile,
} from '@/types/domain';
import { flattenFolders } from '@/lib/tree';
import { cn } from '@/lib/utils';
import { extractErrorMessage } from '@/lib/errors';

interface AddConnectionDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onCreated: () => void;
    editProfile?: ServerProfile | null;
    onUpdated?: () => void;
}

const AUTH_TYPES: { value: AuthType; label: string }[] = [
    { value: 'password', label: 'Password' },
    { value: 'private_key', label: 'Private Key' },
    { value: 'ssh_agent', label: 'SSH Agent' },
];

export function AddConnectionDialog({
    open,
    onOpenChange,
    onCreated,
    editProfile = null,
    onUpdated,
}: AddConnectionDialogProps) {
    const isEdit = editProfile !== null;
    const [name, setName] = useState(editProfile?.name ?? '');
    const [hostname, setHostname] = useState(editProfile?.hostname ?? '');
    const [port, setPort] = useState(String(editProfile?.port ?? 22));
    const [username, setUsername] = useState(editProfile?.username ?? '');
    const [authType, setAuthType] = useState<AuthType>(
        editProfile?.authType ?? 'password',
    );
    const [password, setPassword] = useState('');
    const [selectedKey, setSelectedKey] = useState<KeyMetadata | null>(
        editProfile?.privateKeyPath
            ? {
                  filename:
                      editProfile.privateKeyPath.split(/[/\\]/).pop() ??
                      editProfile.privateKeyPath,
                  managedPath: editProfile.privateKeyPath,
                  originalPath: null,
                  keyType: 'unknown',
                  bitSize: null,
                  fingerprint: '',
                  hasPassphrase: false,
                  publicKeyComment: null,
                  importedAt: null,
              }
            : null,
    );
    const [keyPickerOpen, setKeyPickerOpen] = useState(false);
    const [startupCommand, setStartupCommand] = useState(
        editProfile?.startupCommand ?? '',
    );
    const [color, setColor] = useState<string | null>(
        editProfile?.iconColor ?? null,
    );
    const [showAdvanced, setShowAdvanced] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [folders, setFolders] = useState<Folder[]>([]);
    const [selectedFolderId, setSelectedFolderId] = useState<string>(
        editProfile?.folderId ?? '',
    );

    const handleClose = (open: boolean) => {
        if (!open) setError(null);
        onOpenChange(open);
    };

    useEffect(() => {
        if (open) {
            getFolders()
                .then(setFolders)
                .catch(() => {});
            setSelectedFolderId(editProfile?.folderId ?? '');
        }
    }, [open, editProfile]);

    const folderOptions = flattenFolders(folders);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError(null);

        if (!name.trim() || !hostname.trim() || !username.trim()) {
            setError('Name, hostname, and username are required.');
            return;
        }

        const portNum = parseInt(port, 10);
        if (isNaN(portNum) || portNum < 1 || portNum > 65535) {
            setError('Port must be a number between 1 and 65535.');
            return;
        }

        if (authType === 'private_key' && !selectedKey && !isEdit) {
            setError('Please select an SSH key.');
            return;
        }

        setSubmitting(true);
        try {
            if (isEdit && editProfile) {
                let credentialId = editProfile.credentialId;

                if (authType === 'password' && password) {
                    credentialId =
                        editProfile.credentialId ?? `cred-${Date.now()}`;
                    await storeCredential(credentialId, password);
                }

                await updateServerProfile(editProfile.id, {
                    id: editProfile.id,
                    name: name.trim(),
                    hostname: hostname.trim(),
                    port: portNum,
                    username: username.trim(),
                    authType,
                    privateKeyPath:
                        selectedKey?.managedPath ?? editProfile.privateKeyPath,
                    credentialId,
                    folderId: selectedFolderId || null,
                    sortOrder: editProfile.sortOrder,
                    startupCommand: startupCommand.trim() || null,
                    iconColor: color,
                    terminalPrefs: editProfile.terminalPrefs,
                    sftpPrefs: editProfile.sftpPrefs,
                    connectionPrefs: editProfile.connectionPrefs,
                    createdAt: editProfile.createdAt,
                    updatedAt: editProfile.updatedAt,
                });

                onUpdated?.();
                onOpenChange(false);
            } else {
                let credentialId: string | null = null;

                if (authType === 'password') {
                    credentialId = `cred-${Date.now()}`;
                    await storeCredential(credentialId, password);
                }

                await createServerProfile({
                    name: name.trim(),
                    hostname: hostname.trim(),
                    port: portNum,
                    username: username.trim(),
                    authType,
                    privateKeyPath: selectedKey?.managedPath ?? null,
                    credentialId,
                    folderId: selectedFolderId || null,
                    startupCommand: startupCommand.trim() || null,
                    iconColor: color,
                });

                onCreated();
                onOpenChange(false);
            }
        } catch (e) {
            setError(extractErrorMessage(e));
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <>
            <Dialog open={open} onOpenChange={handleClose}>
                <DialogContent className='max-w-lg'>
                    <DialogHeader>
                        <DialogTitle>
                            {isEdit ? 'Edit Connection' : 'Add Connection'}
                        </DialogTitle>
                        <DialogDescription>
                            {isEdit
                                ? 'Update SSH server profile settings.'
                                : 'Create a new SSH server profile.'}
                        </DialogDescription>
                    </DialogHeader>
                    {error && (
                        <Alert variant='destructive'>
                            <AlertDescription>{error}</AlertDescription>
                        </Alert>
                    )}
                    <form onSubmit={handleSubmit}>
                        <FieldGroup className='gap-4'>
                            <div className='grid grid-cols-2 gap-4'>
                                <Field>
                                    <FieldLabel htmlFor='conn-name'>
                                        Name
                                    </FieldLabel>
                                    <Input
                                        id='conn-name'
                                        value={name}
                                        onChange={(e) =>
                                            setName(e.target.value)
                                        }
                                        placeholder='My Server'
                                        autoFocus
                                    />
                                </Field>
                                <Field>
                                    <FieldLabel>Folder</FieldLabel>
                                    <Select
                                        value={selectedFolderId}
                                        onValueChange={setSelectedFolderId}
                                    >
                                        <SelectTrigger className='w-full'>
                                            <SelectValue placeholder='No folder' />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectGroup>
                                                <SelectItem value=''>
                                                    No folder
                                                </SelectItem>
                                                {folderOptions.map((opt) => (
                                                    <SelectItem
                                                        key={opt.id}
                                                        value={opt.id}
                                                    >
                                                        {`${'  '.repeat(opt.depth)}${opt.label}`}
                                                    </SelectItem>
                                                ))}
                                            </SelectGroup>
                                        </SelectContent>
                                    </Select>
                                </Field>
                                <Field>
                                    <FieldLabel htmlFor='conn-host'>
                                        Hostname
                                    </FieldLabel>
                                    <Input
                                        id='conn-host'
                                        value={hostname}
                                        onChange={(e) =>
                                            setHostname(e.target.value)
                                        }
                                        placeholder='example.com'
                                    />
                                </Field>
                                <Field>
                                    <FieldLabel htmlFor='conn-port'>
                                        Port
                                    </FieldLabel>
                                    <Input
                                        id='conn-port'
                                        type='number'
                                        value={port}
                                        onChange={(e) =>
                                            setPort(e.target.value)
                                        }
                                        min={1}
                                        max={65535}
                                    />
                                </Field>
                                <Field>
                                    <FieldLabel htmlFor='conn-user'>
                                        Username
                                    </FieldLabel>
                                    <Input
                                        id='conn-user'
                                        value={username}
                                        onChange={(e) =>
                                            setUsername(e.target.value)
                                        }
                                        placeholder='root'
                                    />
                                </Field>
                                <Field>
                                    <FieldLabel>Authentication</FieldLabel>
                                    <Select
                                        value={authType}
                                        onValueChange={(v) =>
                                            setAuthType(v as AuthType)
                                        }
                                    >
                                        <SelectTrigger className='w-full'>
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectGroup>
                                                {AUTH_TYPES.map((t) => (
                                                    <SelectItem
                                                        key={t.value}
                                                        value={t.value}
                                                    >
                                                        {t.label}
                                                    </SelectItem>
                                                ))}
                                            </SelectGroup>
                                        </SelectContent>
                                    </Select>
                                </Field>
                            </div>
                            <IconColorField value={color} onChange={setColor} />
                            {authType === 'password' && (
                                <Field>
                                    <FieldLabel htmlFor='conn-pass'>
                                        Password
                                    </FieldLabel>
                                    <Input
                                        id='conn-pass'
                                        type='password'
                                        value={password}
                                        onChange={(e) =>
                                            setPassword(e.target.value)
                                        }
                                        placeholder={
                                            isEdit
                                                ? 'Leave blank to keep existing'
                                                : '••••••••'
                                        }
                                    />
                                    {isEdit && (
                                        <FieldDescription>
                                            Leave blank to keep existing
                                            password.
                                        </FieldDescription>
                                    )}
                                </Field>
                            )}
                            {authType === 'private_key' && (
                                <Field>
                                    <FieldLabel>SSH Key</FieldLabel>
                                    <Button
                                        type='button'
                                        variant='outline'
                                        className='w-full justify-start'
                                        onClick={() => setKeyPickerOpen(true)}
                                    >
                                        <KeyIcon data-icon='inline-start' />
                                        {selectedKey ? (
                                            <span className='truncate'>
                                                {selectedKey.filename}
                                            </span>
                                        ) : (
                                            <span className='text-muted-foreground'>
                                                Select a key...
                                            </span>
                                        )}
                                    </Button>
                                </Field>
                            )}
                            <div>
                                <Button
                                    type='button'
                                    variant='ghost'
                                    size='sm'
                                    className='text-muted-foreground w-full justify-start'
                                    onClick={() => setShowAdvanced((v) => !v)}
                                >
                                    <ChevronDownIcon
                                        data-icon='inline-start'
                                        className={cn(
                                            'transition-transform',
                                            showAdvanced && 'rotate-180',
                                        )}
                                    />
                                    Advanced
                                </Button>
                                {showAdvanced && (
                                    <FieldGroup className='mt-2 gap-4'>
                                        <Field>
                                            <FieldLabel htmlFor='conn-startup'>
                                                Startup Command
                                            </FieldLabel>
                                            <Input
                                                id='conn-startup'
                                                value={startupCommand}
                                                onChange={(e) =>
                                                    setStartupCommand(
                                                        e.target.value,
                                                    )
                                                }
                                                placeholder='Optional command to run on connect'
                                            />
                                        </Field>
                                    </FieldGroup>
                                )}
                            </div>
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
                                    {isEdit ? 'Save' : 'Create'}
                                </Button>
                            </DialogFooter>
                        </FieldGroup>
                    </form>
                </DialogContent>
            </Dialog>
            <KeyPicker
                open={keyPickerOpen}
                onOpenChange={setKeyPickerOpen}
                onSelect={setSelectedKey}
                selectedPath={selectedKey?.managedPath}
            />
        </>
    );
}
