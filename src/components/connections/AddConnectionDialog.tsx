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
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { KeyPicker } from '@/components/settings/KeyPicker';
import { ChevronDownIcon, KeyIcon } from 'lucide-react';
import {
    createServerProfile,
    storeCredential,
} from '@/lib/ipc';
import type { AuthType, KeyMetadata } from '@/types/domain';
import { extractErrorMessage } from '@/lib/utils';

interface AddConnectionDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onCreated: () => void;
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
}: AddConnectionDialogProps) {
    const [name, setName] = useState('');
    const [hostname, setHostname] = useState('');
    const [port, setPort] = useState('22');
    const [username, setUsername] = useState('');
    const [authType, setAuthType] = useState<AuthType>('password');
    const [password, setPassword] = useState('');
    const [selectedKey, setSelectedKey] = useState<KeyMetadata | null>(null);
    const [keyPickerOpen, setKeyPickerOpen] = useState(false);
    const [startupCommand, setStartupCommand] = useState('');
    const [showAdvanced, setShowAdvanced] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const resetForm = () => {
        setName('');
        setHostname('');
        setPort('22');
        setUsername('');
        setAuthType('password');
        setPassword('');
        setSelectedKey(null);
        setStartupCommand('');
        setShowAdvanced(false);
        setError(null);
    };

    const handleClose = (open: boolean) => {
        if (!open) resetForm();
        onOpenChange(open);
    };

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

        if (authType === 'private_key' && !selectedKey) {
            setError('Please select an SSH key.');
            return;
        }

        setSubmitting(true);
        try {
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
                folderId: null,
                startupCommand: startupCommand.trim() || null,
            });

            resetForm();
            onCreated();
            onOpenChange(false);
        } catch (e) {
            setError(extractErrorMessage(e));
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <>
            <Dialog open={open} onOpenChange={handleClose}>
                <DialogContent className='max-w-md'>
                    <DialogHeader>
                        <DialogTitle>Add Connection</DialogTitle>
                        <DialogDescription>
                            Create a new SSH server profile.
                        </DialogDescription>
                    </DialogHeader>
                    {error && (
                        <div className='bg-destructive/10 text-destructive rounded-md p-3 text-sm'>
                            {error}
                        </div>
                    )}
                    <form onSubmit={handleSubmit} className='space-y-4'>
                        <div className='space-y-2'>
                            <Label htmlFor='conn-name'>Name</Label>
                            <Input
                                id='conn-name'
                                value={name}
                                onChange={(e) => setName(e.target.value)}
                                placeholder='My Server'
                                autoFocus
                            />
                        </div>
                        <div className='grid grid-cols-3 gap-3'>
                            <div className='col-span-2 space-y-2'>
                                <Label htmlFor='conn-host'>Hostname</Label>
                                <Input
                                    id='conn-host'
                                    value={hostname}
                                    onChange={(e) =>
                                        setHostname(e.target.value)
                                    }
                                    placeholder='example.com'
                                />
                            </div>
                            <div className='space-y-2'>
                                <Label htmlFor='conn-port'>Port</Label>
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
                            </div>
                        </div>
                        <div className='space-y-2'>
                            <Label htmlFor='conn-user'>Username</Label>
                            <Input
                                id='conn-user'
                                value={username}
                                onChange={(e) =>
                                    setUsername(e.target.value)
                                }
                                placeholder='root'
                            />
                        </div>
                        <div className='space-y-2'>
                            <Label>Authentication</Label>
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
                                    {AUTH_TYPES.map((t) => (
                                        <SelectItem
                                            key={t.value}
                                            value={t.value}
                                        >
                                            {t.label}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                        {authType === 'password' && (
                            <div className='space-y-2'>
                                <Label htmlFor='conn-pass'>Password</Label>
                                <Input
                                    id='conn-pass'
                                    type='password'
                                    value={password}
                                    onChange={(e) =>
                                        setPassword(e.target.value)
                                    }
                                    placeholder='••••••••'
                                />
                            </div>
                        )}
                        {authType === 'private_key' && (
                            <div className='space-y-2'>
                                <Label>SSH Key</Label>
                                <Button
                                    type='button'
                                    variant='outline'
                                    className='w-full justify-start'
                                    onClick={() => setKeyPickerOpen(true)}
                                >
                                    <KeyIcon className='size-4' />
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
                            </div>
                        )}
                        <div>
                            <Button
                                type='button'
                                variant='ghost'
                                size='sm'
                                className='text-muted-foreground w-full justify-start'
                                onClick={() =>
                                    setShowAdvanced((v) => !v)
                                }
                            >
                                <ChevronDownIcon
                                    className={`size-4 transition-transform ${
                                        showAdvanced
                                            ? 'rotate-180'
                                            : ''
                                    }`}
                                />
                                Advanced
                            </Button>
                            {showAdvanced && (
                                <div className='mt-2 space-y-2'>
                                    <Label htmlFor='conn-startup'>
                                        Startup Command
                                    </Label>
                                    <Input
                                        id='conn-startup'
                                        value={startupCommand}
                                        onChange={(e) =>
                                            setStartupCommand(e.target.value)
                                        }
                                        placeholder='Optional command to run on connect'
                                    />
                                </div>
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
                                {submitting ? 'Creating...' : 'Create'}
                            </Button>
                        </DialogFooter>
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
