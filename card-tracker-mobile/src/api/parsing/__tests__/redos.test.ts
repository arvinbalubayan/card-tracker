import type { InboundMessage } from '../../sources/MessageSource';
import {
  CHARGE_DATE_LABELS,
  cleanMerchant,
  findAmount,
  findAmounts,
  findBrand,
  findCardDigits,
  findChargeDate,
  findCycle,
  findDates,
  findLabelledDates,
  findMerchantAfter,
  NEXT_DATE_LABELS,
} from '../extract';
import { extractHints } from '../hints';
import { merchantKey } from '../knownServices';
import { createBankAlertPipeline } from '../ParserPipeline';
import { ALERT_AMOUNT_LABELS, chargeText, isNonChargeAlert, SAFETY_NOTE, TOTAL_LABELS, withoutSafetyNotes } from '../rules/common';
import { containsLink } from '../links';
import { findItemName } from '../rules/itemName';
import { RulesParser } from '../RulesParser';
import { messageText, normaliseForFingerprint, RECEIPT_TEXT_MAX } from '../text';

/**
 * Hostile text must not freeze the JS thread (Hermes has no linear-time regex fallback). Each
 * extractor and the whole RulesParser run on 20,000-character inputs built to make
 * backtracking regexes blow up: long runs of mask characters, separators, digits and commas,
 * and the words the rules look for, repeated.
 */

const SIZE = RECEIPT_TEXT_MAX;
const LIMIT_MS = 100;

function fill(unit: string, size = SIZE): string {
  return unit.repeat(Math.ceil(size / unit.length)).slice(0, size);
}

const UNITS = [
  '*',
  'x',
  'X',
  '•',
  '·',
  'x ',
  '* ',
  '*-',
  'xx-',
  '-',
  '.',
  '. ',
  ' ',
  '\n',
  '1',
  '1,',
  '1.',
  '1 ',
  '1-',
  '1/',
  ',1',
  '12,345',
  '1111 ',
  '1111-xxxx-',
  'P1',
  '$1',
  '$1.',
  'PHP 1 ',
  '1 php ',
  'at ',
  'at a ',
  'at a, ',
  'to A ',
  'merchant: a ',
  'ending ',
  'ending in x',
  'last 4 ',
  'visa-',
  'visa ',
  'total ',
  'of ',
  'for $1 ',
  'date ',
  'date 1/1/2026 ',
  'Jan 1 ',
  'next billing date ',
  'Item: ',
  'Item: a ',
  'Item: a 1',
  'Item: a - ',
  'Item: a $1',
  'a ',
  'a.',
  'per ',
  '/ ',
  // Bank SMS non-charge patterns (AC5, AC10).
  'payment of ',
  'payment of 1 ',
  'payment of 1.00 was ',
  'one-time ',
  'otp ',
  'balance ',
  'available balance ',
  '% ',
  '% off',
  'cash back ',
  'you have ',
  'not ',
  // Review B1: OTP codes, safety notes, balance lines and sentence breaks.
  'otp is ',
  'otp 1 ',
  'otp is 1',
  'one-time pin is ',
  '1234 is your ',
  'never share ',
  'will never ask ',
  'not you ',
  'balance is ',
  'remaining bal: ',
  '. ',
  '.\n',
  'a.',
  '! ',
  // Review R1: safety notes inside charge sentences, card words, month/day dates.
  'was charged never share ',
  'was used not you ',
  'charged to scam ',
  'scams',
  'fraud',
  'fraudulent ',
  'card ',
  'card 1',
  'card no. ',
  'card 1234 ',
  '1/1 ',
  '12/20',
  ' 12/',
  // AC19 links; AC20 white space runs the merchant pattern must collapse.
  'http',
  'https:/',
  'www',
  'bit.',
  't.c',
  ' \t',
  '\t',
  'at \t',
];

/** The rule headers, so every rule's parse runs on the hostile body. */
const HEADERS = [
  'BDO purchase of',
  'BPI purchase of',
  'Metrobank purchase of',
  'Security Bank purchase of',
  'UnionBank purchase of',
  'Netflix receipt',
  'Spotify receipt',
  'YouTube Premium receipt',
  'Disney+ receipt',
  'Amazon Prime membership',
  'OpenAI receipt',
  'ChatGPT receipt',
  'Microsoft 365 receipt',
  'Google Play receipt',
  'Receipt from Apple',
  // Bank SMS: non-charge words in front of a charge phrase, so both checks run on the body.
  'BDO OTP purchase of',
  'BPI payment of',
  'Metrobank balance purchase of',
  'Security Bank never share purchase of',
  'UnionBank OTP is 1234 purchase of',
  'BDO was charged PHP 1.00 at A, not you?',
  'BPI card 1234 was used for PHP 1.00 at A 12/20 never share',
];

const EXTRACTORS: [string, (text: string) => unknown][] = [
  ['findAmounts', findAmounts],
  ['findAmount (total)', (t) => findAmount(t, TOTAL_LABELS)],
  ['findAmount (alert)', (t) => findAmount(t, ALERT_AMOUNT_LABELS)],
  ['findDates', findDates],
  ['findLabelledDates (next)', (t) => findLabelledDates(t, NEXT_DATE_LABELS)],
  ['findChargeDate', (t) => findChargeDate(t, { labels: CHARGE_DATE_LABELS })],
  ['findCardDigits', findCardDigits],
  ['findBrand', findBrand],
  ['findCycle', findCycle],
  ['cleanMerchant', cleanMerchant],
  ['findMerchantAfter (at)', (t) => findMerchantAfter(t)],
  ['findMerchantAfter (to)', (t) => findMerchantAfter(t, /\bto(?=\s+[A-Z0-9*])/)],
  ['findMerchantAfter (merchant:)', (t) => findMerchantAfter(t, /\bmerchant:/i)],
  ['findItemName', (t) => findItemName(t, /\bitem|\bproduct|\bsubscription(?! period)/)],
  ['merchantKey', merchantKey],
  ['extractHints', extractHints],
  ['normaliseForFingerprint', normaliseForFingerprint],
  ['isNonChargeAlert', isNonChargeAlert],
  ['SAFETY_NOTE', (t) => SAFETY_NOTE.exec(t)],
  ['containsLink', containsLink],
  ['withoutSafetyNotes', withoutSafetyNotes],
  ['chargeText', chargeText],
];

function message(body: string, subject?: string): InboundMessage {
  return { id: 'm', sourceKind: 'shared-text', sender: '', receivedAt: '2026-12-22T09:00:00.000Z', subject, body };
}

function once(run: () => unknown): number {
  const start = Date.now();
  run();
  return Date.now() - start;
}

/**
 * The fastest of up to three tries (review S10). Backtracking blow-up is slow on every try, so
 * the limit still catches it; a single try could also be slow because the machine was busy
 * (a garbage collection, or every worker transforming files on a cold run).
 */
function elapsed(run: () => unknown): number {
  let best = once(run);
  for (let attempt = 1; attempt < 3 && best >= LIMIT_MS; attempt += 1) best = Math.min(best, once(run));
  return best;
}

const parser = new RulesParser();

/** The runs that took too long, as "name: ms", so a failure shows what was slow and by how much. */
function slowRuns(runs: [string, () => unknown][]): string[] {
  const slow: string[] = [];
  for (const [name, run] of runs) {
    const ms = elapsed(run);
    if (ms >= LIMIT_MS) slow.push(`${name}: ${ms} ms`);
  }
  return slow;
}

describe('parsing on hostile input', () => {
  it.each(UNITS.map((unit) => [JSON.stringify(unit), unit] as const))('extractors stay fast on %s', (_label, unit) => {
    const text = fill(unit);
    // The run framed by real-looking parts as well, for patterns that need an anchor first.
    const framed = `at ${fill(unit, SIZE - 40)} 1234 PHP 5.00`;
    const runs = EXTRACTORS.flatMap(([name, run]): [string, () => unknown][] => [
      [name, () => run(text)],
      [`${name} (framed)`, () => run(framed)],
    ]);
    expect(slowRuns(runs)).toEqual([]);
  });

  it.each(UNITS.map((unit) => [JSON.stringify(unit), unit] as const))('RulesParser stays fast on %s', (_label, unit) => {
    const runs = HEADERS.map((header): [string, () => unknown] => {
      const body = fill(unit, SIZE - header.length - 1);
      return [header, () => parser.parse(message(body, header))];
    });
    runs.push(['messageText', () => messageText(message(fill(unit), 'Subject'))]);
    expect(slowRuns(runs)).toEqual([]);
  });

  // Bank SMS (AC10): the bank-only pipeline, on the longest text the listener passes on.
  const BANK_PIPELINES = ['bdo', 'bpi', 'metrobank', 'security-bank', 'unionbank'].map(
    (id) => [id, createBankAlertPipeline(id)] as const,
  );
  it.each(UNITS.map((unit) => [JSON.stringify(unit), unit] as const))('the Bank SMS rules stay fast on %s', async (_label, unit) => {
    const slow: string[] = [];
    for (const [id, pipeline] of BANK_PIPELINES) {
      const body = `purchase of ${fill(unit, 4000 - 40)} at A`;
      // Like `elapsed`: the fastest of up to three tries.
      let ms = Infinity;
      for (let attempt = 0; attempt < 3 && ms >= LIMIT_MS; attempt += 1) {
        const start = Date.now();
        await pipeline.parse({ ...message(body, 'BDO'), sourceKind: 'sms-notification' });
        ms = Math.min(ms, Date.now() - start);
      }
      if (ms >= LIMIT_MS) slow.push(`${id}: ${ms} ms`);
    }
    expect(slow).toEqual([]);
  });

  it('reads at most 100 amounts of each kind from a text', () => {
    expect(findAmounts('$1 '.repeat(5000)).length).toBe(100);
    expect(findDates('1/1/2026 '.repeat(2000)).length).toBe(100);
  });
});
