import { useState, useRef, useEffect } from 'react';
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogDescription,
    DialogFooter,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { useTerminalStore } from '@/stores/terminalStore';
import { useSettingsStore } from '@/stores/settingsStore';
import { confirmPassphrase } from '@/lib/ipc';

export function PassphraseDialog() {
    const passphraseRequest = useTerminalStore(
        (s) => s.passphraseRequests[0] ?? null,
    );
    const clearPassphraseRequest = useTerminalStore(
        (s) => s.clearPassphraseRequest,
    );
    const settings = useSettingsStore((s) => s.settings);
    const updateSettings = useSettingsStore((s) => s.updateSettings);
    const [passphrase, setPassphrase] = useState('');
    const [remember, setRemember] = useState(false);
    const [loading, setLoading] = useState(false);
    const actingRef = useRef(false);
    const inputRef = useRef<HTMLInputElement>(null);

    const savedRemember = settings.ssh.rememberPassphrase;

    useEffect(() => {
        if (passphraseRequest) {
            setPassphrase('');
            setRemember(savedRemember);
        }
    }, [passphraseRequest, savedRemember]);

    // Keep focus on the passphrase field. A terminal finishing its own
    // connection can otherwise steal focus while this dialog is open.
    useEffect(() => {
        if (!passphraseRequest) return;
        const frame = requestAnimationFrame(() => inputRef.current?.focus());
        return () => cancelAnimationFrame(frame);
    }, [passphraseRequest]);

    const resetState = () => {
        setPassphrase('');
        setRemember(savedRemember);
    };

    const handleSubmit = async () => {
        if (!passphraseRequest || actingRef.current) return;
        actingRef.current = true;
        setLoading(true);
        try {
            if (remember !== savedRemember) {
                await updateSettings({
                    ssh: { ...settings.ssh, rememberPassphrase: remember },
                });
            }
            await confirmPassphrase(
                passphraseRequest.requestId,
                passphrase,
                remember,
            );
        } finally {
            setLoading(false);
            resetState();
            clearPassphraseRequest();
            actingRef.current = false;
        }
    };

    const handleCancel = async () => {
        if (!passphraseRequest || actingRef.current) return;
        actingRef.current = true;
        setLoading(true);
        try {
            await confirmPassphrase(passphraseRequest.requestId, null, false);
        } finally {
            setLoading(false);
            resetState();
            clearPassphraseRequest();
            actingRef.current = false;
        }
    };

    return (
        <Dialog
            open={!!passphraseRequest}
            onOpenChange={(open) => {
                if (!open && !actingRef.current && passphraseRequest) {
                    void handleCancel();
                }
            }}
        >
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>Passphrase Required</DialogTitle>
                    <DialogDescription asChild>
                        <div className='space-y-1'>
                            <p>
                                A passphrase is required to decrypt the SSH
                                private key.
                            </p>
                            <p className='text-muted-foreground font-mono text-xs'>
                                {passphraseRequest?.keyPath}
                            </p>
                        </div>
                    </DialogDescription>
                </DialogHeader>
                <div className='space-y-4 py-2'>
                    {passphraseRequest?.error && (
                        <p className='text-destructive text-sm'>
                            {passphraseRequest.error}
                        </p>
                    )}
                    <div className='space-y-2'>
                        <Label htmlFor='passphrase'>Passphrase</Label>
                        <Input
                            id='passphrase'
                            ref={inputRef}
                            type='password'
                            value={passphrase}
                            onChange={(e) => setPassphrase(e.target.value)}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter' && passphrase) {
                                    void handleSubmit();
                                }
                            }}
                            autoFocus
                        />
                    </div>
                    <div className='flex items-center gap-2'>
                        <Checkbox
                            id='remember-passphrase'
                            checked={remember}
                            onCheckedChange={(v) => setRemember(v === true)}
                        />
                        <Label
                            htmlFor='remember-passphrase'
                            className='text-muted-foreground text-sm font-normal'
                        >
                            Remember passphrase for this session
                        </Label>
                    </div>
                </div>
                <DialogFooter>
                    <Button
                        variant='ghost'
                        disabled={loading}
                        onClick={() => void handleCancel()}
                    >
                        Cancel
                    </Button>
                    <Button
                        disabled={loading || !passphrase}
                        onClick={() => void handleSubmit()}
                    >
                        Unlock
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
