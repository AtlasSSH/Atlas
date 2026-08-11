import { memo } from 'react';
import type { ColumnWidths } from '@/types/domain';

type ColumnKey = keyof ColumnWidths;

interface ResizeHandleProps {
    columnKey: ColumnKey;
    onMouseDown: (columnKey: ColumnKey, e: React.MouseEvent) => void;
    onDoubleClick: (columnKey: ColumnKey) => void;
}

function ResizeHandleImpl({
    columnKey,
    onMouseDown,
    onDoubleClick,
}: ResizeHandleProps) {
    return (
        <div
            className='group absolute top-0 -right-1.5 h-full w-3 cursor-col-resize'
            onMouseDown={(e) => onMouseDown(columnKey, e)}
            onDoubleClick={() => onDoubleClick(columnKey)}
        >
            <div className='bg-border/40 group-hover:bg-primary/60 absolute top-0 left-1/2 h-full w-px -translate-x-1/2 group-hover:w-0.5' />
        </div>
    );
}

export const ResizeHandle = memo(ResizeHandleImpl);
