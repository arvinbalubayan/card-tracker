import { navigationRef } from '../../../navigation/navigationRef';
import { TAP } from '../copy';
import { openReminderTarget } from '../ReminderTapHandler';
import { setPendingReminderTapForTests, takePendingReminderTap } from '../reminderTaps';

// Insights F9: where a reminder tap lands. Made-up ids.
jest.mock('../../../navigation/navigationRef', () => ({
  navigationRef: {
    isReady: jest.fn(() => true),
    getRootState: jest.fn(() => undefined),
    navigate: jest.fn(),
    dispatch: jest.fn(),
  },
}));
let mockRepos: () => Promise<unknown>;
jest.mock('../../../api/db', () => ({
  getRepositories: () => mockRepos(),
  getExistingRepositories: async () => null,
}));

const nav = jest.mocked(navigationRef);
const found = {
  subscriptions: { get: async (id: string) => ({ id }) },
  cards: { get: async (id: string) => ({ id }) },
};
const show = jest.fn();

beforeEach(() => {
  jest.clearAllMocks();
  nav.isReady.mockReturnValue(true);
  nav.getRootState.mockReturnValue(undefined as never);
  mockRepos = async () => found;
  setPendingReminderTapForTests(null);
});

const rootWith = (tab: string, stackKey: string) =>
  ({ routes: [{ name: 'Tabs', state: { routes: [{ name: tab, state: { key: stackKey } }] } }] }) as never;

describe('openReminderTarget', () => {
  it('puts the tap back while navigation is not ready', async () => {
    nav.isReady.mockReturnValue(false);
    await openReminderTarget({ kind: 'card', id: 'c1' }, show);
    expect(takePendingReminderTap()).toEqual({ kind: 'card', id: 'c1' });
    expect(nav.navigate).not.toHaveBeenCalled();
  });

  it('resets an existing Subscriptions stack to [list, detail]', async () => {
    nav.getRootState.mockReturnValue(rootWith('SubscriptionsTab', 'subs-stack'));
    await openReminderTarget({ kind: 'renewal', id: 's1' }, show);
    expect(nav.navigate).toHaveBeenCalledWith('Tabs', { screen: 'SubscriptionsTab', params: { screen: 'SubscriptionsList' } });
    expect(nav.dispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'RESET',
        target: 'subs-stack',
        payload: { index: 1, routes: [{ name: 'SubscriptionsList' }, { name: 'SubscriptionDetail', params: { subscriptionId: 's1' } }] },
      }),
    );
  });

  it('creates the Cards stack with the detail on top when it does not exist yet', async () => {
    await openReminderTarget({ kind: 'card', id: 'c1' }, show);
    expect(nav.navigate).toHaveBeenLastCalledWith('Tabs', {
      screen: 'CardsTab',
      params: { screen: 'CardDetail', params: { cardId: 'c1' }, initial: false },
    });
    expect(nav.dispatch).not.toHaveBeenCalled();
  });

  it('resets an existing Cards stack', async () => {
    nav.getRootState.mockReturnValue(rootWith('CardsTab', 'cards-stack'));
    await openReminderTarget({ kind: 'card', id: 'c1' }, show);
    expect(nav.dispatch).toHaveBeenCalledWith(expect.objectContaining({ target: 'cards-stack' }));
  });

  it('opens the list and says so when the subscription or card is gone', async () => {
    mockRepos = async () => ({ subscriptions: { get: async () => null }, cards: { get: async () => Promise.reject(new Error('x')) } });
    await openReminderTarget({ kind: 'renewal', id: 's1' }, show);
    expect(show).toHaveBeenLastCalledWith(TAP.subscriptionGone);
    await openReminderTarget({ kind: 'card', id: 'c1' }, show);
    expect(show).toHaveBeenLastCalledWith(TAP.cardGone);
    expect(nav.navigate).toHaveBeenLastCalledWith('Tabs', { screen: 'CardsTab', params: { screen: 'CardsList' } });
  });

  it('treats an unreadable database as gone', async () => {
    mockRepos = async () => {
      throw new Error('locked');
    };
    await openReminderTarget({ kind: 'renewal', id: 's1' }, show);
    await openReminderTarget({ kind: 'card', id: 'c1' }, show);
    expect(show.mock.calls).toEqual([[TAP.subscriptionGone], [TAP.cardGone]]);
  });
});
