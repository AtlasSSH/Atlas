import { createFileRoute } from '@tanstack/react-router';
import {
    ResizableHandle,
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
        <ResizablePanelGroup orientation='horizontal' className='flex-1'>
            <ResizablePanel defaultSize='30%' minSize='15%' maxSize='35%'>
                <Sidebar />
            </ResizablePanel>
            <ResizableHandle withHandle />
            <ResizablePanel defaultSize='70%' minSize='65%'>
                <div className='flex h-full flex-col'>
                    <TabBar />
                    <PaneLayout />
                    <StatusBar />
                </div>
            </ResizablePanel>
        </ResizablePanelGroup>
    );
}
