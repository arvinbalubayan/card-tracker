import { bankRule } from './common';

/**
 * UnionBank card charge alerts. Some say "…was used to pay PHP 2,315.50 to LAZADA on…": the
 * merchant follows "to" and a name, not "to pay".
 */
export const unionBankRule = bankRule({
  id: 'unionbank',
  bank: /\bunion\s?bank\b/i,
  merchantLeads: [/\bat\b/i, /\bmerchant:/i, /\bto(?=\s+[A-Z0-9*])/],
});
