import type { InboundMessage } from '../../sources/MessageSource';
import { OnDeviceAIParser } from '../OnDeviceAIParser';
import { createDefaultPipeline, ParserPipeline } from '../ParserPipeline';
import type { ParsedReceipt, ReceiptParser } from '../ReceiptParser';
import { RulesParser } from '../RulesParser';

const message: InboundMessage = {
  id: 'm1',
  sourceKind: 'sms-notification',
  sender: 'BANK',
  receivedAt: '2026-12-22T09:00:00.000Z',
  body: 'Charge of PHP 549.00 at NETFLIX on card ending 1234',
};

function receipt(source: ParsedReceipt['source'], confidence: number): ParsedReceipt {
  return {
    merchant: 'Netflix',
    amountMinor: 54900,
    currency: 'PHP',
    chargedAt: '2026-12-22T09:00:00.000Z',
    cardLast4: '1234',
    source,
    confidence,
    messageId: 'm1',
  };
}

function parser(id: string, result: ParsedReceipt | null | Error): ReceiptParser & { parse: jest.Mock } {
  return {
    id,
    parse: jest.fn(async () => {
      if (result instanceof Error) throw result;
      return result;
    }),
  };
}

describe('ParserPipeline', () => {
  it('returns the first non-null result and stops there', async () => {
    const first = parser('rules', null);
    const second = parser('on-device-ai', receipt('on-device-ai', 0.7));
    const third = parser('cloud-ai', receipt('cloud-ai', 0.9));
    const result = await new ParserPipeline([first, second, third]).parse(message);
    expect(result?.source).toBe('on-device-ai');
    expect(first.parse).toHaveBeenCalledWith(message);
    expect(second.parse).toHaveBeenCalledWith(message);
    expect(third.parse).not.toHaveBeenCalled();
  });

  it('runs parsers in order', async () => {
    const calls: string[] = [];
    const make = (id: string): ReceiptParser => ({
      id,
      parse: () => {
        calls.push(id);
        return null;
      },
    });
    await new ParserPipeline([make('a'), make('b'), make('c')]).parse(message);
    expect(calls).toEqual(['a', 'b', 'c']);
  });

  it('accepts a cloud-ai result', async () => {
    const result = await new ParserPipeline([parser('cloud', receipt('cloud-ai', 0.95))]).parse(message);
    expect(result).toEqual(receipt('cloud-ai', 0.95));
  });

  it('treats a throwing parser as no result and moves on', async () => {
    const result = await new ParserPipeline([
      parser('broken', new Error('boom')),
      parser('rules', receipt('rules', 1)),
    ]).parse(message);
    expect(result?.source).toBe('rules');
  });

  it('returns null when nothing parses', async () => {
    expect(await new ParserPipeline([parser('a', null)]).parse(message)).toBeNull();
    expect(await new ParserPipeline([]).parse(message)).toBeNull();
  });

  it('the Phase 1 stubs return null', async () => {
    expect(new RulesParser().parse(message)).toBeNull();
    expect(new OnDeviceAIParser().parse(message)).toBeNull();
    expect(await createDefaultPipeline().parse(message)).toBeNull();
  });
});
