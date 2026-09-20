import { describe, expect, it } from 'vitest';
import { resolvePaneSessionId, type PaneNode } from './tabStore';

const leaf = (id: string, sessionId: string): PaneNode => ({
    type: 'leaf',
    id,
    sessionId,
    contentType: 'terminal',
});

const split: PaneNode = {
    type: 'split',
    id: 's',
    direction: 'horizontal',
    ratio: 0.5,
    children: [leaf('p1', 'sess-1'), leaf('p2', 'sess-2')],
};

describe('resolvePaneSessionId', () => {
    it('returns null when there is no pane layout', () => {
        expect(resolvePaneSessionId(null, undefined)).toBeNull();
        expect(resolvePaneSessionId(null, 'p1')).toBeNull();
    });

    it('returns the session id of a single leaf', () => {
        expect(resolvePaneSessionId(leaf('p', 'sess-x'), undefined)).toBe(
            'sess-x',
        );
    });

    it('returns the focused pane session id in a split', () => {
        expect(resolvePaneSessionId(split, 'p2')).toBe('sess-2');
    });

    it('falls back to the first leaf session id', () => {
        expect(resolvePaneSessionId(split, undefined)).toBe('sess-1');
        expect(resolvePaneSessionId(split, 'missing')).toBe('sess-1');
    });
});
