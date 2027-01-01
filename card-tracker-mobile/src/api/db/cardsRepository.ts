import * as Crypto from 'expo-crypto';

import { isCardBrand, isCardType } from '../../constants/cardBrands';
import { DEFAULT_CARD_COLOR, isCardColorId } from '../../constants/cardColors';
import type { Card, CardInput } from '../../features/cards/types';
import { validateBank, validateFirst4, validateLast4, validateNickname } from '../../utils/validation';
import type { SqlDriver } from './driver';
import { queuedTransaction } from './transactionQueue';

interface CardRow {
  id: string;
  nickname: string;
  brand: string;
  type: string;
  bank: string | null;
  first4: string | null;
  last4: string;
  exp_month: number;
  exp_year: number;
  color_id: string;
  created_at: string;
  updated_at: string;
}

export interface CardsRepository {
  list(): Promise<Card[]>;
  get(id: string): Promise<Card | null>;
  create(input: CardInput): Promise<Card>;
  update(id: string, input: CardInput): Promise<Card>;
  remove(id: string): Promise<void>;
}

export class CardNotFoundError extends Error {
  constructor() {
    super('Card not found.');
    this.name = 'CardNotFoundError';
  }
}

export class InvalidCardError extends Error {
  constructor(field: string) {
    // Name the field only. Never include the value: it is card data.
    super(`Invalid card field: ${field}.`);
    this.name = 'InvalidCardError';
  }
}

const COLUMNS =
  'id, nickname, brand, type, bank, first4, last4, exp_month, exp_year, color_id, created_at, updated_at';

function rowToCard(row: CardRow): Card {
  return {
    id: row.id,
    nickname: row.nickname,
    brand: isCardBrand(row.brand) ? row.brand : 'other',
    type: isCardType(row.type) ? row.type : 'credit',
    bank: row.bank,
    first4: row.first4,
    last4: row.last4,
    expMonth: row.exp_month,
    expYear: row.exp_year,
    colorId: isCardColorId(row.color_id) ? row.color_id : DEFAULT_CARD_COLOR,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/**
 * Defence in depth: the form already validates, but the repository refuses anything that
 * could be more than a truncated number (for example a full card number in last4).
 */
function normalise(input: CardInput): CardInput {
  if (validateNickname(input.nickname)) throw new InvalidCardError('nickname');
  if (!isCardBrand(input.brand)) throw new InvalidCardError('brand');
  if (!isCardType(input.type)) throw new InvalidCardError('type');
  if (validateLast4(input.last4)) throw new InvalidCardError('last4');
  if (input.first4 !== null && validateFirst4(input.first4)) throw new InvalidCardError('first4');
  if (input.bank !== null && validateBank(input.bank)) throw new InvalidCardError('bank');
  if (!Number.isInteger(input.expMonth) || input.expMonth < 1 || input.expMonth > 12) {
    throw new InvalidCardError('expMonth');
  }
  if (!Number.isInteger(input.expYear) || input.expYear < 2000 || input.expYear > 2099) {
    throw new InvalidCardError('expYear');
  }
  if (!isCardColorId(input.colorId)) throw new InvalidCardError('colorId');
  const bank = input.bank?.trim() ?? '';
  return {
    ...input,
    nickname: input.nickname.trim(),
    bank: bank.length > 0 ? bank : null,
    first4: input.first4 && input.first4.length > 0 ? input.first4 : null,
  };
}

export interface CardsRepositoryDeps {
  newId: () => string;
  now: () => string;
}

const defaultDeps: CardsRepositoryDeps = {
  newId: () => Crypto.randomUUID(),
  now: () => new Date().toISOString(),
};

export function createCardsRepository(db: SqlDriver, deps: CardsRepositoryDeps = defaultDeps): CardsRepository {
  async function get(id: string): Promise<Card | null> {
    const row = await db.getFirstAsync<CardRow>(`SELECT ${COLUMNS} FROM cards WHERE id = ?;`, [id]);
    return row ? rowToCard(row) : null;
  }

  return {
    async list() {
      const rows = await db.getAllAsync<CardRow>(`SELECT ${COLUMNS} FROM cards;`, []);
      return rows.map(rowToCard);
    },

    get,

    async create(input) {
      const card = normalise(input);
      const id = deps.newId();
      const now = deps.now();
      await db.runAsync(
        `INSERT INTO cards (${COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
        [
          id,
          card.nickname,
          card.brand,
          card.type,
          card.bank,
          card.first4,
          card.last4,
          card.expMonth,
          card.expYear,
          card.colorId,
          now,
          now,
        ],
      );
      return { ...card, id, createdAt: now, updatedAt: now };
    },

    async update(id, input) {
      const card = normalise(input);
      const now = deps.now();
      const result = await db.runAsync(
        `UPDATE cards SET nickname = ?, brand = ?, type = ?, bank = ?, first4 = ?, last4 = ?,
          exp_month = ?, exp_year = ?, color_id = ?, updated_at = ? WHERE id = ?;`,
        [
          card.nickname,
          card.brand,
          card.type,
          card.bank,
          card.first4,
          card.last4,
          card.expMonth,
          card.expYear,
          card.colorId,
          now,
          id,
        ],
      );
      if (result.changes === 0) throw new CardNotFoundError();
      const saved = await get(id);
      if (!saved) throw new CardNotFoundError();
      return saved;
    },

    async remove(id) {
      // Its charges and subscriptions move to Unassigned (ON DELETE SET NULL), and the services
      // remembered for it are forgotten (ON DELETE CASCADE). The charges are flagged first, so
      // Unassigned can say "Its card was removed." (AC18).
      await queuedTransaction(db, async () => {
        await db.runAsync('UPDATE charges SET card_removed = 1 WHERE card_id = ?;', [id]);
        await db.runAsync('DELETE FROM cards WHERE id = ?;', [id]);
      });
    },
  };
}
