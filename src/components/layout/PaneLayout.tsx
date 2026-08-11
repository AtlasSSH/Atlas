import { TerminalIcon } from 'lucide-react';
import { useTabStore, type PaneNode, type PaneLeaf, type PaneSplit } from '@/stores/tabStore';
import { TerminalView } from '@/components/terminal/TerminalView';
import {
    ResizableHandle,
    ResizablePanel,
    ResizablePanelGroup,
} from '@/components/ui/resizable';
import { cn } from '@/lib/utils';

function PaneLeafView({ pane }: { pane: PaneLeaf }) {
    return (
        <div className="bg-background h-full overflow-hidden">
            <TerminalView sessionId={pane.sessionId} />
        </div>
    );
}

function PaneSplitView({ pane }: { pane: PaneSplit }) {
    const direction = pane.direction === 'horizontal' ? 'horizontal' : 'vertical';

    return (
        <ResizablePanelGroup
            orientation={direction}
            className="h-full w-full"
        >
            {pane.children.map((child, i) => (
                <div key={child.id} className="contents">
                    <ResizablePanel
                        defaultSize={`${(100 / pane.children.length).toFixed(2)}%`}
                        minSize="10%"
                    >
                        <PaneNodeView node={child} />
                    </ResizablePanel>
                    {i < pane.children.length - 1 && <ResizableHandle withHandle />}
                </div>
            ))}
        </ResizablePanelGroup>
    );
}

function PaneNodeView({ node }: { node: PaneNode }) {
    if (node.type === 'leaf') {
        return <PaneLeafView pane={node as PaneLeaf} />;
    }
    return <PaneSplitView pane={node as PaneSplit} />;
}

export function PaneLayout() {
    const activeTabId = useTabStore((s) => s.activeTabId);
    const tabs = useTabStore((s) => s.tabs);
    const activeTab = tabs.find((t) => t.id === activeTabId);

    if (!activeTab || !activeTab.paneLayout) {
        return (
            <div className={cn('bg-background flex flex-1 items-center justify-center')}>
                <div className="flex flex-col items-center gap-3 text-center">
                    <TerminalIcon className="text-muted-foreground size-12" />
                    <div>
                        <p className="text-muted-foreground text-sm font-medium">
                            No terminal open
                        </p>
                        <p className="text-muted-foreground text-xs">
                            Connect to a server or open a local terminal to get
                            started.
                        </p>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div className="bg-background flex-1 overflow-hidden">
            <PaneNodeView node={activeTab.paneLayout} />
        </div>
    );
}
