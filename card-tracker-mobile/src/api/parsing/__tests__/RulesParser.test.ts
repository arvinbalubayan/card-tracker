import type { InboundMessage } from '../../sources/MessageSource';
import { RulesParser } from '../RulesParser';
import { RULES } from '../rules';
import { FIXTURES } from './fixtures';

function message(text: string, subject?: string): InboundMessage {
  return {
    id: 'share-1',
    sourceKind: 'shared-text',
    sender: '',
    receivedAt: '2026-12-22T09:00:00.000Z',
    subject,
    body: text,
  };
}

const parser = new RulesParser();

describe('RulesParser rules (AC3)', () => {
  it('has fixtures for every rule, at least two each', () => {
    for (const rule of RULES) {
      expect(FIXTURES[rule.id]?.length ?? 0).toBeGreaterThanOrEqual(2);
    }
  });

  for (const rule of RULES) {
    describe(rule.id, () => {
      for (const fixture of FIXTURES[rule.id] ?? []) {
        it(fixture.name, () => {
          const fullText = [fixture.subject, fixture.text].filter(Boolean).join('\n');
          // The parser picks this rule, not an earlier one.
          const first = RULES.find((r) => r.matches(fullText));
          expect(first?.id).toBe(rule.id);
          const result = parser.parse(message(fixture.text, fixture.subject));
          expect(result).not.toBeNull();
          for (const [key, value] of Object.entries(fixture.expected)) {
            expect([key, result?.[key as keyof typeof result]]).toEqual([key, value]);
          }
          expect(result).toMatchObject({ source: 'rules', confidence: 1, messageId: 'share-1' });
        });
      }
    });
  }
});

describe('RulesParser', () => {
  it('returns null for text no rule can read', () => {
    expect(parser.parse(message('Hi! Are we still on for lunch tomorrow at 12?'))).toBeNull();
    expect(parser.parse(message('Your order of PHP 500.00 has shipped.'))).toBeNull();
    expect(parser.parse(message('   '))).toBeNull();
  });

  it('returns null when a matching rule finds no amount', () => {
    expect(parser.parse(message('BDO: Your card ending 1234 was used at NETFLIX.COM on 12/20/2026.'))).toBeNull();
  });

  it('uses the day the text arrived when it has no date', () => {
    const result = parser.parse(message('BPI: You have made a purchase of PHP 150.00 at SAMPLE BAKERY using card ending 4321.'));
    expect(result?.chargedAt).toBe('2026-12-22');
  });

  it('never reads card digits from an unmasked number', () => {
    const result = parser.parse(
      message('BDO: Your card 4111111111111111 was used for PHP 10.00 at SAMPLE SHOP on 12/20/2026.'),
    );
    expect(result?.cardLast4).toBeUndefined();
    expect(result?.cardFirst4).toBeUndefined();
  });

  it('reads the subject too', () => {
    const result = parser.parse(message('Amount: ₱549.00. Billing date: Dec 20, 2026.', 'Your Netflix membership receipt'));
    expect(result?.merchant).toBe('Netflix');
  });
});
