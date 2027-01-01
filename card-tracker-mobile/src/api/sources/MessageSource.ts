/**
 * A generic source of inbound messages that may contain receipts or charge alerts.
 *
 * - `email`: an email account behind a `MailProvider` (Gmail, Outlook, Yahoo). Phase 2 and 4.
 * - `sms-notification`: bank texts and charge alerts read from notifications as they arrive,
 *   through Android notification access. Phase 4. (Google Play forbids READ_SMS for this app.)
 * - `shared-text`: a text the user shares to Card Tracker from another app, or pastes. Phase 2.
 *   Charges record which of the two it was (`shared-text` or `pasted-text`, constants/sources).
 *
 * All messages are read and processed on the device only.
 */
export type MessageSourceKind = 'email' | 'sms-notification' | 'shared-text';

export interface InboundMessage {
  /** Stable id within its source (email message id, notification key, share id). */
  id: string;
  sourceKind: MessageSourceKind;
  /** Email address, SMS sender id, or the app that posted the notification. */
  sender: string;
  /** ISO 8601 timestamp. */
  receivedAt: string;
  /** Emails only. */
  subject?: string;
  /** Plain-text body. */
  body: string;
  /** The source refused the text as too long without passing it on; `body` is then empty. */
  tooLong?: boolean;
}

export interface MessageQuery {
  /** Inclusive lower bound, ISO 8601. */
  since: string;
  /** Exclusive upper bound, ISO 8601. */
  until?: string;
}

export interface MessageSource {
  /** Unique id, for example the email account id. */
  readonly id: string;
  readonly kind: MessageSourceKind;
  /** Whether the user has granted access (signed in, notification access on, and so on). */
  isConnected(): Promise<boolean>;
  /** Messages received in the window. Sources that only see new messages return those. */
  fetchMessages(query: MessageQuery): Promise<InboundMessage[]>;
}
