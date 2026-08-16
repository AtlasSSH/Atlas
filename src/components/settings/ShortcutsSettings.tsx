import { useCallback } from 'react';
import { Input } from '@/components/ui/input';
import {
    Field,
    FieldContent,
    FieldDescription,
    FieldGroup,
    FieldSeparator,
    FieldTitle,
} from '@/components/ui/field';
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
        <FieldGroup>
            <Field orientation='horizontal'>
                <FieldContent>
                    <FieldTitle>Reconnect key</FieldTitle>
                    <FieldDescription>
                        Press this key to reconnect an exited SSH session.
                    </FieldDescription>
                </FieldContent>
                <Input
                    className='w-16 text-center font-mono uppercase'
                    maxLength={1}
                    value={shortcuts.reconnectKey}
                    onChange={(e) =>
                        handleKeyChange('reconnectKey', e.target.value)
                    }
                />
            </Field>

            <FieldSeparator />

            <Field orientation='horizontal'>
                <FieldContent>
                    <FieldTitle>Close tab key</FieldTitle>
                    <FieldDescription>
                        Press this key to close the current tab when a session
                        has ended.
                    </FieldDescription>
                </FieldContent>
                <Input
                    className='w-16 text-center font-mono uppercase'
                    maxLength={1}
                    value={shortcuts.closeTabKey}
                    onChange={(e) =>
                        handleKeyChange('closeTabKey', e.target.value)
                    }
                />
            </Field>

            <FieldSeparator />

            <Field orientation='horizontal'>
                <FieldContent>
                    <FieldTitle>Search key</FieldTitle>
                    <FieldDescription>
                        Press Ctrl+Shift+this key to search in the terminal.
                    </FieldDescription>
                </FieldContent>
                <Input
                    className='w-16 text-center font-mono uppercase'
                    maxLength={1}
                    value={shortcuts.searchKey}
                    onChange={(e) =>
                        handleKeyChange('searchKey', e.target.value)
                    }
                />
            </Field>
        </FieldGroup>
    );
}
