import { useSyncExternalStore } from 'react';

import type { ReceiptHints } from '../../api/parsing/hints';
import type { InboundMessage } from '../../api/sources/MessageSource';
import type { ChargeSource } from '../../constants/sources';
import type { Card } from '../cards/types';
import { analyseReceipt, readReceipt, type ReadReceipt, type ReceiptAnalysis } from './receiptService';

/**
 * In-memory preview sessions (design spec, section 2). The preview route only gets a
 * `sessionId`. A session holds the parse result and the fingerprint, never the text: the text
 * is dropped as soon as parsing ends. Sessions are cleared when the preview closes, on Reset
 * app data, and when the process ends. Nothing here is written anywhere.
 */
export type SessionState =
  | { status: 'reading' }
  | { status: 'empty' }
  | { status: 'tooLong' }
  | { status: 'unreadable'; fingerprint: string; hints: ReceiptHints }
  | { status: 'ready'; fingerprint: string; receipt: ReadReceipt; analysis: ReceiptAnalysis }
  | { status: 'error' };

export interface ReceiptSession {
  id: string;
  source: ChargeSource;
  state: SessionState;
}

const sessions = new Map<string, ReceiptSession>();
const listeners = new Set<() => void>();
let counter = 0;
let openPreview: string | null = null;

function emit(): void {
  listeners.forEach((listener) => listener());
}

export function subscribeSessions(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function createSession(source: ChargeSource): string {
  counter += 1;
  const id = `receipt-${counter}`;
  sessions.set(id, { id, source, state: { status: 'reading' } });
  emit();
  return id;
}

export function getSession(id: string): ReceiptSession | undefined {
  return sessions.get(id);
}

export function updateSession(id: string, state: SessionState): void {
  const current = sessions.get(id);
  if (!current) return;
  sessions.set(id, { ...current, state });
  emit();
}

export function clearSession(id: string): void {
  if (sessions.delete(id)) emit();
  if (openPreview === id) openPreview = null;
}

/** Reset app data. */
export function clearAllSessions(): void {
  sessions.clear();
  openPreview = null;
  emit();
}

/** The preview marks itself open while it is on screen, so a second share can ask first (F1.5). */
export function setPreviewOpen(id: string | null): void {
  openPreview = id;
}

/**
 * The preview on screen that still has something unsaved: reading, a receipt to review, or a
 * text it couldn't read (Add by hand). Final states (Already added, No text, Too long, an
 * error) have nothing to lose, so a new share replaces them without asking (N11).
 */
export function getOpenPreview(): string | null {
  if (openPreview === null) return null;
  const state = sessions.get(openPreview)?.state;
  if (!state) return null;
  const unsaved =
    state.status === 'reading' || state.status === 'unreadable' || (state.status === 'ready' && !state.analysis.duplicate);
  return unsaved ? openPreview : null;
}

export function useReceiptSession(id: string): ReceiptSession | undefined {
  return useSyncExternalStore(subscribeSessions, () => sessions.get(id));
}

/**
 * Starts a preview session for a shared or pasted message: creates the session (Reading…),
 * reads the text, then checks for a duplicate and matches the card. Returns the session id at
 * once; the message (and its text) is not kept once reading ends.
 */
export function startReading(
  message: InboundMessage,
  source: ChargeSource,
  cards: readonly Card[],
  deps: { read?: typeof readReceipt; analyse?: typeof analyseReceipt } = {},
): { sessionId: string; done: Promise<void> } {
  const read = deps.read ?? readReceipt;
  const analyse = deps.analyse ?? analyseReceipt;
  const sessionId = createSession(source);
  const done = (async () => {
    try {
      const outcome = await read(message);
      if (outcome.kind === 'empty') return updateSession(sessionId, { status: 'empty' });
      if (outcome.kind === 'tooLong') return updateSession(sessionId, { status: 'tooLong' });
      if (outcome.kind === 'unreadable') {
        return updateSession(sessionId, { status: 'unreadable', fingerprint: outcome.fingerprint, hints: outcome.hints });
      }
      const analysis = await analyse(outcome.receipt, outcome.fingerprint, cards);
      updateSession(sessionId, { status: 'ready', fingerprint: outcome.fingerprint, receipt: outcome.receipt, analysis });
    } catch {
      updateSession(sessionId, { status: 'error' });
    }
  })();
  return { sessionId, done };
}
