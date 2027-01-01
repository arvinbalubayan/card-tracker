import { toDateOnly } from '../../utils/dates';
import type { InboundMessage } from '../sources/MessageSource';
import type { ParsedReceipt, ReceiptParser } from './ReceiptParser';
import { RULES, type ReceiptRule } from './rules';
import { messageText } from './text';

/**
 * Phase 2: rules for known services and Philippine bank alerts (AC3). Rule results are
 * trusted (confidence 1). The text is only read here, in memory; it is never kept.
 */
export class RulesParser implements ReceiptParser {
  readonly id = 'rules';

  constructor(private readonly rules: readonly ReceiptRule[] = RULES) {}

  parse(message: InboundMessage): ParsedReceipt | null {
    const text = messageText(message);
    if (text.length === 0) return null;
    const received = new Date(message.receivedAt);
    const receivedOn = toDateOnly(Number.isNaN(received.getTime()) ? new Date() : received);
    for (const rule of this.rules) {
      if (!rule.matches(text)) continue;
      const result = rule.parse(text, { receivedOn });
      if (result) return { ...result, source: 'rules', confidence: 1, messageId: message.id };
    }
    return null;
  }
}
