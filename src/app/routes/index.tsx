import { createFileRoute } from '@tanstack/react-router';
import {
    ResizablePanel,
    ResizablePanelGroup,
} from '@/components/ui/resizable';
import { Sidebar } from '@/components/layout/Sidebar';
import { TabBar } from '@/components/layout/TabBar';
import { PaneLayout } from '@/components/layout/PaneLayout';
import { StatusBar } from '@/components/layout/StatusBar';

export const Route = createFileRoute('/')({
    component: WorkspacePage,
});

function WorkspacePage() {
    return (
        <ResizablePanelGroup
            orientation='horizontal'
            proportionalLayout={false}
            className='flex-1'
        >
            <ResizablePanel
                preferredSize={300}
                minSize={300}
                maxSize={500}
                className='h-full'
            >
                <Sidebar />
            </ResizablePanel>
            <ResizablePanel className='h-full flex flex-col'>
                <TabBar />
                <PaneLayout />
                <StatusBar />
            </ResizablePanel>
        </ResizablePanelGroup>
    );
}
