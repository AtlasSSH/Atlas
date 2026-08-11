import type { ComponentProps } from 'react';
import { Allotment } from 'allotment';
import { cn } from '@/lib/utils';

type ResizablePanelGroupProps = ComponentProps<typeof Allotment> & {
    orientation?: 'horizontal' | 'vertical';
    proportionalLayout?: boolean;
};

function ResizablePanelGroup({
    orientation = 'horizontal',
    proportionalLayout = true,
    className,
    ...props
}: ResizablePanelGroupProps) {
    return (
        <Allotment
            vertical={orientation === 'vertical'}
            proportionalLayout={proportionalLayout}
            className={cn(className)}
            {...props}
        />
    );
}

const ResizablePanel = Allotment.Pane;

function ResizableHandle(_props: {
    withHandle?: boolean;
    className?: string;
}) {
    return null;
}

export { ResizableHandle, ResizablePanel, ResizablePanelGroup };
