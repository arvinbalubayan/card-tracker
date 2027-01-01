import { BANK_SOURCES, bankById } from '../../../constants/bankSenders';
import type { InboundMessage } from '../../sources/MessageSource';
import { createBankAlertPipeline } from '../ParserPipeline';
import { RULES } from '../rules';
import { chargeText, isNonChargeAlert, withoutSafetyNotes } from '../rules/common';
import { RulesParser } from '../RulesParser';
import { FIXTURES, FOOTER_CHARGE_FIXTURES, NON_CHARGE_FIXTURES, SAFETY_SENTENCE_FIXTURES, SMS_CHARGE_FIXTURES } from './fixtures';

/** Bank SMS (AC5, AC6): charge alerts apart from OTPs, balances, promos and payments. Made-up texts only. */

function smsMessage(bankId: string, text: string): InboundMessage {
  return {
    id: 'sms-1',
    sourceKind: 'sms-notification',
    sender: bankId,
    receivedAt: '2026-12-22T09:00:00.000Z',
    subject: bankById(bankId)?.displayName,
    body: text,
  };
}

describe('bank sources and rules', () => {
  it('has a bank charge rule for every bank the listener reads', () => {
    for (const bank of BANK_SOURCES) {
      expect([bank.id, RULES.find((r) => r.id === bank.ruleId)?.kind]).toEqual([bank.id, 'bank']);
    }
  });

  it('has the five kinds of non-charge samples for every bank', () => {
    for (const bank of BANK_SOURCES) {
      expect(Object.keys(NON_CHARGE_FIXTURES[bank.id] ?? {}).sort()).toEqual(
        ['balance', 'declined', 'otp', 'paymentReceived', 'promo'].sort(),
      );
    }
  });
});

describe('non-charge bank messages are dropped (AC5)', () => {
  const parser = new RulesParser();
  for (const [bankId, samples] of Object.entries(NON_CHARGE_FIXTURES)) {
    for (const [kind, text] of Object.entries(samples)) {
      it(`${bankId}: ${kind}`, async () => {
        const bank = bankById(bankId);
        expect(bank).toBeDefined();
        // The Bank SMS path: only this bank's rule.
        expect(await createBankAlertPipeline(bank?.ruleId ?? '').parse(smsMessage(bankId, text))).toBeNull();
        // A shared or pasted copy isn't read as that bank's charge either.
        expect(RULES.find((r) => r.id === bank?.ruleId)?.matches(text)).toBe(false);
        // Nor by any rule through the full parser (a share or paste of the same text).
        expect(parser.parse({ ...smsMessage(bankId, text), subject: undefined })).toBeNull();
      });
    }
  }

  it('does not mistake the existing charge alerts for non-charges', () => {
    for (const bank of BANK_SOURCES) {
      for (const fixture of FIXTURES[bank.ruleId] ?? []) {
        expect([bank.id, fixture.name, isNonChargeAlert(fixture.text)]).toEqual([bank.id, fixture.name, false]);
      }
    }
  });
});

describe('bank charge notifications are read (AC6)', () => {
  it.each(SMS_CHARGE_FIXTURES.map((f) => [f.bankId, f] as const))('%s', async (bankId, fixture) => {
    const bank = bankById(bankId);
    const result = await createBankAlertPipeline(bank?.ruleId ?? '').parse(smsMessage(bankId, fixture.text));
    expect(result).not.toBeNull();
    for (const [key, value] of Object.entries(fixture.expected)) {
      expect([key, result?.[key as keyof typeof result]]).toEqual([key, value]);
    }
  });

  it("uses only the sending bank's rule, never a service receipt rule", async () => {
    const netflixReceipt = FIXTURES.netflix?.[0]?.text ?? '';
    expect(await createBankAlertPipeline('bdo').parse(smsMessage('bdo', netflixReceipt))).toBeNull();
  });

  it("never falls back to another bank's rule", async () => {
    // A BPI alert, which the full parser reads with the BPI rule...
    const bpiText = "BPI: You've made a purchase of PHP 1,299.00 at SAMPLE SUPERMARKET using your BPI card ending in 4321.";
    expect(new RulesParser().parse({ ...smsMessage('bpi', bpiText), subject: undefined })).not.toBeNull();
    // ...is not read by BDO's pipeline: it doesn't name BDO, and the BPI rule isn't consulted.
    expect(await createBankAlertPipeline('bdo').parse({ ...smsMessage('bdo', bpiText), subject: undefined })).toBeNull();
    // An unknown rule id reads nothing.
    expect(await createBankAlertPipeline('unknown-bank').parse(smsMessage('bpi', bpiText))).toBeNull();
  });
});

describe('charges with safety notes and balance lines are still read (review B1)', () => {
  const parser = new RulesParser();
  it.each(FOOTER_CHARGE_FIXTURES.map((f) => [f.bankId, f] as const))('%s', async (bankId, fixture) => {
    expect(isNonChargeAlert(fixture.text)).toBe(false);
    const bank = bankById(bankId);
    const viaSms = await createBankAlertPipeline(bank?.ruleId ?? '').parse(smsMessage(bankId, fixture.text));
    // Share or paste (Phase 2): the full parser, no subject.
    const viaShare = parser.parse({ ...smsMessage(bankId, fixture.text), sourceKind: 'shared-text', subject: undefined });
    for (const result of [viaSms, viaShare]) {
      expect(result).not.toBeNull();
      for (const [key, value] of Object.entries(fixture.expected)) {
        expect([key, result?.[key as keyof typeof result]]).toEqual([key, value]);
      }
    }
  });

  it('still drops an OTP that only warns in passing when it carries a code', () => {
    expect(isNonChargeAlert('BDO: Your OTP is 482913. Never share it.')).toBe(true);
    expect(isNonChargeAlert('BDO: Your OTP for the purchase of PHP 549.00 at NETFLIX.COM is 482913.')).toBe(true);
    expect(isNonChargeAlert('BDO: Never share your OTP. Your card ending 1234 was used for PHP 5.00 at SAMPLE.')).toBe(false);
  });

  it('drops a balance alert, but not a charge followed by a balance', () => {
    expect(isNonChargeAlert('BPI: Your available balance is PHP 45,210.00 as of 12/20/2026.')).toBe(true);
    expect(isNonChargeAlert('BPI: Available balance is PHP 45,210.00. A purchase of PHP 9.00 at SAMPLE was made.')).toBe(true);
    expect(isNonChargeAlert('BPI: A purchase of PHP 9.00 at SAMPLE was made. Available balance is PHP 45,210.00.')).toBe(false);
  });
});

describe('charges sharing a sentence with a safety note (review R1)', () => {
  const parser = new RulesParser();
  it.each(SAFETY_SENTENCE_FIXTURES.map((f) => [f.name, f] as const))('%s', async (_name, fixture) => {
    expect(isNonChargeAlert(fixture.text)).toBe(false);
    const bank = bankById(fixture.bankId);
    const viaSms = await createBankAlertPipeline(bank?.ruleId ?? '').parse(smsMessage(fixture.bankId, fixture.text));
    const viaShare = parser.parse({ ...smsMessage(fixture.bankId, fixture.text), sourceKind: 'shared-text', subject: undefined });
    for (const [path, result] of [['Bank SMS', viaSms], ['share or paste', viaShare]] as const) {
      expect([path, result === null]).toEqual([path, false]);
      for (const [key, value] of Object.entries(fixture.expected)) {
        expect([path, key, result?.[key as keyof typeof result]]).toEqual([path, key, value]);
      }
    }
  });

  it('cuts a charge sentence at the note, and drops a sentence that is only a note', () => {
    expect(withoutSafetyNotes('BDO: card ending 1234 was charged PHP 5.00 at SAMPLE, not you? Call us.')).toBe(
      'BDO: card ending 1234 was charged PHP 5.00 at SAMPLE, Call us.'.replace(', Call', ',  Call'),
    );
    expect(withoutSafetyNotes('Never share your OTP. Your OTP is 482913.')).toBe(' Your OTP is 482913.');
    expect(chargeText('BPI: card 4321 was used for PHP 9.00 at SAMPLE 12/20 Never share your OTP')).toBe(
      'BPI: card 4321 was used for PHP 9.00 at SAMPLE 12/20 ',
    );
  });

  it('needs a whole word: SCAMPI, FRAUDE and BEWARES are not notes', () => {
    for (const text of ['at SCAMPI HOUSE.', 'at FRAUDE BAKERY.', 'at BEWARES SURF.', 'at NEVERLAND TOYS.']) {
      expect(withoutSafetyNotes(text)).toBe(text);
    }
    for (const text of ['Beware of scams.', 'Report fraud to us.', 'Fraudulent use? Call us.', 'Not you? Call us.']) {
      expect(withoutSafetyNotes(text)).not.toBe(text);
    }
  });

  it('still drops OTPs, balances and the other non-charges', () => {
    expect(isNonChargeAlert('BDO: Your OTP is 482913. Never share it with anyone.')).toBe(true);
    expect(isNonChargeAlert('BDO: Never share your OTP. Your OTP is 482913 for PHP 5.00 at SAMPLE.')).toBe(true);
    expect(isNonChargeAlert('BPI: Your available balance is PHP 45,210.00. Beware of scams.')).toBe(true);
  });
});
