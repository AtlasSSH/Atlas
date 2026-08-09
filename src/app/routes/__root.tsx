import { createRootRouteWithContext, Outlet } from '@tanstack/react-router';
import { TooltipProvider } from '@/components/ui/tooltip';
import type { AppRouterContext } from '../router';

export const Route = createRootRouteWithContext<AppRouterContext>()({
    component: RootLayout,
});

function RootLayout() {
    return (
        <TooltipProvider>
            <div className='bg-background text-foreground flex h-screen w-screen flex-col overflow-hidden'>
                <Outlet />
            </div>
        </TooltipProvider>
    );
}
