import type { InboundMessage } from '../sources/MessageSource';

/** Longest text Card Tracker reads from a share or a paste (AC2). */
export const RECEIPT_TEXT_MAX = 20_000;

/** The subject (when there is one) and the body, with spaces and line breaks tidied. */
export function messageText(message: Pick<InboundMessage, 'subject' | 'body'>): string {
  return [message.subject, message.body]
    .filter((part): part is string => typeof part === 'string' && part.trim().length > 0)
    .join('\n')
    .replace(/\r\n?/g, '\n')
    .replace(/[\u00a0\u2007\u202f]/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

/**
 * The text used for the duplicate fingerprint (AC9): Unicode-normalised, lower case, with all
 * runs of white space collapsed, so the same message shared twice gives the same value.
 */
export function normaliseForFingerprint(text: string): string {
  return text.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
}

export type TextCheck = 'ok' | 'empty' | 'tooLong';

export function checkReceiptText(text: string): TextCheck {
  if (text.trim().length === 0) return 'empty';
  if (text.length > RECEIPT_TEXT_MAX) return 'tooLong';
  return 'ok';
}
