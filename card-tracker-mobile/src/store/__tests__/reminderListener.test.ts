import { addCard, deleteCard, updateCard } from '../../features/cards/cardsSlice';
import { requestReminderSync } from '../../features/reminders/reminderSync';
import { loadSettings, saveSettings } from '../../features/settings/settingsSlice';
import { ledgerChanged } from '../../features/subscriptions/ledgerSlice';
import { createAppStore } from '..';

// Insights AC9: each trigger action asks for a reminder reconcile (N7).
jest.mock('../../features/reminders/reminderSync', () => ({ requestReminderSync: jest.fn(async () => undefined) }));

const fulfilled = (creator: { fulfilled: (...args: never[]) => unknown }, payload: unknown = {}) =>
  (creator.fulfilled as unknown as (p: unknown, id: string, arg: unknown) => never)(payload, 'req', undefined);

beforeEach(() => jest.mocked(requestReminderSync).mockClear());

describe('the reminder listener', () => {
  it.each([
    ['loadSettings.fulfilled', () => fulfilled(loadSettings)],
    ['saveSettings.fulfilled', () => fulfilled(saveSettings)],
    ['addCard.fulfilled', () => fulfilled(addCard, { id: 'c1' })],
    ['updateCard.fulfilled', () => fulfilled(updateCard, { id: 'c1' })],
    ['deleteCard.fulfilled', () => fulfilled(deleteCard, 'c1')],
    ['ledgerChanged', () => ledgerChanged()],
  ])('%s requests a sync', (_name, action) => {
    const store = createAppStore();
    try {
      store.dispatch(action());
    } catch {
      // A reducer may reject the made-up payload; the listener still saw the action.
    }
    expect(requestReminderSync).toHaveBeenCalledTimes(1);
  });

  it('other actions do not, and tests can turn the listener off', () => {
    createAppStore().dispatch({ type: 'something/else' });
    createAppStore(undefined, { reminders: false }).dispatch(ledgerChanged());
    expect(requestReminderSync).not.toHaveBeenCalled();
  });
});
