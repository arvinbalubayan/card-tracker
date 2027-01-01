import type { MailProvider, MailProviderKind } from './MailProvider';

/** No providers in Phase 1. Gmail arrives in Phase 2, Outlook and Yahoo in Phase 4. */
const providers: readonly MailProvider[] = [];

export function getMailProviders(): readonly MailProvider[] {
  return providers;
}

export function getMailProvider(kind: MailProviderKind): MailProvider | undefined {
  return providers.find((p) => p.kind === kind);
}
