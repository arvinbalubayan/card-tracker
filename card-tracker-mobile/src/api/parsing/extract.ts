import type { CardBrand } from '../../constants/cardBrands';
import { makeDateOnly } from '../../utils/dates';
import { isAmountMinorInRange, splitAmountText, toMinorUnits, type SubscriptionCycle } from '../../utils/money';
import { looksLikeCardNumber } from '../../utils/validation';

/**
 * Field extraction shared by the receipt rules. Everything here is pure and works on the
 * message text in memory; nothing is logged or kept.
 */

// ---------------------------------------------------------------------------------------------
// Amounts and currencies (AC5)

export interface MoneyMatch {
  amountMinor: number;
  currency: string;
  /** Where the match starts in the text. */
  index: number;
}

const AMOUNT = String.raw`(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?)`;

/** Symbols and codes written before an amount. Longest first, so "US$" wins over "$". */
const PREFIXES: readonly [string, string][] = [
  ['US$', 'USD'],
  ['HK$', 'HKD'],
  ['NZ$', 'NZD'],
  ['NT$', 'TWD'],
  ['S$', 'SGD'],
  ['A$', 'AUD'],
  ['C$', 'CAD'],
  ['RMB', 'CNY'],
  ['Php', 'PHP'],
  ['php', 'PHP'],
  ['RM', 'MYR'],
  ['Rp', 'IDR'],
  ['₱', 'PHP'],
  ['$', 'USD'],
  ['€', 'EUR'],
  ['£', 'GBP'],
  ['¥', 'JPY'],
  ['₩', 'KRW'],
  ['₹', 'INR'],
  ['฿', 'THB'],
  ['₫', 'VND'],
];

/** ISO codes recognised before or after an amount. */
export const KNOWN_CODES: readonly string[] = [
  'PHP',
  'USD',
  'AUD',
  'CAD',
  'CHF',
  'CNY',
  'EUR',
  'GBP',
  'HKD',
  'IDR',
  'INR',
  'JPY',
  'KRW',
  'MYR',
  'NZD',
  'SGD',
  'THB',
  'TWD',
  'VND',
];

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const PREFIX_ALTERNATION = [...PREFIXES.map(([p]) => p), ...KNOWN_CODES].map(escapeRegExp).join('|');
// The prefix must not be glued to a word before it ("ABCUSD 5"), so the match starts at a
// non-letter or at the start. The amount must not run into more digits or letters.
// The amount must not run into another separator and digit either: "EUR 1.299,00" (European
// format) is refused rather than read as EUR 1, so the text falls back to "couldn't read".
const NOT_CONTINUED = String.raw`(?![\d,]*\d)(?![.,]\d)(?![A-Za-z])`;
const PREFIXED = new RegExp(String.raw`(^|[^A-Za-z])(${PREFIX_ALTERNATION})\s?${AMOUNT}${NOT_CONTINUED}`, 'g');
const SUFFIX_CODES = [...KNOWN_CODES, 'Php'].join('|');
// A lower-case "php" after an amount is also a word ("2 php files"), so it counts only when it is
// attached ("549php") or ends the phrase ("549.00 php.", "549.00 php" at the end of a line).
const SUFFIXED = new RegExp(
  String.raw`(^|[^\d.,A-Za-z])${AMOUNT}(?![.,]\d)(?:\s?(${SUFFIX_CODES})\b|(php)\b|\s(php)\b(?![ \t]*[A-Za-z0-9]))`,
  'g',
);
// "P549.00": a bare P is read as pesos only with exactly two decimals, so "P1A2" is not money.
const BARE_PESO = new RegExp(String.raw`(^|[^A-Za-z0-9])P\s?(\d{1,3}(?:,\d{3})+\.\d{2}|\d+\.\d{2})(?!\d)`, 'g');

// A map, not PREFIXES.find(([p]) => …): this runs once per amount, and a hostile text can hold
// thousands of them.
const PREFIX_CURRENCY = new Map(PREFIXES);

function currencyFor(token: string): string {
  return PREFIX_CURRENCY.get(token) ?? token.toUpperCase();
}

function toMoney(amountText: string, currency: string, index: number): MoneyMatch | null {
  const parts = splitAmountText(amountText);
  if (!parts) return null;
  const minor = toMinorUnits(parts[0], parts[1], currency);
  // Too large to be a real charge (10 million or more): not read as money, so a receipt with
  // nothing else is "couldn't read", never a crash in the save.
  if (minor === null || !isAmountMinorInRange(minor, currency)) return null;
  return { amountMinor: minor, currency, index };
}

/**
 * The most matches read per pattern. A real receipt has a handful of amounts and dates; a
 * hostile text can hold thousands, and each one costs a conversion. On Hermes (an interpreter)
 * that adds up, so the work is capped: later matches are not read.
 */
const MAX_MATCHES = 100;

function* firstMatches(text: string, pattern: RegExp): Generator<RegExpMatchArray> {
  let n = 0;
  for (const m of text.matchAll(pattern)) {
    if (n >= MAX_MATCHES) return;
    n += 1;
    yield m;
  }
}

/** Every amount with a currency symbol or code, in the order they appear (at most MAX_MATCHES of each kind). */
export function findAmounts(text: string): MoneyMatch[] {
  const found: MoneyMatch[] = [];
  for (const m of firstMatches(text, PREFIXED)) {
    const lead = m[1] ?? '';
    const money = toMoney(m[3] ?? '', currencyFor(m[2] ?? ''), (m.index ?? 0) + lead.length);
    if (money) found.push(money);
  }
  for (const m of firstMatches(text, SUFFIXED)) {
    const lead = m[1] ?? '';
    const code = m[3] ?? m[4] ?? m[5] ?? '';
    const money = toMoney(m[2] ?? '', currencyFor(code), (m.index ?? 0) + lead.length);
    if (money) found.push(money);
  }
  for (const m of firstMatches(text, BARE_PESO)) {
    const lead = m[1] ?? '';
    const money = toMoney(m[2] ?? '', 'PHP', (m.index ?? 0) + lead.length);
    if (money) found.push(money);
  }
  found.sort((a, b) => a.index - b.index);
  // A prefixed and a suffixed reading can overlap ("USD 5 USD"): keep the first at each place.
  return found.filter((m, i) => i === 0 || Math.abs(m.index - (found[i - 1]?.index ?? -99)) > 2);
}

/**
 * For each of the `labels`, in text order, the first item (sorted by index) that starts within
 * `maxGap` characters after its end. One pass over both lists, so a text with thousands of
 * labels stays cheap.
 */
function firstAfterLabels<T extends { index: number }>(
  text: string,
  labels: RegExp,
  items: readonly T[],
  maxGap: number,
): T[] {
  const flags = labels.flags.includes('g') ? labels.flags : `${labels.flags}g`;
  const found: T[] = [];
  let j = 0;
  for (const label of text.matchAll(new RegExp(labels.source, flags))) {
    const end = (label.index ?? 0) + label[0].length;
    while (j < items.length && (items[j]?.index ?? 0) < end) j += 1;
    if (j >= items.length) break;
    const next = items[j];
    if (next && next.index - end <= maxGap) found.push(next);
  }
  return found;
}

/**
 * The amount charged. Prefers an amount shortly after one of the `labels` ("Total",
 * "charged"), then the first amount in the text.
 */
export function findAmount(text: string, labels?: RegExp): MoneyMatch | null {
  const amounts = findAmounts(text);
  if (amounts.length === 0) return null;
  if (labels) {
    const next = firstAfterLabels(text, labels, amounts, 40)[0];
    if (next) return next;
  }
  return amounts[0] ?? null;
}

// ---------------------------------------------------------------------------------------------
// Dates

export type DateOrder = 'mdy' | 'dmy';

export interface DateMatch {
  date: string;
  index: number;
  end: number;
}

const MONTHS: Record<string, number> = {
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  may: 5,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  sept: 9,
  oct: 10,
  nov: 11,
  dec: 12,
};

const MONTH_NAME = String.raw`(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?`;
const ISO_DATE = /\b(20\d{2})-(\d{1,2})-(\d{1,2})\b/g;
const SLASH_DATE = /\b(\d{1,2})[/-](\d{1,2})[/-](\d{4}|\d{2})\b/g;
const MONTH_FIRST = new RegExp(String.raw`\b${MONTH_NAME}\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b`, 'gi');
const DAY_FIRST = new RegExp(String.raw`\b(\d{1,2})(?:st|nd|rd|th)?\s+${MONTH_NAME},?\s+(\d{4})\b`, 'gi');

function monthNumber(name: string): number | undefined {
  const key = name.toLowerCase().replace('.', '');
  return MONTHS[key] ?? MONTHS[key.slice(0, 3)];
}

function fullYear(text: string): number {
  return text.length === 2 ? 2000 + Number(text) : Number(text);
}

/**
 * Every date in the text, in order. Numeric dates use `order` (Philippine bank texts are
 * month first), but a first number above 12 can only be a day.
 */
export function findDates(text: string, order: DateOrder = 'mdy'): DateMatch[] {
  const found: DateMatch[] = [];
  const push = (date: string | null, index: number, length: number) => {
    if (date) found.push({ date, index, end: index + length });
  };
  for (const m of firstMatches(text, ISO_DATE)) {
    push(makeDateOnly(Number(m[1]), Number(m[2]), Number(m[3])), m.index ?? 0, m[0].length);
  }
  for (const m of firstMatches(text, SLASH_DATE)) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    const year = fullYear(m[3] ?? '');
    const monthFirst = order === 'mdy' ? a <= 12 : b > 12;
    const [month, day] = monthFirst ? [a, b] : [b, a];
    push(makeDateOnly(year, month, day), m.index ?? 0, m[0].length);
  }
  for (const m of firstMatches(text, MONTH_FIRST)) {
    const month = monthNumber(m[1] ?? '');
    if (month) push(makeDateOnly(Number(m[3]), month, Number(m[2])), m.index ?? 0, m[0].length);
  }
  for (const m of firstMatches(text, DAY_FIRST)) {
    const month = monthNumber(m[2] ?? '');
    if (month) push(makeDateOnly(Number(m[3]), month, Number(m[1])), m.index ?? 0, m[0].length);
  }
  return found.sort((a, b) => a.index - b.index);
}

/** Dates shortly after one of the labels ("Next billing date:"), in text order. */
export function findLabelledDates(text: string, labels: RegExp, order: DateOrder = 'mdy'): DateMatch[] {
  const found: DateMatch[] = [];
  for (const date of firstAfterLabels(text, labels, findDates(text, order), 25)) {
    if (found[found.length - 1] !== date) found.push(date);
  }
  return found;
}

/** The first date shortly after one of the labels, or null. */
export function findLabelledDate(text: string, labels: RegExp, order: DateOrder = 'mdy'): DateMatch | null {
  return findLabelledDates(text, labels, order)[0] ?? null;
}

export const NEXT_DATE_LABELS =
  /next (?:billing|payment|charge|renewal|bill)(?: date)?|renews?(?: on)?|renewal date|will (?:renew|be charged) on|next bill(?:ing)? on/i;

export const CHARGE_DATE_LABELS =
  /billing date|billed on|order date|invoice date|payment date|purchase date|date of (?:purchase|charge|transaction)|transaction date|charged on|paid on|date/i;

/**
 * The charge date: a labelled one if the rule gives labels, otherwise the first date that is
 * not the next-charge date.
 */
export function findChargeDate(
  text: string,
  options: { order?: DateOrder; labels?: RegExp; exclude?: DateMatch | null } = {},
): string | null {
  const order = options.order ?? 'mdy';
  const next = options.exclude === undefined ? findLabelledDate(text, NEXT_DATE_LABELS, order) : options.exclude;
  const notNext = (d: DateMatch) => !next || d.index !== next.index;
  if (options.labels) {
    const labelled = findLabelledDates(text, options.labels, order).find(notNext);
    if (labelled) return labelled.date;
  }
  return findDates(text, order).find(notNext)?.date ?? null;
}

// ---------------------------------------------------------------------------------------------
// Card digits and brand (AC7). Only masked numbers are read: a last 4 comes from "ending in
// 1234", "•••• 1234", "xxxx-1234", "Visa-1234"; a first 4 only from "4111-xxxx-xxxx-1234".
// A run of 12 or more plain digits is never read as card digits.

export interface CardDigits {
  last4?: string;
  first4?: string;
  brand?: CardBrand;
}

const BRAND_WORDS: readonly [RegExp, CardBrand][] = [
  [/\bvisa\b/i, 'visa'],
  [/\bmaster\s?card\b/i, 'mastercard'],
  [/\b(?:amex|american express)\b/i, 'amex'],
  [/\bjcb\b/i, 'jcb'],
  [/\bdiscover\b/i, 'discover'],
  [/\bunion\s?pay\b/i, 'unionpay'],
];

const FIRST_AND_LAST = /(?:^|[^\d])(\d{4})[\s-]?(?:[xX*•·]{2,4}[\s-]?){2,3}[\s-]?(\d{4})(?!\d)/;
const ENDING = /\b(?:ending(?:\s+(?:in|with))?|ends?\s+(?:in|with)|last\s+4(?:\s+digits)?(?:\s+of)?)\s*(?:[:#]\s*)?(?:[xX*•·]{1,16}[\s-]?)?(\d{4})(?!\d)/i;
// "xxxx xxxx xxxx 1234", "****1234", "•• 1234". The mask is matched as one bounded run and its
// shape checked afterwards: a nested pattern like (?:[x*]{2,}[\s-]?)+ backtracks exponentially
// on a long run of mask characters, and Hermes has no linear-time fallback.
const MASKED = /[xX*•·]{2}[xX*•·\s-]{0,22}?(\d{4})(?!\d)/g;
const DOT_MASK = /\.{4}\s?(\d{4})(?!\d)/;
// Last resort (review R1): "charged to card 1234". The 4 digits must stand alone: never the start
// of a longer number ("card 4111 1111 1111 1111").
const CARD_WORD = /\bcard\s+(?:no\.?\s*)?(\d{4})(?![\s-]?\d)/i;
// The 4 digits must end the number: "VISA-4111 1111 1111 1111" is a full number, not a last 4.
const BRAND_DASH = /\b(?:visa|master\s?card|amex|jcb|discover|union\s?pay)\s?[-–]\s?(\d{4})(?![\s-]?\d)/i;

export function findBrand(text: string): CardBrand | undefined {
  let best: { brand: CardBrand; index: number } | undefined;
  for (const [pattern, brand] of BRAND_WORDS) {
    const m = pattern.exec(text);
    if (m && (best === undefined || m.index < best.index)) best = { brand, index: m.index };
  }
  return best?.brand;
}

/** Mask groups of 2 or more characters, each followed by at most one space or dash. */
function isMaskShape(mask: string): boolean {
  const groups = mask.replace(/[\s-]$/, '').split(/[\s-]/);
  return groups.every((group) => group.length >= 2);
}

function maskedLast4(text: string): string | undefined {
  for (const m of text.matchAll(MASKED)) {
    const digits = m[1] ?? '';
    if (isMaskShape(m[0].slice(0, m[0].length - digits.length))) return digits;
  }
  return undefined;
}

export function findCardDigits(text: string): CardDigits {
  const result: CardDigits = {};
  const both = FIRST_AND_LAST.exec(text);
  if (both) {
    result.first4 = both[1];
    result.last4 = both[2];
  } else {
    const last =
      ENDING.exec(text)?.[1] ??
      maskedLast4(text) ??
      DOT_MASK.exec(text)?.[1] ??
      BRAND_DASH.exec(text)?.[1] ??
      CARD_WORD.exec(text)?.[1];
    if (last) result.last4 = last;
  }
  const brand = findBrand(text);
  if (brand) result.brand = brand;
  return result;
}

// ---------------------------------------------------------------------------------------------
// Billing cycle

export function findCycle(text: string): SubscriptionCycle | undefined {
  if (/\b(?:yearly|annual(?:ly)?|per year|a year|every year|\/\s?(?:yr|year)|12[- ]months?)\b/i.test(text)) {
    return 'yearly';
  }
  if (/\b(?:weekly|per week|a week|every week|\/\s?(?:wk|week))\b/i.test(text)) return 'weekly';
  if (/\b(?:monthly|per month|a month|every month|\/\s?(?:mo|month))\b/i.test(text)) return 'monthly';
  return undefined;
}

// ---------------------------------------------------------------------------------------------
// Merchant names in bank alerts

/** Tidies a merchant descriptor: collapses spaces and drops trailing punctuation. */
export function cleanMerchant(raw: string): string {
  // Cut before trimming: a trailing-punctuation pattern on the whole capture is quadratic on a
  // long run of punctuation, and only the first 60 characters are kept anyway.
  return raw
    .replace(/\s+/g, ' ')
    .trimStart()
    .slice(0, 80)
    .replace(/[\s.,;:!-]+$/, '')
    .trim()
    .slice(0, 60);
}

/**
 * The merchant after "at" (or another lead word) in a bank alert, up to the next clause:
 * "… at NETFLIX.COM on 12/20/2026" gives "NETFLIX.COM", and "… at SM STORE 12/20" gives
 * "SM STORE" (a month/day with no year; "SHOP 24/7" stays whole, 24 is not a month).
 */
export function findMerchantAfter(rawText: string, lead: RegExp = /\bat\b/i): string | null {
  // Collapse white space first (AC20): the clause lookahead below starts with \s+, which on a
  // long run of spaces or tabs would be tried at every position. Line breaks stay (one each),
  // since a line break ends the merchant.
  const text = rawText.replace(/[^\S\n]+/g, ' ').replace(/ ?\n\s*/g, '\n');
  const m = new RegExp(
    String.raw`${lead.source}\s+(.+?)(?=\s+(?:on|using|with|via|for|thru|through|last|amounting|from|was|were|is|has)\b|\s+\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|\s+(?:0?[1-9]|1[0-2])\/(?:0?[1-9]|[12]\d|3[01])(?![\d/])|\s*[,;]|\.\s|\.$|\n|$)`,
    lead.flags.includes('i') ? 'i' : '',
  ).exec(text);
  const merchant = m?.[1] ? cleanMerchant(m[1]) : '';
  // "at 4111 1111 1111 1111" is a card number, never a merchant name to save.
  return merchant.length >= 2 && !looksLikeCardNumber(merchant) ? merchant : null;
}

/** A display name from an all-caps descriptor: "SM SUPERMARKET" stays, "NETFLIX.COM" stays. */
export function displayMerchant(raw: string): string {
  return cleanMerchant(raw);
}
