import * as Crypto from 'expo-crypto';

import { isCardBrand } from '../../constants/cardBrands';
import { isChargeSource, isSmsOrigin, type ChargeSource, type SmsOrigin } from '../../constants/sources';
import {
  isMonthKey,
  nextMonth,
  type HistoryCursor,
  type HistoryFilters,
  type MonthCurrencyTotal,
  type MonthKey,
  type MonthSummaryRows,
} from '../../features/insights/types';
import type { Charge, NewCharge, ReviewState } from '../../features/subscriptions/types';
import { addDays, isDateOnly } from '../../utils/dates';
import { isAmountMinorInRange } from '../../utils/money';
import { normaliseSearch, searchPattern } from '../../utils/search';
import { looksLikeCardNumber } from '../../utils/validation';
import { MERGE_WINDOW_DAYS } from '../matching/dedupe';
import { serviceKeyFor } from '../parsing/knownServices';
import type { SqlDriver, SqlValue } from './driver';

interface ChargeRow {
  id: string;
  card_id: string | null;
  subscription_id: string | null;
  merchant: string;
  service_key: string | null;
  amount_minor: number;
  currency: string;
  charged_at: string;
  card_brand: string | null;
  card_first4: string | null;
  card_last4: string | null;
  sources: string;
  sms_origins: string;
  review_state: string;
  card_removed: number;
  created_at: string;
}

const COLUMNS =
  'id, card_id, subscription_id, merchant, service_key, amount_minor, currency, charged_at, card_brand, card_first4, card_last4, sources, sms_origins, review_state, card_removed, created_at';

export class InvalidChargeError extends Error {
  constructor(field: string) {
    super(`Invalid charge field: ${field}.`);
    this.name = 'InvalidChargeError';
  }
}

function parseSources(value: string): ChargeSource[] {
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter(isChargeSource) : [];
  } catch {
    return [];
  }
}

function reviewState(value: ReviewState | undefined): ReviewState {
  return value === 'unconfirmed' ? 'unconfirmed' : 'confirmed';
}

function parseOrigins(value: string | null | undefined): SmsOrigin[] {
  try {
    const parsed: unknown = JSON.parse(value ?? '[]');
    return Array.isArray(parsed) ? parsed.filter(isSmsOrigin) : [];
  } catch {
    return [];
  }
}

function rowToCharge(row: ChargeRow): Charge {
  return {
    id: row.id,
    cardId: row.card_id,
    subscriptionId: row.subscription_id,
    merchant: row.merchant,
    serviceKey: row.service_key ?? serviceKeyFor(row.merchant),
    amountMinor: row.amount_minor,
    currency: row.currency,
    chargedAt: row.charged_at,
    cardBrand: isCardBrand(row.card_brand) ? row.card_brand : null,
    cardFirst4: row.card_first4,
    cardLast4: row.card_last4,
    sources: parseSources(row.sources),
    smsOrigins: parseOrigins(row.sms_origins),
    reviewState: row.review_state === 'unconfirmed' ? 'unconfirmed' : 'confirmed',
    cardRemoved: row.card_removed === 1,
    createdAt: row.created_at,
  };
}

const FOUR_DIGITS = /^\d{4}$/;

/** Nothing that could be more than a truncated card number, and only valid values, is written. */
function check(charge: NewCharge): void {
  if (charge.merchant.trim().length === 0 || charge.merchant.length > 80) throw new InvalidChargeError('merchant');
  // Never store a card number as a merchant name.
  if (looksLikeCardNumber(charge.merchant)) throw new InvalidChargeError('merchant');
  if (!/^[A-Z]{3}$/.test(charge.currency)) throw new InvalidChargeError('currency');
  if (!isAmountMinorInRange(charge.amountMinor, charge.currency)) throw new InvalidChargeError('amountMinor');
  if (!isDateOnly(charge.chargedAt)) throw new InvalidChargeError('chargedAt');
  if (charge.cardLast4 !== null && !FOUR_DIGITS.test(charge.cardLast4)) throw new InvalidChargeError('cardLast4');
  if (charge.cardFirst4 !== null && !FOUR_DIGITS.test(charge.cardFirst4)) throw new InvalidChargeError('cardFirst4');
  if (charge.sources.length === 0 || !charge.sources.every(isChargeSource)) throw new InvalidChargeError('sources');
  if (charge.smsOrigins && !charge.smsOrigins.every(isSmsOrigin)) throw new InvalidChargeError('smsOrigins');
  if (charge.reviewState !== undefined && charge.reviewState !== 'confirmed' && charge.reviewState !== 'unconfirmed') {
    throw new InvalidChargeError('reviewState');
  }
  // An unconfirmed charge is never part of a subscription (AC19).
  if (charge.reviewState === 'unconfirmed' && charge.subscriptionId !== null) throw new InvalidChargeError('subscriptionId');
}

/** What "Edit charge" changes on the row itself (Insights AC5). The card moves with setCard. */
export interface ChargeEdit {
  merchant: string;
  serviceKey: string;
  amountMinor: number;
  currency: string;
  chargedAt: string;
}

/** Payment history pages (AC3): 50 rows, newest first, keyset paging. */
export const HISTORY_PAGE_SIZE = 50;

const CONFIRMED = "review_state != 'unconfirmed'";

/**
 * The WHERE clause for the history filters, with its parameters. Every value is bound; the
 * only text put in the SQL is fixed.
 */
function historyWhere(filters: HistoryFilters): { sql: string; params: SqlValue[] } {
  const parts: string[] = [];
  const params: SqlValue[] = [];
  if (filters.cardId === 'unassigned') parts.push('card_id IS NULL');
  else if (filters.cardId) {
    parts.push('card_id = ?');
    params.push(filters.cardId);
  }
  if (filters.month !== undefined) {
    if (!isMonthKey(filters.month)) throw new InvalidChargeError('month');
    parts.push('charged_at >= ? AND charged_at < ?');
    params.push(`${filters.month}-01`, `${nextMonth(filters.month)}-01`);
  }
  if (filters.source !== undefined) {
    if (!isChargeSource(filters.source)) throw new InvalidChargeError('source');
    // `sources` is a JSON list of fixed values: '["shared-text","manual"]'.
    parts.push('instr(sources, ?) > 0');
    params.push(`"${filters.source}"`);
  }
  if (filters.status === 'unconfirmed') parts.push("review_state = 'unconfirmed'");
  else if (filters.status === 'confirmed') parts.push(CONFIRMED);
  const pattern = filters.search !== undefined ? searchPattern(filters.search) : null;
  if (pattern) {
    parts.push("merchant_search LIKE ? ESCAPE '\\'");
    params.push(pattern);
  }
  return { sql: parts.length > 0 ? parts.join(' AND ') : '1 = 1', params };
}

export interface ChargeMatchQuery {
  cardId: string | null;
  serviceKey: string;
  amountMinor: number;
  currency: string;
  chargedAt: string;
}

export interface ChargesRepository {
  get(id: string): Promise<Charge | null>;
  insert(charge: NewCharge): Promise<Charge>;
  /** The same charge already saved: same card, merchant, amount and currency within ±2 days (AC9). */
  findSameCharge(query: ChargeMatchQuery): Promise<Charge | null>;
  /** Every such charge, nearest first (a few at most), for a choice `findSameCharge` can't make. */
  listSameCharges(query: ChargeMatchQuery): Promise<Charge[]>;
  /**
   * Confirmed charges from the same merchant on the same card within `days` days of a date,
   * nearest first. Unconfirmed ones (AC19) never count as a repeat or join a subscription.
   */
  listNearby(cardId: string | null, serviceKey: string, chargedAt: string, days: number): Promise<Charge[]>;
  /** Adds a source, and for `sms-notification` the kind of app that reported it. */
  addSource(id: string, source: ChargeSource, smsOrigin?: SmsOrigin): Promise<void>;
  setSubscription(ids: readonly string[], subscriptionId: string | null): Promise<void>;
  /** Marks a charge confirmed (AC19). */
  confirm(id: string): Promise<void>;
  /** Moves charges to a card (or to no card), clearing the "card was removed" flag. */
  setCard(ids: readonly string[], cardId: string | null): Promise<void>;
  /** Edit charge (AC5): merchant, amount, currency and date. Never the review state. */
  update(id: string, edit: ChargeEdit): Promise<void>;
  listRecentForCard(cardId: string, limit: number): Promise<Charge[]>;
  /** Payment history (AC3): a page of charges matching the filters, after `cursor`. */
  listHistory(filters: HistoryFilters, cursor: HistoryCursor | null, limit?: number): Promise<Charge[]>;
  countHistory(filters: HistoryFilters): Promise<number>;
  /** Confirmed totals per month and currency for the same filters (the group headers). */
  historyMonthTotals(filters: HistoryFilters): Promise<MonthCurrencyTotal[]>;
  /** Every month that has a charge, newest first. */
  listMonths(): Promise<MonthKey[]>;
  /** The oldest and newest charge dates, or null when there are no charges. */
  dateBounds(): Promise<{ earliest: string; latest: string } | null>;
  /** Insights (AC1, AC2): the month's confirmed sums, in integer minor units, and its unconfirmed count. */
  monthSummary(month: MonthKey): Promise<MonthSummaryRows>;
  listForSubscription(subscriptionId: string): Promise<Charge[]>;
  listUnassigned(): Promise<Charge[]>;
  countForCard(cardId: string): Promise<number>;
  countForSubscription(subscriptionId: string): Promise<number>;
  /** Flags the card's charges before the card is deleted ("Its card was removed."). */
  markCardRemoved(cardId: string): Promise<void>;
  /**
   * Deletes charges and their fingerprints: two statements, so call it inside
   * `repos.transaction` (the callers in ledgerService do).
   */
  remove(ids: readonly string[]): Promise<void>;
  /** The charge a text's fingerprint was saved with. Undefined when the text is new. */
  findFingerprint(fingerprint: string): Promise<{ chargeId: string | null } | undefined>;
  addFingerprint(fingerprint: string, chargeId: string): Promise<void>;
}

export interface ChargesRepositoryDeps {
  newId: () => string;
  now: () => string;
}

const defaultDeps: ChargesRepositoryDeps = {
  newId: () => Crypto.randomUUID(),
  now: () => new Date().toISOString(),
};

function placeholders(count: number): string {
  return Array.from({ length: count }, () => '?').join(', ');
}

export function createChargesRepository(db: SqlDriver, deps: ChargesRepositoryDeps = defaultDeps): ChargesRepository {
  async function get(id: string): Promise<Charge | null> {
    const row = await db.getFirstAsync<ChargeRow>(`SELECT ${COLUMNS} FROM charges WHERE id = ?;`, [id]);
    return row ? rowToCharge(row) : null;
  }

  async function list(where: string, params: SqlValue[], tail = 'ORDER BY charged_at DESC, created_at DESC'): Promise<Charge[]> {
    const rows = await db.getAllAsync<ChargeRow>(`SELECT ${COLUMNS} FROM charges WHERE ${where} ${tail};`, params);
    return rows.map(rowToCharge);
  }

  function sameCharges(query: ChargeMatchQuery): Promise<Charge[]> {
    return list(
      'card_id IS ? AND service_key = ? AND amount_minor = ? AND currency = ? AND charged_at BETWEEN ? AND ?',
      [
        query.cardId,
        query.serviceKey,
        query.amountMinor,
        query.currency,
        addDays(query.chargedAt, -MERGE_WINDOW_DAYS),
        addDays(query.chargedAt, MERGE_WINDOW_DAYS),
        query.chargedAt,
      ],
      'ORDER BY ABS(julianday(charged_at) - julianday(?)), created_at LIMIT 20',
    );
  }

  async function updateMany(ids: readonly string[], set: string, values: SqlValue[]): Promise<void> {
    if (ids.length === 0) return;
    await db.runAsync(`UPDATE charges SET ${set} WHERE id IN (${placeholders(ids.length)});`, [...values, ...ids]);
  }

  return {
    get,

    async insert(charge) {
      check(charge);
      const id = deps.newId();
      const now = deps.now();
      await db.runAsync(
        `INSERT INTO charges (id, card_id, subscription_id, merchant, service_key, amount_minor, currency, charged_at,
          card_brand, card_first4, card_last4, sources, sms_origins, parser_source, confidence, review_state, card_removed, created_at,
          merchant_search)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, 0, ?, ?);`,
        [
          id,
          charge.cardId,
          charge.subscriptionId,
          charge.merchant.trim(),
          charge.serviceKey,
          charge.amountMinor,
          charge.currency,
          charge.chargedAt,
          charge.cardBrand,
          charge.cardFirst4,
          charge.cardLast4,
          JSON.stringify(charge.sources),
          JSON.stringify(charge.smsOrigins ?? []),
          // Hand-added charges were never read by a parser.
          charge.sources.includes('manual') ? 'manual' : 'rules',
          reviewState(charge.reviewState),
          now,
          normaliseSearch(charge.merchant),
        ],
      );
      return {
        ...charge,
        smsOrigins: [...(charge.smsOrigins ?? [])],
        reviewState: reviewState(charge.reviewState),
        merchant: charge.merchant.trim(),
        id,
        cardRemoved: false,
        createdAt: now,
      };
    },

    async findSameCharge(query) {
      return (await sameCharges(query))[0] ?? null;
    },

    listSameCharges: sameCharges,

    async listNearby(cardId, serviceKey, chargedAt, days) {
      const rows = await db.getAllAsync<ChargeRow>(
        `SELECT ${COLUMNS} FROM charges WHERE card_id IS ? AND service_key = ? AND charged_at BETWEEN ? AND ?
          AND review_state != 'unconfirmed'
          ORDER BY ABS(julianday(charged_at) - julianday(?)), created_at;`,
        [cardId, serviceKey, addDays(chargedAt, -days), addDays(chargedAt, days), chargedAt],
      );
      return rows.map(rowToCharge);
    },

    async addSource(id, source, smsOrigin) {
      const charge = await get(id);
      if (!charge) return;
      const sources = charge.sources.includes(source) ? charge.sources : [...charge.sources, source];
      const origins = charge.smsOrigins ?? [];
      const nextOrigins = smsOrigin && source === 'sms-notification' && !origins.includes(smsOrigin) ? [...origins, smsOrigin] : origins;
      if (sources === charge.sources && nextOrigins === origins) return;
      await db.runAsync('UPDATE charges SET sources = ?, sms_origins = ? WHERE id = ?;', [
        JSON.stringify(sources),
        JSON.stringify(nextOrigins),
        id,
      ]);
    },

    async setSubscription(ids, subscriptionId) {
      // Never links an unconfirmed charge (AC19), whoever asks.
      if (ids.length === 0) return;
      if (subscriptionId === null) {
        await updateMany(ids, 'subscription_id = ?', [null]);
        return;
      }
      await db.runAsync(
        `UPDATE charges SET subscription_id = ? WHERE id IN (${placeholders(ids.length)}) AND review_state != 'unconfirmed';`,
        [subscriptionId, ...ids],
      );
    },

    async confirm(id) {
      await db.runAsync("UPDATE charges SET review_state = 'confirmed' WHERE id = ?;", [id]);
    },

    async setCard(ids, cardId) {
      await updateMany(ids, 'card_id = ?, card_removed = 0', [cardId]);
    },

    async update(id, edit) {
      const current = await get(id);
      if (!current) throw new InvalidChargeError('id');
      check({ ...current, ...edit });
      await db.runAsync(
        `UPDATE charges SET merchant = ?, merchant_search = ?, service_key = ?, amount_minor = ?, currency = ?, charged_at = ?
          WHERE id = ?;`,
        [
          edit.merchant.trim(),
          normaliseSearch(edit.merchant),
          edit.serviceKey,
          edit.amountMinor,
          edit.currency,
          edit.chargedAt,
          id,
        ],
      );
    },

    async listHistory(filters, cursor, limit = HISTORY_PAGE_SIZE) {
      const where = historyWhere(filters);
      const params = [...where.params];
      let after = '';
      if (cursor) {
        after = ' AND (charged_at < ? OR (charged_at = ? AND (created_at < ? OR (created_at = ? AND id < ?))))';
        params.push(cursor.chargedAt, cursor.chargedAt, cursor.createdAt, cursor.createdAt, cursor.id);
      }
      const size = Math.min(200, Math.max(1, Math.trunc(limit)));
      const rows = await db.getAllAsync<ChargeRow>(
        `SELECT ${COLUMNS} FROM charges WHERE ${where.sql}${after} ORDER BY charged_at DESC, created_at DESC, id DESC LIMIT ${size};`,
        params,
      );
      return rows.map(rowToCharge);
    },

    async countHistory(filters) {
      const where = historyWhere(filters);
      const row = await db.getFirstAsync<{ n: number }>(`SELECT count(*) AS n FROM charges WHERE ${where.sql};`, where.params);
      return row?.n ?? 0;
    },

    async historyMonthTotals(filters) {
      const where = historyWhere(filters);
      const rows = await db.getAllAsync<{ month: string; currency: string; total: number; n: number }>(
        `SELECT substr(charged_at, 1, 7) AS month, currency, SUM(amount_minor) AS total, count(*) AS n
          FROM charges WHERE ${where.sql} AND ${CONFIRMED}
          GROUP BY month, currency ORDER BY month DESC, currency;`,
        where.params,
      );
      return rows.map((r) => ({ month: r.month, currency: r.currency, totalMinor: r.total, count: r.n }));
    },

    async listMonths() {
      const rows = await db.getAllAsync<{ month: string }>(
        'SELECT DISTINCT substr(charged_at, 1, 7) AS month FROM charges ORDER BY month DESC;',
        [],
      );
      return rows.map((r) => r.month).filter(isMonthKey);
    },

    async dateBounds() {
      const row = await db.getFirstAsync<{ earliest: string | null; latest: string | null }>(
        'SELECT MIN(charged_at) AS earliest, MAX(charged_at) AS latest FROM charges;',
        [],
      );
      return row?.earliest && row.latest ? { earliest: row.earliest, latest: row.latest } : null;
    },

    async monthSummary(month) {
      if (!isMonthKey(month)) throw new InvalidChargeError('month');
      const range = [`${month}-01`, `${nextMonth(month)}-01`];
      const inMonth = 'charged_at >= ? AND charged_at < ?';
      const totals = await db.getAllAsync<{ currency: string; total: number; sub: number; n: number }>(
        `SELECT currency, SUM(amount_minor) AS total,
            SUM(CASE WHEN subscription_id IS NOT NULL THEN amount_minor ELSE 0 END) AS sub, count(*) AS n
          FROM charges WHERE ${inMonth} AND ${CONFIRMED} GROUP BY currency;`,
        range,
      );
      const byCard = await db.getAllAsync<{ currency: string; card_id: string | null; total: number; n: number }>(
        `SELECT currency, card_id, SUM(amount_minor) AS total, count(*) AS n
          FROM charges WHERE ${inMonth} AND ${CONFIRMED} GROUP BY currency, card_id;`,
        range,
      );
      const merchants = await db.getAllAsync<{ currency: string; service_key: string; merchant: string; total: number; n: number }>(
        `SELECT c.currency AS currency, c.service_key AS service_key, SUM(c.amount_minor) AS total, count(*) AS n,
            (SELECT m.merchant FROM charges m
              WHERE m.service_key = c.service_key AND m.currency = c.currency
                AND m.charged_at >= ? AND m.charged_at < ? AND m.review_state != 'unconfirmed'
              ORDER BY m.charged_at DESC, m.created_at DESC, m.id DESC LIMIT 1) AS merchant
          FROM charges c WHERE c.charged_at >= ? AND c.charged_at < ? AND c.review_state != 'unconfirmed'
            AND c.service_key IS NOT NULL
          GROUP BY c.currency, c.service_key;`,
        [...range, ...range],
      );
      const unconfirmed = await db.getFirstAsync<{ n: number }>(
        `SELECT count(*) AS n FROM charges WHERE ${inMonth} AND review_state = 'unconfirmed';`,
        range,
      );
      return {
        totals: totals.map((r) => ({
          currency: r.currency,
          totalMinor: r.total,
          subscriptionMinor: r.sub,
          oneTimeMinor: r.total - r.sub,
          count: r.n,
        })),
        byCard: byCard.map((r) => ({ currency: r.currency, cardId: r.card_id, totalMinor: r.total, count: r.n })),
        merchants: merchants.map((r) => ({
          currency: r.currency,
          serviceKey: r.service_key,
          merchant: r.merchant,
          totalMinor: r.total,
          count: r.n,
        })),
        unconfirmedCount: unconfirmed?.n ?? 0,
      };
    },

    async listRecentForCard(cardId, limit) {
      return list('card_id = ?', [cardId], `ORDER BY charged_at DESC, created_at DESC LIMIT ${Math.max(1, Math.trunc(limit))}`);
    },

    async listForSubscription(subscriptionId) {
      return list('subscription_id = ?', [subscriptionId], 'ORDER BY charged_at DESC, created_at DESC, id DESC');
    },

    async listUnassigned() {
      return list('card_id IS NULL', []);
    },

    async countForCard(cardId) {
      const row = await db.getFirstAsync<{ n: number }>('SELECT count(*) AS n FROM charges WHERE card_id = ?;', [cardId]);
      return row?.n ?? 0;
    },

    async countForSubscription(subscriptionId) {
      const row = await db.getFirstAsync<{ n: number }>('SELECT count(*) AS n FROM charges WHERE subscription_id = ?;', [
        subscriptionId,
      ]);
      return row?.n ?? 0;
    },

    async markCardRemoved(cardId) {
      await db.runAsync('UPDATE charges SET card_removed = 1 WHERE card_id = ?;', [cardId]);
    },

    async remove(ids) {
      if (ids.length === 0) return;
      // The fingerprints go too (also ON DELETE CASCADE), so the same text can be shared again.
      await db.runAsync(`DELETE FROM message_fingerprints WHERE charge_id IN (${placeholders(ids.length)});`, [...ids]);
      await db.runAsync(`DELETE FROM charges WHERE id IN (${placeholders(ids.length)});`, [...ids]);
    },

    async findFingerprint(fingerprint) {
      const row = await db.getFirstAsync<{ charge_id: string | null }>(
        'SELECT charge_id FROM message_fingerprints WHERE fingerprint = ?;',
        [fingerprint],
      );
      return row ? { chargeId: row.charge_id } : undefined;
    },

    async addFingerprint(fingerprint, chargeId) {
      if (!/^[0-9a-f]{64}$/.test(fingerprint)) throw new InvalidChargeError('fingerprint');
      await db.runAsync(
        'INSERT INTO message_fingerprints (fingerprint, charge_id, created_at) VALUES (?, ?, ?) ON CONFLICT (fingerprint) DO NOTHING;',
        [fingerprint, chargeId, deps.now()],
      );
    },
  };
}
