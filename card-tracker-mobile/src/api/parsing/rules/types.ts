import type { ParsedReceipt } from '../ReceiptParser';

/** What a rule returns. The parser adds `source`, `confidence` and `messageId`. */
export type RuleResult = Omit<ParsedReceipt, 'source' | 'confidence' | 'messageId'>;

export interface RuleContext {
  /** The day the message arrived (calendar date), used when the text has no date. */
  receivedOn: string;
}

/**
 * One receipt format: a service's own receipt, or a bank's charge alert. `matches` is a cheap
 * check; `parse` returns null when the text doesn't have what the rule needs (an amount, a
 * merchant).
 */
export interface ReceiptRule {
  readonly id: string;
  readonly kind: 'bank' | 'service';
  matches(text: string): boolean;
  parse(text: string, context: RuleContext): RuleResult | null;
}
