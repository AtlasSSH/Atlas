import { useEffect } from 'react';
import { createRootRouteWithContext, Outlet } from '@tanstack/react-router';
import { TooltipProvider } from '@/components/ui/tooltip';
import { useTerminalEvents } from '@/hooks/useTerminalEvents';
import { useTransferEvents } from '@/hooks/useTransferEvents';
import { useSessionRestore } from '@/hooks/useSessionRestore';
import { useSyncEvents } from '@/hooks/useSyncEvents';
import {
    HostKeyDialog,
    HostKeyChangedDialog,
} from '@/components/terminal/HostKeyDialog';
import { PassphraseDialog } from '@/components/terminal/PassphraseDialog';
import { UpdateDialog } from '@/components/UpdateDialog';
import { EnvironmentPickerDialog } from '@/components/layout/EnvironmentPickerDialog';
import { Toaster } from '@/components/ui/sonner';
import { useSettingsStore } from '@/stores/settingsStore';
import { useSyncStore } from '@/stores/syncStore';
import { useRefreshStore } from '@/stores/refreshStore';
import { useTheme } from '@/components/theme-provider';
import { TitleBarChrome } from '@/components/layout/TitleBarChrome';
import type { AppRouterContext } from '../router';

export const Route = createRootRouteWithContext<AppRouterContext>()({
    component: RootLayout,
});

function RootLayout() {
    useTerminalEvents();
    useTransferEvents();
    useSessionRestore();
    useSyncEvents();
    const { setTheme } = useTheme();

    useEffect(() => {
        void useSettingsStore
            .getState()
            .loadSettings()
            .then(() => {
                const { settings } = useSettingsStore.getState();
                const theme = settings.appearance.theme;
                if (
                    theme === 'light' ||
                    theme === 'dark' ||
                    theme === 'system'
                ) {
                    setTheme(theme);
                }
            });
        void useSyncStore.getState().loadConfig();
    }, [setTheme]);

    const settingsVersion = useRefreshStore((s) => s.settingsVersion);
    useEffect(() => {
        if (settingsVersion > 0) {
            void useSettingsStore.getState().loadSettings();
        }
    }, [settingsVersion]);

    return (
        <TooltipProvider>
            <div className='bg-background text-foreground flex h-screen w-screen flex-col overflow-hidden'>
                <TitleBarChrome />
                <Outlet />
                <HostKeyDialog />
                <HostKeyChangedDialog />
                <PassphraseDialog />
                <EnvironmentPickerDialog />
                <UpdateDialog />
                <Toaster />
            </div>
        </TooltipProvider>
    );
}
