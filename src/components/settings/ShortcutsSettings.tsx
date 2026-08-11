import { useCallback } from 'react';
import {
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
} from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useSettingsStore } from '@/stores/settingsStore';

export function ShortcutsSettings() {
    const shortcuts = useSettingsStore((s) => s.settings.shortcuts);
    const updateSettings = useSettingsStore((s) => s.updateSettings);

    const handleKeyChange = useCallback(
        (key: 'reconnectKey' | 'closeTabKey' | 'searchKey', value: string) => {
            const normalized = value.toLowerCase().slice(0, 1);
            if (/^[a-z0-9]$/.test(normalized) || normalized === '') {
                void updateSettings({
                    shortcuts: { ...shortcuts, [key]: normalized },
                });
            }
        },
        [shortcuts, updateSettings],
    );

    return (
        <Card className="max-w-2xl">
            <CardHeader>
                <CardTitle>Shortcuts</CardTitle>
                <CardDescription>
                    Configure keyboard shortcuts for terminal session actions.
                    These keys are active when a terminal session has ended.
                    Press the key while the exited terminal is focused.
                </CardDescription>
            </CardHeader>
            <CardContent>
                <Separator className="mb-4" />
                <div className="space-y-4">
                    <div className="flex items-center justify-between gap-4">
                        <div className="flex flex-col gap-1">
                            <Label htmlFor="reconnect-key">Reconnect key</Label>
                            <p className="text-muted-foreground text-xs">
                                Press this key to reconnect an exited SSH
                                session.
                            </p>
                        </div>
                        <Input
                            id="reconnect-key"
                            className="w-16 text-center font-mono uppercase"
                            maxLength={1}
                            value={shortcuts.reconnectKey}
                            onChange={(e) =>
                                handleKeyChange(
                                    'reconnectKey',
                                    e.target.value,
                                )
                            }
                        />
                    </div>
                    <Separator />
                    <div className="flex items-center justify-between gap-4">
                        <div className="flex flex-col gap-1">
                            <Label htmlFor="close-tab-key">Close tab key</Label>
                            <p className="text-muted-foreground text-xs">
                                Press this key to close the current tab when a
                                session has ended.
                            </p>
                        </div>
                        <Input
                            id="close-tab-key"
                            className="w-16 text-center font-mono uppercase"
                            maxLength={1}
                            value={shortcuts.closeTabKey}
                            onChange={(e) =>
                                handleKeyChange(
                                    'closeTabKey',
                                    e.target.value,
                                )
                            }
                        />
                    </div>
                    <Separator />
                    <div className="flex items-center justify-between gap-4">
                        <div className="flex flex-col gap-1">
                            <Label htmlFor="search-key">Search key</Label>
                            <p className="text-muted-foreground text-xs">
                                Press Ctrl+Shift+this key to search in the
                                terminal.
                            </p>
                        </div>
                        <Input
                            id="search-key"
                            className="w-16 text-center font-mono uppercase"
                            maxLength={1}
                            value={shortcuts.searchKey}
                            onChange={(e) =>
                                handleKeyChange(
                                    'searchKey',
                                    e.target.value,
                                )
                            }
                        />
                    </div>
                </div>
            </CardContent>
        </Card>
    );
}
