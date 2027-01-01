import { InvalidChargeError } from '../../db/chargesRepository';
import { addCard, createLedgerDb, type LedgerDb } from '../../../../test/ledgerDb';
import { addCharge } from '../../../features/subscriptions/ledgerService';
import { checkBillingFields } from '../../../features/subscriptions/validation';
import { isAmountMinorInRange, maxAmountMinor } from '../../../utils/money';
import type { InboundMessage } from '../../sources/MessageSource';
import { RulesParser } from '../RulesParser';
import { FIXTURES } from './fixtures';

// Security LOW-2: one amount bound everywhere. Made-up merchants and texts only.
const message = (body: string, subject?: string): InboundMessage => ({
  id: 'share-1',
  sourceKind: 'shared-text',
  sender: '',
  receivedAt: '2026-12-22T09:00:00.000Z',
  subject,
  body,
});

describe('amount bound', () => {
  it('below 10 million major units, a safe integer above 0', () => {
    expect(maxAmountMinor('PHP')).toBe(1_000_000_000);
    expect(maxAmountMinor('JPY')).toBe(10_000_000);
    expect(isAmountMinorInRange(999_999_999, 'PHP')).toBe(true);
    for (const bad of [1_000_000_000, 1e300, Number.MAX_SAFE_INTEGER + 1, 0, -5, 1.5, Number.NaN, Infinity]) {
      expect(isAmountMinorInRange(bad, 'PHP')).toBe(false);
    }
    expect(() =>
      checkBillingFields({ amountMinor: 1e300, currency: 'PHP', cycle: 'monthly', nextChargeDate: null }),
    ).toThrow();
  });

  describe('the charges repository and the hand-added charge', () => {
    let t: LedgerDb;
    beforeEach(async () => {
      t = await createLedgerDb();
      await addCard(t.db, { id: 'visa', nickname: 'Everyday Visa', last4: '1234' });
    });
    afterEach(() => t.db.close());

    it.each([1e300, 1_000_000_000, Number.MAX_SAFE_INTEGER + 1])('rejects %s', async (amountMinor) => {
      await expect(
        t.repos.charges.insert({
          cardId: 'visa',
          subscriptionId: null,
          merchant: 'Corner Bakery',
          serviceKey: 'm:corner-bakery',
          amountMinor,
          currency: 'PHP',
          chargedAt: '2026-12-20',
          cardBrand: null,
          cardFirst4: null,
          cardLast4: null,
          sources: ['manual'],
        }),
      ).rejects.toBeInstanceOf(InvalidChargeError);
      await expect(
        addCharge({ merchant: 'Corner Bakery', amountMinor, currency: 'PHP', chargedAt: '2026-12-20', cardId: 'visa' }, t.repos, '2027-01-01'),
      ).rejects.toBeInstanceOf(InvalidChargeError);
    });

    it('accepts the largest amount allowed', async () => {
      const outcome = await addCharge(
        { merchant: 'Corner Bakery', amountMinor: 999_999_999, currency: 'PHP', chargedAt: '2026-12-20', cardId: 'visa' },
        t.repos,
        '2027-01-01',
      );
      expect((await t.repos.charges.get(outcome.chargeId))?.amountMinor).toBe(999_999_999);
    });
  });

  it('a receipt whose only amount is above the bound is "couldn\'t read", not a failed save', () => {
    const fixture = FIXTURES.netflix![0]!;
    const parser = new RulesParser();
    expect(parser.parse(message(fixture.text, fixture.subject))?.amountMinor).toBe(54900);
    const huge = fixture.text.replace('₱549.00', '₱999,999,999,999.00');
    expect(huge).not.toBe(fixture.text);
    expect(() => parser.parse(message(huge, fixture.subject))).not.toThrow();
    expect(parser.parse(message(huge, fixture.subject))).toBeNull();
    // Just under the bound is still read.
    const top = fixture.text.replace('₱549.00', '₱9,999,999.99');
    expect(parser.parse(message(top, fixture.subject))?.amountMinor).toBe(999_999_999);
  });
});
