import type { CardInput } from '../../../features/cards/types';
import { CardNotFoundError, createCardsRepository, InvalidCardError } from '../cardsRepository';
import { createMockDriver } from '../../../../test/mockDriver';

const input: CardInput = {
  nickname: '  Everyday Visa  ',
  brand: 'visa',
  type: 'credit',
  bank: '  BDO ',
  first4: '4111',
  last4: '1234',
  expMonth: 8,
  expYear: 2027,
  colorId: 'ocean',
};

const row = {
  id: 'card-1',
  nickname: 'Everyday Visa',
  brand: 'visa',
  type: 'credit',
  bank: 'BDO',
  first4: '4111',
  last4: '1234',
  exp_month: 8,
  exp_year: 2027,
  color_id: 'ocean',
  created_at: '2026-12-22T00:00:00.000Z',
  updated_at: '2026-12-22T00:00:00.000Z',
};

function setup() {
  const db = createMockDriver();
  const repo = createCardsRepository(db, { newId: () => 'card-1', now: () => '2026-12-22T00:00:00.000Z' });
  return { db, repo };
}

describe('cardsRepository', () => {
  it('lists cards mapped from rows', async () => {
    const { db, repo } = setup();
    db.getAllAsync.mockResolvedValueOnce([row]);
    const cards = await repo.list();
    expect(cards).toEqual([
      {
        id: 'card-1',
        nickname: 'Everyday Visa',
        brand: 'visa',
        type: 'credit',
        bank: 'BDO',
        first4: '4111',
        last4: '1234',
        expMonth: 8,
        expYear: 2027,
        colorId: 'ocean',
        createdAt: '2026-12-22T00:00:00.000Z',
        updatedAt: '2026-12-22T00:00:00.000Z',
      },
    ]);
  });

  it('falls back safely for unknown stored values', async () => {
    const { db, repo } = setup();
    db.getAllAsync.mockResolvedValueOnce([{ ...row, brand: 'weird', type: 'x', color_id: 'neon' }]);
    const [card] = await repo.list();
    expect(card).toMatchObject({ brand: 'other', type: 'credit', colorId: 'midnight' });
  });

  it('creates a card with bound parameters, trimmed text and timestamps', async () => {
    const { db, repo } = setup();
    const card = await repo.create(input);
    expect(card).toMatchObject({ id: 'card-1', nickname: 'Everyday Visa', bank: 'BDO', createdAt: '2026-12-22T00:00:00.000Z' });
    const [sql, params] = db.runAsync.mock.calls[0]!;
    expect(sql).toMatch(/^INSERT INTO cards/);
    // Values are bound, never interpolated into the SQL.
    expect(sql).not.toContain('1234');
    expect(sql).not.toContain('Everyday');
    expect(params).toEqual([
      'card-1',
      'Everyday Visa',
      'visa',
      'credit',
      'BDO',
      '4111',
      '1234',
      8,
      2027,
      'ocean',
      '2026-12-22T00:00:00.000Z',
      '2026-12-22T00:00:00.000Z',
    ]);
  });

  it('stores an empty bank and first 4 as null', async () => {
    const { db, repo } = setup();
    await repo.create({ ...input, bank: '   ', first4: null });
    const params = db.runAsync.mock.calls[0]![1];
    expect(params[4]).toBeNull();
    expect(params[5]).toBeNull();
  });

  it.each([
    ['a full card number as last 4', { last4: '4111111111111111' }, 'last4'],
    ['3 digits as last 4', { last4: '123' }, 'last4'],
    ['letters as last 4', { last4: '12ab' }, 'last4'],
    ['a long first 4', { first4: '411111' }, 'first4'],
    ['an empty nickname', { nickname: '  ' }, 'nickname'],
    ['a card number as nickname', { nickname: '4111 1111 1111 1111' }, 'nickname'],
    ['a card number as bank', { bank: '4111-1111-1111-1111' }, 'bank'],
    ['a bad month', { expMonth: 13 }, 'expMonth'],
    ['a bad brand', { brand: 'diners' as never }, 'brand'],
    ['a bad colour', { colorId: 'neon' as never }, 'colorId'],
    ['a bad type', { type: 'prepaid' as never }, 'type'],
    ['a year before 2000', { expYear: 1999 }, 'expYear'],
    ['a year after 2099', { expYear: 2100 }, 'expYear'],
    ['a fractional year', { expYear: 2027.5 }, 'expYear'],
  ])('refuses %s and writes nothing', async (_name, patch, field) => {
    const { db, repo } = setup();
    await expect(repo.create({ ...input, ...patch })).rejects.toThrow(new InvalidCardError(field));
    expect(db.runAsync).not.toHaveBeenCalled();
  });

  it('error messages never contain the card values', async () => {
    const { repo } = setup();
    const error = await repo.create({ ...input, last4: '4111111111111111' }).catch((e: Error) => e);
    expect(String(error)).not.toContain('4111111111111111');
    const nicknameError = await repo.create({ ...input, nickname: '4111111111111111' }).catch((e: Error) => e);
    expect(String(nicknameError)).not.toContain('4111111111111111');
  });

  it('updates a card and returns the saved row', async () => {
    const { db, repo } = setup();
    db.getFirstAsync.mockResolvedValueOnce({ ...row, nickname: 'Renamed' });
    const card = await repo.update('card-1', { ...input, nickname: 'Renamed' });
    const [sql, params] = db.runAsync.mock.calls[0]!;
    expect(sql).toMatch(/^UPDATE cards SET/);
    expect(params.at(-1)).toBe('card-1');
    expect(card.nickname).toBe('Renamed');
  });

  it('throws when updating a card that no longer exists', async () => {
    const { db, repo } = setup();
    db.runAsync.mockResolvedValueOnce({ changes: 0, lastInsertRowId: 0 });
    await expect(repo.update('missing', input)).rejects.toBeInstanceOf(CardNotFoundError);
  });

  it('deletes by id', async () => {
    const { db, repo } = setup();
    await repo.remove('card-1');
    expect(db.runAsync).toHaveBeenCalledWith('DELETE FROM cards WHERE id = ?;', ['card-1']);
  });
});
