import { amazonPrimeRule } from './amazonPrime';
import { appleRule } from './apple';
import { bdoRule } from './bdo';
import { bpiRule } from './bpi';
import { disneyPlusRule } from './disneyPlus';
import { googlePlayRule } from './googlePlay';
import { metrobankRule } from './metrobank';
import { microsoft365Rule } from './microsoft365';
import { netflixRule } from './netflix';
import { openaiRule } from './openai';
import { securityBankRule } from './securityBank';
import { spotifyRule } from './spotify';
import type { ReceiptRule } from './types';
import { unionBankRule } from './unionBank';
import { youtubePremiumRule } from './youtubePremium';

/**
 * Every rule, in the order they are tried. Bank alerts come first: they name the merchant
 * ("at NETFLIX.COM"), so a Netflix charge alert is read as a bank alert for Netflix. Among
 * the services, the more specific ones (YouTube Premium) come before the stores that also
 * sell them (Google Play).
 */
export const RULES: readonly ReceiptRule[] = [
  bdoRule,
  bpiRule,
  metrobankRule,
  securityBankRule,
  unionBankRule,
  netflixRule,
  spotifyRule,
  youtubePremiumRule,
  disneyPlusRule,
  amazonPrimeRule,
  openaiRule,
  microsoft365Rule,
  googlePlayRule,
  appleRule,
];

export type { ReceiptRule, RuleContext, RuleResult } from './types';
