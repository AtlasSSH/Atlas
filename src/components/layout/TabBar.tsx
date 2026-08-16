import {
    DndContext,
    DragOverlay,
    PointerSensor,
    KeyboardSensor,
    useSensor,
    useSensors,
    closestCenter,
    type DragStartEvent,
    type DragEndEvent,
} from '@dnd-kit/core';
import {
    SortableContext,
    horizontalListSortingStrategy,
    sortableKeyboardCoordinates,
} from '@dnd-kit/sortable';
import { restrictToHorizontalAxis } from '@dnd-kit/modifiers';
import { useState } from 'react';
import { Tabs, TabsList } from '@/components/ui/tabs';
import { TerminalIcon } from 'lucide-react';
import { useTabStore } from '@/stores/tabStore';
import {
    SortableTabTrigger,
    TabTriggerContent,
} from '@/components/layout/SortableTabTrigger';

export function TabBar() {
    const tabs = useTabStore((s) => s.tabs);
    const activeTabId = useTabStore((s) => s.activeTabId);
    const switchTab = useTabStore((s) => s.switchTab);
    const closeTab = useTabStore((s) => s.closeTab);
    const reorderTabs = useTabStore((s) => s.reorderTabs);
    const [activeDragId, setActiveDragId] = useState<string | null>(null);
    const activeDragTab = tabs.find((t) => t.id === activeDragId) ?? null;

    const sensors = useSensors(
        useSensor(PointerSensor, {
            activationConstraint: { distance: 5 },
        }),
        useSensor(KeyboardSensor, {
            coordinateGetter: sortableKeyboardCoordinates,
        }),
    );

    function handleDragStart(event: DragStartEvent) {
        setActiveDragId(event.active.id as string);
    }

    function handleDragEnd(event: DragEndEvent) {
        const { active, over } = event;
        setActiveDragId(null);
        if (!over || active.id === over.id) return;
        reorderTabs(active.id as string, over.id as string);
    }

    return (
        <Tabs value={activeTabId ?? undefined} onValueChange={switchTab}>
            <div className='bg-muted/30 border-border flex items-end gap-1 border-b px-1 pt-0'>
                <TabsList className='h-9'>
                    {tabs.length === 0 ? (
                        <div className='flex items-center gap-2 px-3'>
                            <TerminalIcon className='text-muted-foreground size-4' />
                            <span className='text-muted-foreground text-sm'>
                                No tabs open
                            </span>
                        </div>
                    ) : (
                        <DndContext
                            sensors={sensors}
                            collisionDetection={closestCenter}
                            modifiers={[restrictToHorizontalAxis]}
                            onDragStart={handleDragStart}
                            onDragEnd={handleDragEnd}
                        >
                            <SortableContext
                                items={tabs.map((t) => t.id)}
                                strategy={horizontalListSortingStrategy}
                            >
                                {tabs.map((tab) => (
                                    <SortableTabTrigger
                                        key={tab.id}
                                        tab={tab}
                                        onClose={closeTab}
                                    />
                                ))}
                            </SortableContext>
                            <DragOverlay dropAnimation={null}>
                                {activeDragTab ? (
                                    <TabTriggerContent
                                        tab={activeDragTab}
                                        onClose={closeTab}
                                    />
                                ) : null}
                            </DragOverlay>
                        </DndContext>
                    )}
                </TabsList>
            </div>
        </Tabs>
    );
}
