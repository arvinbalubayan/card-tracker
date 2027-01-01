import { bankRule } from './common';

/** BDO card charge alerts (SMS and email). */
export const bdoRule = bankRule({ id: 'bdo', bank: /\bBDO\b/ });
