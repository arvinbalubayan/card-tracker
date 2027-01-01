import { serviceRule } from './common';

/** Disney+ subscription receipts. */
export const disneyPlusRule = serviceRule({
  id: 'disney-plus',
  serviceKey: 'disney-plus',
  detect: /\bdisney\s?(?:\+|plus)/i,
});
