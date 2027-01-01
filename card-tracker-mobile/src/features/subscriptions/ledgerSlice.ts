import { createSlice } from '@reduxjs/toolkit';

import { appReset } from '../../store/appActions';
import { deleteCard } from '../cards/cardsSlice';

/**
 * A change counter for subscriptions and charges. They are read from the encrypted database
 * by each screen (useLedgerQuery); any save, move or delete bumps the counter so open screens
 * read again. No subscription or charge data is kept in Redux.
 */
export interface LedgerState {
  version: number;
}

const initialState: LedgerState = { version: 0 };

const ledgerSlice = createSlice({
  name: 'ledger',
  initialState,
  reducers: {
    ledgerChanged(state) {
      state.version += 1;
    },
  },
  extraReducers: (builder) => {
    // Everything was deleted: any open list reads again.
    builder.addCase(appReset, (state) => {
      state.version += 1;
    });
    // A deleted card's subscriptions and charges moved to Unassigned (AC18).
    builder.addCase(deleteCard.fulfilled, (state) => {
      state.version += 1;
    });
  },
});

export const { ledgerChanged } = ledgerSlice.actions;
export const ledgerReducer = ledgerSlice.reducer;
