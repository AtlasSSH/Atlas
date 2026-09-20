import { describe, expect, it } from 'vitest';
import { useTerminalStore } from './terminalStore';
import type {
    HostKeyChangedEvent,
    HostKeyRequiredEvent,
    PassphraseRequiredEvent,
} from '@/types/events';

const hostKeyReq = (requestId: string): HostKeyRequiredEvent => ({
    requestId,
    hostname: 'h',
    port: 22,
    fingerprint: 'fp',
    algorithm: 'ssh-ed25519',
});

const hostKeyChangedReq = (requestId: string): HostKeyChangedEvent => ({
    requestId,
    hostname: 'h',
    port: 22,
    oldFingerprint: 'old',
    newFingerprint: 'new',
    algorithm: 'ssh-ed25519',
});

const passphraseReq = (requestId: string): PassphraseRequiredEvent => ({
    requestId,
    keyPath: '/k',
    fingerprint: 'fp',
    error: null,
});

describe('terminalStore prompt queues', () => {
    it('appends requests and shifts the head on clear', () => {
        const s = useTerminalStore.getState();
        s.setHostKeyRequest(hostKeyReq('a'));
        s.setHostKeyRequest(hostKeyReq('b'));
        s.setHostKeyChangedRequest(hostKeyChangedReq('x'));
        s.setPassphraseRequest(passphraseReq('p1'));
        s.setPassphraseRequest(passphraseReq('p2'));

        let st = useTerminalStore.getState();
        expect(st.hostKeyRequests.map((r) => r.requestId)).toEqual(['a', 'b']);
        expect(st.hostKeyChangedRequests.map((r) => r.requestId)).toEqual(['x']);
        expect(st.passphraseRequests.map((r) => r.requestId)).toEqual([
            'p1',
            'p2',
        ]);

        st.clearHostKeyRequest();
        st.clearPassphraseRequest();
        st = useTerminalStore.getState();
        expect(st.hostKeyRequests.map((r) => r.requestId)).toEqual(['b']);
        expect(st.passphraseRequests.map((r) => r.requestId)).toEqual(['p2']);
        expect(st.hostKeyChangedRequests).toHaveLength(1);

        st.clearHostKeyRequest();
        st.clearHostKeyChangedRequest();
        st.clearPassphraseRequest();
        st = useTerminalStore.getState();
        expect(st.hostKeyRequests).toHaveLength(0);
        expect(st.hostKeyChangedRequests).toHaveLength(0);
        expect(st.passphraseRequests).toHaveLength(0);
    });
});
