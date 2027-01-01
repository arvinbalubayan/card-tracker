import type { InboundMessage } from '../../../api/sources/MessageSource';
import {
  clearAllSessions,
  clearSession,
  createSession,
  getOpenPreview,
  getSession,
  setPreviewOpen,
  startReading,
  subscribeSessions,
  updateSession,
} from '../receiptSession';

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

describe('receipt session edge cases', () => {
  const fingerprint = 'f'.repeat(64);

  it('ignores an update for a session that was cleared', () => {
    const id = createSession('shared-text');
    clearSession(id);
    updateSession(id, { status: 'empty' });
    expect(getSession(id)).toBeUndefined();
  });

  it('reports a text that is too long, or one it could not read', async () => {
    const tooLong = startReading(message('x'), 'shared-text', [], { read: async () => ({ kind: 'tooLong' }) });
    const unreadable = startReading(message('x'), 'shared-text', [], {
      read: async () => ({ kind: 'unreadable', fingerprint, hints: {} as never }),
    });
    await Promise.all([tooLong.done, unreadable.done]);
    expect(getSession(tooLong.sessionId)?.state).toEqual({ status: 'tooLong' });
    expect(getSession(unreadable.sessionId)?.state).toMatchObject({ status: 'unreadable', fingerprint });
  });

  it('asks before replacing an open preview only while it has something unsaved', () => {
    const id = createSession('shared-text');
    setPreviewOpen(id);
    expect(getOpenPreview()).toBe(id);
    updateSession(id, { status: 'unreadable', fingerprint, hints: {} as never });
    expect(getOpenPreview()).toBe(id);
    const ready = (duplicate: unknown) =>
      ({ status: 'ready', fingerprint, receipt: {}, analysis: { duplicate, match: {} } }) as never;
    updateSession(id, ready(null));
    expect(getOpenPreview()).toBe(id);
    updateSession(id, ready({ kind: 'exact' }));
    expect(getOpenPreview()).toBeNull();
    updateSession(id, { status: 'tooLong' });
    expect(getOpenPreview()).toBeNull();
    setPreviewOpen('receipt-gone');
    expect(getOpenPreview()).toBeNull();
    setPreviewOpen(null);
    expect(getOpenPreview()).toBeNull();
  });

  it('tells listeners about changes until they unsubscribe', () => {
    const listener = jest.fn();
    const stop = subscribeSessions(listener);
    const id = createSession('pasted-text');
    expect(listener).toHaveBeenCalledTimes(1);
    stop();
    clearSession(id);
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
