import { bankRule } from './common';

/** Security Bank card charge alerts. */
export const securityBankRule = bankRule({ id: 'security-bank', bank: /\bsecurity\s?bank\b/i });
