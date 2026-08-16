import { TerminalIcon } from 'lucide-react';
import {
    useTabStore,
    type PaneNode,
    type PaneLeaf,
    type PaneSplit,
} from '@/stores/tabStore';
import { TerminalView } from '@/components/terminal/TerminalView';
import { ResizablePanel, ResizablePanelGroup } from '@/components/ui/resizable';
import {
    Empty,
    EmptyContent,
    EmptyDescription,
    EmptyHeader,
    EmptyMedia,
    EmptyTitle,
} from '@/components/ui/empty';
import { cn } from '@/lib/utils';

function PaneLeafView({
    pane,
    onFocus,
    isActive,
}: {
    pane: PaneLeaf;
    onFocus: (paneId: string) => void;
    isActive: boolean;
}) {
    return (
        <div
            className='bg-background h-full overflow-hidden'
            onMouseDown={() => onFocus(pane.id)}
        >
            <TerminalView sessionId={pane.sessionId} isActive={isActive} />
        </div>
    );
}

function PaneSplitView({
    pane,
    onFocus,
    isActive,
}: {
    pane: PaneSplit;
    onFocus: (paneId: string) => void;
    isActive: boolean;
}) {
    const direction =
        pane.direction === 'horizontal' ? 'horizontal' : 'vertical';

    return (
        <ResizablePanelGroup orientation={direction} className='h-full w-full'>
            {pane.children.map((child) => (
                <ResizablePanel key={child.id} minSize={100}>
                    <PaneNodeView
                        node={child}
                        onFocus={onFocus}
                        isActive={isActive}
                    />
                </ResizablePanel>
            ))}
        </ResizablePanelGroup>
    );
}

function PaneNodeView({
    node,
    onFocus,
    isActive,
}: {
    node: PaneNode;
    onFocus: (paneId: string) => void;
    isActive: boolean;
}) {
    if (node.type === 'leaf') {
        return (
            <PaneLeafView
                pane={node as PaneLeaf}
                onFocus={onFocus}
                isActive={isActive}
            />
        );
    }
    return (
        <PaneSplitView
            pane={node as PaneSplit}
            onFocus={onFocus}
            isActive={isActive}
        />
    );
}

export function PaneLayout() {
    const activeTabId = useTabStore((s) => s.activeTabId);
    const tabs = useTabStore((s) => s.tabs);
    const setActivePane = useTabStore((s) => s.setActivePane);

    const tabsWithLayout = tabs.filter((t) => t.paneLayout);

    if (tabsWithLayout.length === 0) {
        return (
            <div
                className={cn(
                    'bg-background flex flex-1 items-center justify-center',
                )}
            >
                <Empty>
                    <EmptyHeader>
                        <EmptyMedia variant='icon'>
                            <TerminalIcon />
                        </EmptyMedia>
                        <EmptyTitle>No terminal open</EmptyTitle>
                        <EmptyDescription>
                            Connect to a server or open a local terminal to get
                            started.
                        </EmptyDescription>
                    </EmptyHeader>
                    <EmptyContent />
                </Empty>
            </div>
        );
    }

    return (
        <div className='bg-background relative flex-1 overflow-hidden'>
            {tabsWithLayout.map((tab) => (
                <div
                    key={tab.id}
                    className={cn(
                        'absolute inset-0',
                        tab.id === activeTabId
                            ? 'z-10'
                            : 'pointer-events-none invisible z-0',
                    )}
                >
                    <PaneNodeView
                        node={tab.paneLayout!}
                        onFocus={setActivePane}
                        isActive={tab.id === activeTabId}
                    />
                </div>
            ))}
        </div>
    );
}
