import { serviceRule } from './common';

/** Microsoft 365 (formerly Office 365) subscription receipts. */
export const microsoft365Rule = serviceRule({
  id: 'microsoft-365',
  serviceKey: 'microsoft-365',
  detect: /\b(?:microsoft|office)\s+365\b/i,
});
