import { addCard, createLedgerDb, type LedgerDb } from '../../../../test/ledgerDb';

// The remembered card per service (AC8), on a real (in-memory) database.
let t: LedgerDb;
beforeEach(async () => {
  t = await createLedgerDb();
  await addCard(t.db, { id: 'visa', nickname: 'Everyday Visa', last4: '1234' });
  await addCard(t.db, { id: 'travel', nickname: 'Travel Card', last4: '9876' });
});
afterEach(() => t.db.close());

describe('assignmentsRepository', () => {
  it('remembers one card per service, replacing the old choice', async () => {
    expect(await t.repos.assignments.get('netflix')).toBeNull();
    await t.repos.assignments.set('netflix', 'visa');
    await t.repos.assignments.set('netflix', 'travel');
    expect(await t.repos.assignments.get('netflix')).toBe('travel');
  });

  it("clearForCard forgets only that card's services", async () => {
    await t.repos.assignments.set('netflix', 'visa');
    await t.repos.assignments.set('spotify', 'travel');
    await t.repos.assignments.clearForCard('visa');
    expect(await t.repos.assignments.get('netflix')).toBeNull();
    expect(await t.repos.assignments.get('spotify')).toBe('travel');
  });
});
