import { serviceRule } from './common';
import { findItemName } from './itemName';

/**
 * Google Play receipts. Play sells one-off purchases too, so a receipt is a subscription only
 * when it says so. The item bought (an app or its plan) names the charge.
 */
export const googlePlayRule = serviceRule({
  id: 'google-play',
  serviceKey: 'google-play',
  detect: /\bgoogle\s+play\b/i,
  receiptWords: /receipt|order|purchase|subscription|thank/i,
  isSubscription: (text) => /subscription|auto-?renew|renews?\b|recurring|per month|per year|\/\s?(?:mo|yr)\b/i.test(text),
  itemName: (text) => findItemName(text, /\bitem|\bproduct|\bsubscription(?! period)/),
});
