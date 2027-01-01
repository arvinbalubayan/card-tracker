import type { InboundMessage } from '../sources/MessageSource';

export type MailProviderKind = 'gmail' | 'outlook' | 'yahoo';

export interface MailAccount {
  /** Local id of the linked account. */
  id: string;
  provider: MailProviderKind;
  address: string;
  displayName?: string;
}

/** A mail search, in the provider's own query syntax (built by the provider). */
export interface MailQuery {
  /** Free text or provider-specific filter, for example sender domains. */
  text?: string;
  senders?: string[];
}

export interface MailMessageSummary {
  id: string;
  receivedAt: string;
  sender: string;
  subject?: string;
}

/**
 * One email provider family. A provider produces `InboundMessage`s with `sourceKind: 'email'`,
 * so it is one implementation family of `MessageSource`.
 *
 * OAuth tokens are kept in secure storage only, never in the database or in logs.
 */
export interface MailProvider {
  readonly id: string;
  readonly kind: MailProviderKind;
  signIn(): Promise<MailAccount>;
  signOut(accountId: string): Promise<void>;
  /** `since` inclusive and `until` exclusive, ISO 8601. */
  listMessages(query: MailQuery, since: string, until?: string): Promise<MailMessageSummary[]>;
  getMessage(id: string): Promise<InboundMessage>;
}
