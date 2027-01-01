import { serviceRule } from './common';
import { findItemName } from './itemName';

/**
 * Receipts from Apple (App Store, iCloud+, Apple Music and other Apple subscriptions). Apple
 * bills one-off purchases too, so only a receipt that renews is a subscription.
 */
export const appleRule = serviceRule({
  id: 'apple',
  serviceKey: 'apple',
  detect: /\b(?:receipt from apple|apple receipt|apple account|apple id|app store|icloud\+?)/i,
  receiptWords: /receipt|invoice|billed|order|renews?|subscription/i,
  isSubscription: (text) => /renews?\b|subscription|monthly|yearly|annual/i.test(text),
  itemName: (text) => findItemName(text, /\bitem|\bsubscription(?! period)|\bproduct/),
});
