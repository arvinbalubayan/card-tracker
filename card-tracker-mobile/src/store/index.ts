import { combineReducers, configureStore, createListenerMiddleware, isAnyOf, type UnknownAction } from '@reduxjs/toolkit';

import { addCard, cardsReducer, deleteCard, updateCard } from '../features/cards/cardsSlice';
import { requestReminderSync } from '../features/reminders/reminderSync';
import { loadSettings, saveSettings, settingsReducer } from '../features/settings/settingsSlice';
import { ledgerChanged, ledgerReducer } from '../features/subscriptions/ledgerSlice';
import { appReset } from './appActions';

/**
 * In-memory only. There is deliberately no redux-persist: the encrypted database is the
 * only place card data and settings are stored (AC8). No logger middleware either.
 * Subscriptions and charges are not kept here at all: screens read them from the database.
 * Shared or pasted text never enters the store.
 */
const appReducer = combineReducers({
  cards: cardsReducer,
  settings: settingsReducer,
  ledger: ledgerReducer,
});

export type RootState = ReturnType<typeof appReducer>;

/** `appReset` returns every slice to its initial state. */
export function rootReducer(state: Partial<RootState> | undefined, action: UnknownAction): RootState {
  return appReducer(appReset.match(action) ? undefined : state, action);
}

/**
 * Insights AC9: reminders are reconciled after anything that can change them: settings loaded
 * (app start), a settings save, a card added, edited or deleted, and any subscription or
 * charge change (`ledgerChanged`, also dispatched by Bank SMS in the background). The action
 * payloads are never read.
 */
const reminderTriggers = isAnyOf(
  loadSettings.fulfilled,
  saveSettings.fulfilled,
  addCard.fulfilled,
  updateCard.fulfilled,
  deleteCard.fulfilled,
  ledgerChanged,
);

export function createAppStore(preloadedState?: Partial<RootState>, options: { reminders?: boolean } = {}) {
  const listener = createListenerMiddleware();
  if (options.reminders !== false) {
    listener.startListening({
      matcher: reminderTriggers,
      effect: () => {
        void requestReminderSync();
      },
    });
  }
  return configureStore({
    reducer: rootReducer,
    preloadedState,
    devTools: false,
    middleware: (getDefault) => getDefault().prepend(listener.middleware),
  });
}

export type AppStore = ReturnType<typeof createAppStore>;
export type AppDispatch = AppStore['dispatch'];

export const store = createAppStore();
