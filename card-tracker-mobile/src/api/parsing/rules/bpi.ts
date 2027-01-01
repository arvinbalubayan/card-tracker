import { bankRule } from './common';

/** BPI card charge alerts (SMS and email). */
export const bpiRule = bankRule({ id: 'bpi', bank: /\bBPI\b/ });
