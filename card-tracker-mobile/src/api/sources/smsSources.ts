import type { InboundMessage, MessageQuery, MessageSource } from './MessageSource';
import { isNotificationAccessGranted } from './notificationIntake';

/**
 * Bank texts and bank-app alerts, read through Android notification access (Bank SMS). They
 * arrive pushed, one at a time, as the listener sees them (src/features/smsAccess/smsIntake.ts),
 * so there is nothing to fetch: the source only sees new messages, and keeps none. Google Play
 * forbids READ_SMS for this app, so this is the only SMS route. Not available on iOS.
 *
 * The shared-text source is in sharedTextSource.ts.
 */
class SmsNotificationSource implements MessageSource {
  readonly id = 'sms-notification';
  readonly kind = 'sms-notification' as const;

  async isConnected(): Promise<boolean> {
    return isNotificationAccessGranted();
  }

  async fetchMessages(_query: MessageQuery): Promise<InboundMessage[]> {
    return [];
  }
}

export const smsNotificationSource: MessageSource = new SmsNotificationSource();
export { sharedTextSource } from './sharedTextSource';
