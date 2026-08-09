import { RouterProvider } from '@tanstack/react-router';
import { router } from './router';
import { useTheme } from '@/hooks/useTheme';

export function App() {
    useTheme();

    return <RouterProvider router={router} />;
}
