import type { InboundMessage } from '../../../api/sources/MessageSource';
import { clearAllSessions, clearSession, getOpenPreview, getSession, setPreviewOpen, startReading } from '../receiptSession';

const SECRET = 'Made-up text: Netflix ₱549.00 on December 20, 2026, Visa •••• 1234. Reference SAMPLE-0001.';

function message(body: string): InboundMessage {
  return { id: 'm', sourceKind: 'shared-text', sender: '', receivedAt: '2026-12-23T00:00:00.000Z', body };
}

afterEach(() => clearAllSessions());

describe('receipt sessions (design spec 2)', () => {
  it('keeps the parsed result and the fingerprint, never the text', async () => {
    const analyse = jest.fn(async () => ({ duplicate: null, match: { cardId: null, reason: 'no-digits' as const, matchCount: 0 } }));
    const { sessionId, done } = startReading(message(SECRET), 'pasted-text', [], { analyse });
    expect(getSession(sessionId)?.state).toEqual({ status: 'reading' });
    await done;
    const session = getSession(sessionId);
    expect(session?.source).toBe('pasted-text');
    expect(JSON.stringify(session)).not.toContain('SAMPLE-0001');
    expect(JSON.stringify(session)).not.toContain(SECRET);
  });

  it('reports a failed read as an error', async () => {
    const read = jest.fn(async () => {
      throw new Error('boom');
    });
    const { sessionId, done } = startReading(message(SECRET), 'shared-text', [], { read });
    await done;
    expect(getSession(sessionId)?.state).toEqual({ status: 'error' });
  });

  it('clears one session, and all of them on reset', async () => {
    const a = startReading(message('   '), 'shared-text', []);
    const b = startReading(message('   '), 'shared-text', []);
    await Promise.all([a.done, b.done]);
    expect(getSession(a.sessionId)?.state).toEqual({ status: 'empty' });
    setPreviewOpen(a.sessionId);
    clearSession(a.sessionId);
    expect(getSession(a.sessionId)).toBeUndefined();
    expect(getOpenPreview()).toBeNull();
    clearAllSessions();
    expect(getSession(b.sessionId)).toBeUndefined();
  });
});
