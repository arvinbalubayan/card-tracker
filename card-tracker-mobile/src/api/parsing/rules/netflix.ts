import { serviceRule } from './common';

/** Netflix membership receipts. */
export const netflixRule = serviceRule({ id: 'netflix', serviceKey: 'netflix', detect: /\bnetflix\b/i });
