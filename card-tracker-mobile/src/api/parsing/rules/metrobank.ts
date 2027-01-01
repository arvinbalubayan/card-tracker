import { bankRule } from './common';

/** Metrobank card charge alerts. Some name the merchant after "Merchant:". */
export const metrobankRule = bankRule({
  id: 'metrobank',
  bank: /\bmetrobank\b/i,
  merchantLeads: [/\bat\b/i, /\bmerchant:/i],
});
