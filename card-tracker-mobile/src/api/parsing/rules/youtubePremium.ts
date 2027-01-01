import { serviceRule } from './common';

/** YouTube Premium (and YouTube Music Premium) receipts from Google. */
export const youtubePremiumRule = serviceRule({
  id: 'youtube-premium',
  serviceKey: 'youtube-premium',
  detect: /\byoutube\s+(?:music\s+)?premium\b/i,
});
