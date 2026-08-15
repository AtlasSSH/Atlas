import { useCallback, useEffect, useRef, useState } from 'react';
import {
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
} from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import {
    Field,
    FieldContent,
    FieldDescription,
    FieldGroup,
    FieldLabel,
    FieldTitle,
} from '@/components/ui/field';
import { useSettingsStore } from '@/stores/settingsStore';

export function SshSettingsPanel() {
    const ssh = useSettingsStore((s) => s.settings.ssh);
    const updateSettings = useSettingsStore((s) => s.updateSettings);

    const [defaultUsername, setDefaultUsername] = useState(
        ssh.defaultUsername,
    );
    const [connTimeout, setConnTimeout] = useState(
        String(ssh.connectionTimeoutSecs),
    );
    const [keepaliveInterval, setKeepaliveInterval] = useState(
        String(ssh.keepaliveIntervalSecs),
    );
    const [keepaliveTimeout, setKeepaliveTimeout] = useState(
        String(ssh.keepaliveTimeoutSecs),
    );
    const [maxReconnect, setMaxReconnect] = useState(
        String(ssh.maxReconnectAttempts),
    );
    const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    useEffect(() => {
        setDefaultUsername(ssh.defaultUsername);
    }, [ssh.defaultUsername]);
    useEffect(() => {
        setConnTimeout(String(ssh.connectionTimeoutSecs));
    }, [ssh.connectionTimeoutSecs]);
    useEffect(() => {
        setKeepaliveInterval(String(ssh.keepaliveIntervalSecs));
    }, [ssh.keepaliveIntervalSecs]);
    useEffect(() => {
        setKeepaliveTimeout(String(ssh.keepaliveTimeoutSecs));
    }, [ssh.keepaliveTimeoutSecs]);
    useEffect(() => {
        setMaxReconnect(String(ssh.maxReconnectAttempts));
    }, [ssh.maxReconnectAttempts]);

    const debouncedUpdate = useCallback(
        (partial: Partial<typeof ssh>) => {
            if (debounceRef.current) clearTimeout(debounceRef.current);
            debounceRef.current = setTimeout(() => {
                void updateSettings({
                    ssh: { ...ssh, ...partial },
                });
            }, 500);
        },
        [ssh, updateSettings],
    );

    const handleUsernameChange = useCallback(
        (value: string) => {
            setDefaultUsername(value);
            debouncedUpdate({ defaultUsername: value });
        },
        [debouncedUpdate],
    );

    const handleConnTimeoutChange = useCallback(
        (value: string) => {
            setConnTimeout(value);
            const parsed = parseInt(value, 10);
            if (!isNaN(parsed) && parsed >= 1 && parsed <= 300) {
                debouncedUpdate({ connectionTimeoutSecs: parsed });
            }
        },
        [debouncedUpdate],
    );

    const handleKeepaliveIntervalChange = useCallback(
        (value: string) => {
            setKeepaliveInterval(value);
            const parsed = parseInt(value, 10);
            if (!isNaN(parsed) && parsed >= 1 && parsed <= 600) {
                debouncedUpdate({ keepaliveIntervalSecs: parsed });
            }
        },
        [debouncedUpdate],
    );

    const handleKeepaliveTimeoutChange = useCallback(
        (value: string) => {
            setKeepaliveTimeout(value);
            const parsed = parseInt(value, 10);
            if (!isNaN(parsed) && parsed >= 1 && parsed <= 300) {
                debouncedUpdate({ keepaliveTimeoutSecs: parsed });
            }
        },
        [debouncedUpdate],
    );

    const handleMaxReconnectChange = useCallback(
        (value: string) => {
            setMaxReconnect(value);
            const parsed = parseInt(value, 10);
            if (!isNaN(parsed) && parsed >= 0 && parsed <= 20) {
                debouncedUpdate({ maxReconnectAttempts: parsed });
            }
        },
        [debouncedUpdate],
    );

    const handleKeepaliveEnabledChange = useCallback(
        (checked: boolean) => {
            void updateSettings({
                ssh: { ...ssh, keepaliveEnabled: checked },
            });
        },
        [ssh, updateSettings],
    );

    const handleAutoReconnectChange = useCallback(
        (checked: boolean) => {
            void updateSettings({
                ssh: { ...ssh, autoReconnect: checked },
            });
        },
        [ssh, updateSettings],
    );

    const handleAuthMethodChange = useCallback(
        (value: string) => {
            void updateSettings({
                ssh: { ...ssh, defaultAuthMethod: value },
            });
        },
        [ssh, updateSettings],
    );

    return (
        <Card className='max-w-2xl'>
            <CardHeader>
                <CardTitle>SSH</CardTitle>
                <CardDescription>
                    Configure SSH connection defaults, keepalive, and
                    reconnection behavior.
                </CardDescription>
            </CardHeader>
            <CardContent>
                <Separator className='mb-4' />
                <FieldGroup>
                    <Field>
                        <FieldLabel htmlFor='ssh-conn-timeout'>
                            Connection timeout
                        </FieldLabel>
                        <Input
                            id='ssh-conn-timeout'
                            type='number'
                            min={1}
                            max={300}
                            className='w-24'
                            value={connTimeout}
                            onChange={(e) =>
                                handleConnTimeoutChange(e.target.value)
                            }
                        />
                        <FieldDescription>
                            Seconds to wait before aborting a connection
                            attempt (1–300).
                        </FieldDescription>
                    </Field>

                    <Field orientation='horizontal'>
                        <FieldContent>
                            <FieldTitle>Keepalive enabled</FieldTitle>
                            <FieldDescription>
                                Send periodic keepalive packets to maintain
                                the connection.
                            </FieldDescription>
                        </FieldContent>
                        <Switch
                            checked={ssh.keepaliveEnabled}
                            onCheckedChange={handleKeepaliveEnabledChange}
                        />
                    </Field>

                    <Field>
                        <FieldLabel htmlFor='ssh-keepalive-interval'>
                            Keepalive interval
                        </FieldLabel>
                        <Input
                            id='ssh-keepalive-interval'
                            type='number'
                            min={1}
                            max={600}
                            className='w-24'
                            value={keepaliveInterval}
                            onChange={(e) =>
                                handleKeepaliveIntervalChange(e.target.value)
                            }
                        />
                        <FieldDescription>
                            Seconds between keepalive packets (1–600).
                        </FieldDescription>
                    </Field>

                    <Field>
                        <FieldLabel htmlFor='ssh-keepalive-timeout'>
                            Keepalive timeout
                        </FieldLabel>
                        <Input
                            id='ssh-keepalive-timeout'
                            type='number'
                            min={1}
                            max={300}
                            className='w-24'
                            value={keepaliveTimeout}
                            onChange={(e) =>
                                handleKeepaliveTimeoutChange(e.target.value)
                            }
                        />
                        <FieldDescription>
                            Seconds to wait for a keepalive response before
                            considering the connection dead (1–300).
                        </FieldDescription>
                    </Field>

                    <Field orientation='horizontal'>
                        <FieldContent>
                            <FieldTitle>Auto reconnect</FieldTitle>
                            <FieldDescription>
                                Automatically reconnect when a session drops
                                unexpectedly. Only applies to key-based
                                authentication.
                            </FieldDescription>
                        </FieldContent>
                        <Switch
                            checked={ssh.autoReconnect}
                            onCheckedChange={handleAutoReconnectChange}
                        />
                    </Field>

                    <Field>
                        <FieldLabel htmlFor='ssh-max-reconnect'>
                            Max reconnect attempts
                        </FieldLabel>
                        <Input
                            id='ssh-max-reconnect'
                            type='number'
                            min={0}
                            max={20}
                            className='w-24'
                            value={maxReconnect}
                            onChange={(e) =>
                                handleMaxReconnectChange(e.target.value)
                            }
                        />
                        <FieldDescription>
                            Maximum number of reconnection attempts before
                            giving up (0–20).
                        </FieldDescription>
                    </Field>

                    <Field>
                        <FieldLabel>Default auth method</FieldLabel>
                        <Select
                            value={ssh.defaultAuthMethod}
                            onValueChange={handleAuthMethodChange}
                        >
                            <SelectTrigger className='w-40'>
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value='private_key'>
                                    Private key
                                </SelectItem>
                                <SelectItem value='password'>
                                    Password
                                </SelectItem>
                                <SelectItem value='agent'>
                                    SSH agent
                                </SelectItem>
                            </SelectContent>
                        </Select>
                        <FieldDescription>
                            Default authentication method for new connections.
                        </FieldDescription>
                    </Field>

                    <Field>
                        <FieldLabel htmlFor='ssh-default-username'>
                            Default username
                        </FieldLabel>
                        <Input
                            id='ssh-default-username'
                            className='w-48'
                            value={defaultUsername}
                            onChange={(e) =>
                                handleUsernameChange(e.target.value)
                            }
                        />
                        <FieldDescription>
                            Pre-fill this username when creating new profiles.
                        </FieldDescription>
                    </Field>
                </FieldGroup>
            </CardContent>
        </Card>
    );
}
