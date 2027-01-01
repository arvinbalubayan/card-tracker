import { configureStore } from '@reduxjs/toolkit';

import { createLedgerDb, type LedgerDb } from '../../../../test/ledgerDb';
import type { Repositories } from '../../../api/db';
import { addCard, cardsReducer, deleteCard, loadCards, updateCard } from '../cardsSlice';
import type { CardInput } from '../types';

// The cards slice over a real (in-memory) database. Made-up cards only.
let mockRepos: Promise<Repositories>;
jest.mock('../../../api/db', () => ({
  ...jest.requireActual('../../../api/db'),
  getRepositories: () => mockRepos,
}));

const visa: CardInput = {
  nickname: 'Everyday Visa',
  brand: 'visa',
  type: 'credit',
  bank: null,
  first4: null,
  last4: '1234',
  expMonth: 8,
  expYear: 2030,
  colorId: 'ocean',
};

let t: LedgerDb;
const makeStore = () => configureStore({ reducer: { cards: cardsReducer } });

beforeEach(async () => {
  t = await createLedgerDb();
  mockRepos = Promise.resolve(t.repos);
});
afterEach(() => t.db.close());

describe('cardsSlice', () => {
  it('loads, adds, updates and deletes cards', async () => {
    const store = makeStore();
    await store.dispatch(loadCards());
    expect(store.getState().cards).toEqual({ items: [], status: 'ready' });

    const added = await store.dispatch(addCard(visa)).unwrap();
    expect(store.getState().cards.items.map((c) => c.nickname)).toEqual(['Everyday Visa']);

    await store.dispatch(updateCard({ id: added.id, input: { ...visa, nickname: 'Travel Visa' } })).unwrap();
    expect(store.getState().cards.items[0]?.nickname).toBe('Travel Visa');

    await store.dispatch(deleteCard(added.id)).unwrap();
    expect(store.getState().cards.items).toEqual([]);
  });

  it('keeps the list when an updated card is not in it', async () => {
    const other = await t.repos.cards.create(visa);
    const store = makeStore();
    await store.dispatch(updateCard({ id: other.id, input: visa })).unwrap();
    expect(store.getState().cards.items).toEqual([]);
  });

  it('shows "loading" while reading', () => {
    const store = makeStore();
    void store.dispatch(loadCards());
    expect(store.getState().cards.status).toBe('loading');
  });

  it('reduces every storage failure to a generic message, with no card data', async () => {
    mockRepos = Promise.reject(new Error('disk full: Everyday Visa 1234'));
    mockRepos.catch(() => undefined);
    const store = makeStore();
    await store.dispatch(loadCards());
    expect(store.getState().cards.status).toBe('error');
    for (const action of [addCard(visa), updateCard({ id: 'x', input: visa }), deleteCard('x')]) {
      const result = await store.dispatch(action as never);
      expect((result as { error: { message: string } }).error.message).toBe('Card storage error');
    }
  });
});
