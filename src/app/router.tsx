import { createRouter } from '@tanstack/react-router';
import { routeTree } from './routeTree.gen';

export interface AppRouterContext {
    // Will be populated with IPC layer, theme, etc. in future phases
}

export const router = createRouter({
    routeTree,
    defaultPreload: 'intent',
    context: {} as AppRouterContext,
});

declare module '@tanstack/react-router' {
    interface Register {
        router: typeof router;
    }
}
