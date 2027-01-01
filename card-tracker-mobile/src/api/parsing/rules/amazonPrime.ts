import { serviceRule } from './common';

/** Amazon Prime membership charges. Ordinary Amazon orders are not matched. */
export const amazonPrimeRule = serviceRule({
  id: 'amazon-prime',
  serviceKey: 'amazon-prime',
  detect: /\b(?:amazon\s+prime|prime\s+(?:membership|video))\b/i,
});
