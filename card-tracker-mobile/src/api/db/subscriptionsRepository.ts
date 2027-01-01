import * as Crypto from 'expo-crypto';

import type {
  ReminderLeadDays,
  Subscription,
  SubscriptionInput,
  SubscriptionOrigin,
  SubscriptionStatus,
} from '../../features/subscriptions/types';
import {
  checkBillingFields,
  InvalidSubscriptionError,
  isReminderLeadDays,
  normaliseSubscriptionInput,
} from '../../features/subscriptions/validation';
import { isDateOnly } from '../../utils/dates';
import { isSubscriptionCycle, type SubscriptionCycle } from '../../utils/money';
import { serviceKeyFor } from '../parsing/knownServices';
import type { SqlDriver } from './driver';

interface SubscriptionRow {
  id: string;
  card_id: string | null;
  service_name: string;
  service_key: string | null;
  amount_minor: number | null;
  currency: string | null;
  cycle: string | null;
  next_charge_date: string | null;
  manage_url: string | null;
  status: string;
  origin: string;
  reminder_lead_days: number | null;
  created_at: string;
  updated_at: string;
}

const COLUMNS =
  'id, card_id, service_name, service_key, amount_minor, currency, cycle, next_charge_date, manage_url, status, origin, reminder_lead_days, created_at, updated_at';

export class SubscriptionNotFoundError extends Error {
  constructor() {
    super('Subscription not found.');
    this.name = 'SubscriptionNotFoundError';
  }
}

function rowToSubscription(row: SubscriptionRow): Subscription {
  const status: SubscriptionStatus = row.status === 'cancelled' ? 'cancelled' : 'active';
  const origin: SubscriptionOrigin = row.origin === 'manual' ? 'manual' : 'receipt';
  return {
    id: row.id,
    cardId: row.card_id,
    serviceName: row.service_name,
    serviceKey: row.service_key ?? serviceKeyFor(row.service_name),
    amountMinor: row.amount_minor,
    currency: row.currency,
    cycle: isSubscriptionCycle(row.cycle) ? row.cycle : null,
    nextChargeDate: row.next_charge_date && isDateOnly(row.next_charge_date) ? row.next_charge_date : null,
    manageUrl: row.manage_url,
    status,
    origin,
    reminderLeadDays: isReminderLeadDays(row.reminder_lead_days) ? row.reminder_lead_days : null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** The fields a new charge updates (AC10). */
export interface SubscriptionChargeUpdate {
  amountMinor: number;
  currency: string;
  cycle: SubscriptionCycle;
  nextChargeDate: string;
}

export interface SubscriptionsRepository {
  list(): Promise<Subscription[]>;
  listForCard(cardId: string): Promise<Subscription[]>;
  get(id: string): Promise<Subscription | null>;
  create(input: SubscriptionInput, meta: { serviceKey?: string; origin: SubscriptionOrigin }): Promise<Subscription>;
  update(id: string, input: SubscriptionInput): Promise<Subscription>;
  applyCharge(id: string, update: SubscriptionChargeUpdate): Promise<void>;
  setCard(id: string, cardId: string | null): Promise<void>;
  /** The subscription's own reminder (AC12): null is "Use default". */
  setReminderLeadDays(id: string, value: ReminderLeadDays | null): Promise<void>;
  remove(id: string): Promise<void>;
  /** The active subscription for a service on a card (or on no card). */
  findActive(serviceKey: string, cardId: string | null): Promise<Subscription | null>;
  countForCard(cardId: string): Promise<number>;
}

export interface SubscriptionsRepositoryDeps {
  newId: () => string;
  now: () => string;
}

const defaultDeps: SubscriptionsRepositoryDeps = {
  newId: () => Crypto.randomUUID(),
  now: () => new Date().toISOString(),
};

export function createSubscriptionsRepository(
  db: SqlDriver,
  deps: SubscriptionsRepositoryDeps = defaultDeps,
): SubscriptionsRepository {
  async function get(id: string): Promise<Subscription | null> {
    const row = await db.getFirstAsync<SubscriptionRow>(`SELECT ${COLUMNS} FROM subscriptions WHERE id = ?;`, [id]);
    return row ? rowToSubscription(row) : null;
  }

  return {
    async list() {
      const rows = await db.getAllAsync<SubscriptionRow>(`SELECT ${COLUMNS} FROM subscriptions;`, []);
      return rows.map(rowToSubscription);
    },

    async listForCard(cardId) {
      const rows = await db.getAllAsync<SubscriptionRow>(`SELECT ${COLUMNS} FROM subscriptions WHERE card_id = ?;`, [
        cardId,
      ]);
      return rows.map(rowToSubscription);
    },

    get,

    async create(input, meta) {
      const value = normaliseSubscriptionInput(input);
      const id = deps.newId();
      const now = deps.now();
      const serviceKey = meta.serviceKey ?? serviceKeyFor(value.serviceName);
      await db.runAsync(
        `INSERT INTO subscriptions (${COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
        [
          id,
          value.cardId,
          value.serviceName,
          serviceKey,
          value.amountMinor,
          value.currency,
          value.cycle,
          value.nextChargeDate,
          value.manageUrl,
          value.status,
          meta.origin,
          value.reminderLeadDays ?? null,
          now,
          now,
        ],
      );
      return {
        ...value,
        id,
        serviceKey,
        origin: meta.origin,
        reminderLeadDays: value.reminderLeadDays ?? null,
        createdAt: now,
        updatedAt: now,
      };
    },

    async update(id, input) {
      const value = normaliseSubscriptionInput(input);
      // An absent reminder keeps the stored one (COALESCE with a flag, since null is a value).
      const keepReminder = value.reminderLeadDays === undefined ? 1 : 0;
      const result = await db.runAsync(
        `UPDATE subscriptions SET card_id = ?, service_name = ?, amount_minor = ?, currency = ?, cycle = ?,
          next_charge_date = ?, manage_url = ?, status = ?,
          reminder_lead_days = CASE WHEN ? = 1 THEN reminder_lead_days ELSE ? END, updated_at = ? WHERE id = ?;`,
        [
          value.cardId,
          value.serviceName,
          value.amountMinor,
          value.currency,
          value.cycle,
          value.nextChargeDate,
          value.manageUrl,
          value.status,
          keepReminder,
          value.reminderLeadDays ?? null,
          deps.now(),
          id,
        ],
      );
      if (result.changes === 0) throw new SubscriptionNotFoundError();
      const saved = await get(id);
      if (!saved) throw new SubscriptionNotFoundError();
      return saved;
    },

    async applyCharge(id, update) {
      checkBillingFields(update);
      await db.runAsync(
        'UPDATE subscriptions SET amount_minor = ?, currency = ?, cycle = ?, next_charge_date = ?, updated_at = ? WHERE id = ?;',
        [update.amountMinor, update.currency, update.cycle, update.nextChargeDate, deps.now(), id],
      );
    },

    async setCard(id, cardId) {
      await db.runAsync('UPDATE subscriptions SET card_id = ?, updated_at = ? WHERE id = ?;', [cardId, deps.now(), id]);
    },

    async setReminderLeadDays(id, value) {
      if (value !== null && !isReminderLeadDays(value)) throw new InvalidSubscriptionError('reminderLeadDays');
      const result = await db.runAsync('UPDATE subscriptions SET reminder_lead_days = ?, updated_at = ? WHERE id = ?;', [
        value,
        deps.now(),
        id,
      ]);
      if (result.changes === 0) throw new SubscriptionNotFoundError();
    },

    async remove(id) {
      // Its charges stay, as one-offs: charges.subscription_id is ON DELETE SET NULL (AC13).
      await db.runAsync('DELETE FROM subscriptions WHERE id = ?;', [id]);
    },

    async findActive(serviceKey, cardId) {
      const row = await db.getFirstAsync<SubscriptionRow>(
        `SELECT ${COLUMNS} FROM subscriptions WHERE service_key = ? AND card_id IS ? AND status = 'active'
          ORDER BY updated_at DESC LIMIT 1;`,
        [serviceKey, cardId],
      );
      return row ? rowToSubscription(row) : null;
    },

    async countForCard(cardId) {
      const row = await db.getFirstAsync<{ n: number }>('SELECT count(*) AS n FROM subscriptions WHERE card_id = ?;', [
        cardId,
      ]);
      return row?.n ?? 0;
    },
  };
}
