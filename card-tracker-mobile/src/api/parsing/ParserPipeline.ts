import type { InboundMessage } from '../sources/MessageSource';
import { OnDeviceAIParser } from './OnDeviceAIParser';
import type { ParsedReceipt, ReceiptParser } from './ReceiptParser';
import { RULES } from './rules';
import { RulesParser } from './RulesParser';

/**
 * Tries parsers in order and returns the first non-null result.
 * A parser that throws is treated as "could not parse" and the next one is tried.
 */
export class ParserPipeline {
  constructor(private readonly parsers: readonly ReceiptParser[]) {}

  async parse(message: InboundMessage): Promise<ParsedReceipt | null> {
    for (const parser of this.parsers) {
      let result: ParsedReceipt | null;
      try {
        result = await parser.parse(message);
      } catch {
        result = null;
      }
      if (result) return result;
    }
    return null;
  }
}

/** Rules first, then on-device AI. A CloudAIParser could be appended later. */
export function createDefaultPipeline(): ParserPipeline {
  return new ParserPipeline([new RulesParser(), new OnDeviceAIParser()]);
}

/**
 * Bank SMS: only the charge-alert rule of the bank the text came from (its sender or app), so a
 * bank text is never read as another bank's alert or as a service receipt. No AI.
 */
export function createBankAlertPipeline(ruleId: string): ParserPipeline {
  const rules = RULES.filter((rule) => rule.kind === 'bank' && rule.id === ruleId);
  return new ParserPipeline(rules.length > 0 ? [new RulesParser(rules)] : []);
}
