import type { InboundMessage, MessageQuery, MessageSource } from './MessageSource';
import { isShareIntakeAvailable, takeSharedText } from './shareIntent';

let shareCount = 0;

/**
 * "Share to Card Tracker" (AC1): the text shared from another app, as an InboundMessage.
 * `fetchMessages` takes the waiting share, so it is read once. Call it only after the app is
 * unlocked: ShareIntentHandler is mounted inside LockGate for that reason.
 */
class SharedTextSource implements MessageSource {
  readonly id = 'shared-text';
  readonly kind = 'shared-text' as const;

  async isConnected(): Promise<boolean> {
    return isShareIntakeAvailable();
  }

  async fetchMessages(_query?: MessageQuery): Promise<InboundMessage[]> {
    const share = takeSharedText();
    if (!share) return [];
    shareCount += 1;
    return [
      {
        id: `share-${Date.now()}-${shareCount}`,
        sourceKind: 'shared-text',
        sender: '',
        receivedAt: new Date().toISOString(),
        subject: share.subject ?? undefined,
        body: share.text,
        tooLong: share.tooLong === true,
      },
    ];
  }
}

export const sharedTextSource: MessageSource = new SharedTextSource();

/** A pasted text, read through the same pipeline as a share (AC2). */
export function pastedMessage(text: string): InboundMessage {
  shareCount += 1;
  return {
    id: `paste-${Date.now()}-${shareCount}`,
    sourceKind: 'shared-text',
    sender: '',
    receivedAt: new Date().toISOString(),
    body: text,
  };
}
