import { createRootRouteWithContext, Outlet } from '@tanstack/react-router';
import { TooltipProvider } from '@/components/ui/tooltip';
import { useTerminalEvents } from '@/hooks/useTerminalEvents';
import { useSessionRestore } from '@/hooks/useSessionRestore';
import {
    HostKeyDialog,
    HostKeyChangedDialog,
} from '@/components/terminal/HostKeyDialog';
import { PassphraseDialog } from '@/components/terminal/PassphraseDialog';
import type { AppRouterContext } from '../router';

export const Route = createRootRouteWithContext<AppRouterContext>()({
    component: RootLayout,
});

function RootLayout() {
    useTerminalEvents();
    useSessionRestore();

    return (
        <TooltipProvider>
            <div className='bg-background text-foreground flex h-screen w-screen flex-col overflow-hidden'>
                <Outlet />
                <HostKeyDialog />
                <HostKeyChangedDialog />
                <PassphraseDialog />
            </div>
        </TooltipProvider>
    );
}
