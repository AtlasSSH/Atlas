import { useEffect, useRef, useState } from 'react';
import {
    ChevronUpIcon,
    ChevronDownIcon,
    XIcon,
    TypeIcon,
    BracesIcon,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import {
    Tooltip,
    TooltipTrigger,
    TooltipContent,
} from '@/components/ui/tooltip';

interface TerminalSearchBarProps {
    onSearch: (
        query: string,
        opts: { caseSensitive: boolean; regex: boolean },
    ) => void;
    onNext: () => void;
    onPrevious: () => void;
    onClose: () => void;
    matchInfo: { resultIndex: number; resultCount: number } | null;
}

export function TerminalSearchBar({
    onSearch,
    onNext,
    onPrevious,
    onClose,
    matchInfo,
}: TerminalSearchBarProps) {
    const inputRef = useRef<HTMLInputElement>(null);
    const [query, setQuery] = useState('');
    const [caseSensitive, setCaseSensitive] = useState(false);
    const [regex, setRegex] = useState(false);

    useEffect(() => {
        inputRef.current?.focus();
    }, []);

    useEffect(() => {
        onSearch(query, { caseSensitive, regex });
    }, [query, caseSensitive, regex, onSearch]);

    const handleKeyDown = (e: React.KeyboardEvent) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            if (e.shiftKey) {
                onPrevious();
            } else {
                onNext();
            }
        } else if (e.key === 'Escape') {
            e.preventDefault();
            onClose();
        }
    };

    const matchLabel = matchInfo
        ? matchInfo.resultCount > 0
            ? `${matchInfo.resultIndex + 1}/${matchInfo.resultCount}`
            : 'No results'
        : query
          ? 'Searching...'
          : '';

    return (
        <div
            className={cn(
                'absolute top-2 right-2 z-20 flex items-center gap-1',
                'bg-popover text-popover-foreground rounded-md p-1 shadow-lg',
                'ring-border ring-1',
            )}
            onMouseDown={(e) => e.preventDefault()}
        >
            <input
                ref={inputRef}
                type='text'
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder='Search...'
                className={cn(
                    'h-7 w-44 bg-transparent px-2 text-sm outline-none',
                    'placeholder:text-muted-foreground',
                )}
            />
            <span className='text-muted-foreground mr-1 text-xs tabular-nums'>
                {matchLabel}
            </span>
            <Tooltip>
                <TooltipTrigger asChild>
                    <Button
                        variant='ghost'
                        size='icon-xs'
                        className={cn({ 'bg-accent': caseSensitive })}
                        onClick={() => setCaseSensitive((v) => !v)}
                    >
                        <TypeIcon className='size-3.5' />
                    </Button>
                </TooltipTrigger>
                <TooltipContent side='bottom'>Case sensitive</TooltipContent>
            </Tooltip>
            <Tooltip>
                <TooltipTrigger asChild>
                    <Button
                        variant='ghost'
                        size='icon-xs'
                        className={cn({ 'bg-accent': regex })}
                        onClick={() => setRegex((v) => !v)}
                    >
                        <BracesIcon className='size-3.5' />
                    </Button>
                </TooltipTrigger>
                <TooltipContent side='bottom'>Regex</TooltipContent>
            </Tooltip>
            <Tooltip>
                <TooltipTrigger asChild>
                    <Button
                        variant='ghost'
                        size='icon-xs'
                        onClick={onPrevious}
                        disabled={!matchInfo || matchInfo.resultCount === 0}
                    >
                        <ChevronUpIcon className='size-3.5' />
                    </Button>
                </TooltipTrigger>
                <TooltipContent side='bottom'>Previous match</TooltipContent>
            </Tooltip>
            <Tooltip>
                <TooltipTrigger asChild>
                    <Button
                        variant='ghost'
                        size='icon-xs'
                        onClick={onNext}
                        disabled={!matchInfo || matchInfo.resultCount === 0}
                    >
                        <ChevronDownIcon className='size-3.5' />
                    </Button>
                </TooltipTrigger>
                <TooltipContent side='bottom'>Next match</TooltipContent>
            </Tooltip>
            <Tooltip>
                <TooltipTrigger asChild>
                    <Button variant='ghost' size='icon-xs' onClick={onClose}>
                        <XIcon className='size-3.5' />
                    </Button>
                </TooltipTrigger>
                <TooltipContent side='bottom'>Close (Esc)</TooltipContent>
            </Tooltip>
        </div>
    );
}
