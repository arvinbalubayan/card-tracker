import { getExistingRepositories, resetRepositories, type Repositories } from '../../../api/db';

/** Bank SMS AC8: the background path never creates a key or a database, and never throws. */
describe('getExistingRepositories', () => {
  const repos = {} as Repositories;
  beforeEach(() => resetRepositories());

  it('opens only when the database file and its key are both there', async () => {
    const open = jest.fn(async () => repos);
    expect(await getExistingRepositories({ databaseExists: () => false, hasKey: async () => true, open })).toBeNull();
    expect(await getExistingRepositories({ databaseExists: () => true, hasKey: async () => false, open })).toBeNull();
    expect(open).not.toHaveBeenCalled();
    expect(await getExistingRepositories({ databaseExists: () => true, hasKey: async () => true, open })).toBe(repos);
  });

  it('is null when opening fails', async () => {
    const open = jest.fn(async (): Promise<Repositories> => {
      throw new Error('locked');
    });
    expect(await getExistingRepositories({ databaseExists: () => true, hasKey: async () => true, open })).toBeNull();
    expect(
      await getExistingRepositories({
        databaseExists: () => {
          throw new Error('io');
        },
        hasKey: async () => true,
        open,
      }),
    ).toBeNull();
  });
});
