import { createAsyncThunk, createSlice } from '@reduxjs/toolkit';

import { getRepositories } from '../../api/db';
import type { Card, CardInput } from './types';

export type LoadStatus = 'idle' | 'loading' | 'ready' | 'error';

export interface CardsState {
  items: Card[];
  status: LoadStatus;
}

const initialState: CardsState = { items: [], status: 'idle' };

// Errors are reduced to a generic message: thunk errors must never carry card data.
const GENERIC = 'Card storage error';

export const loadCards = createAsyncThunk<Card[]>('cards/load', async () => {
  try {
    const repos = await getRepositories();
    return await repos.cards.list();
  } catch {
    throw new Error(GENERIC);
  }
});

export const addCard = createAsyncThunk<Card, CardInput>('cards/add', async (input) => {
  try {
    const repos = await getRepositories();
    return await repos.cards.create(input);
  } catch {
    throw new Error(GENERIC);
  }
});

export const updateCard = createAsyncThunk<Card, { id: string; input: CardInput }>(
  'cards/update',
  async ({ id, input }) => {
    try {
      const repos = await getRepositories();
      return await repos.cards.update(id, input);
    } catch {
      throw new Error(GENERIC);
    }
  },
);

export const deleteCard = createAsyncThunk<string, string>('cards/delete', async (id) => {
  try {
    const repos = await getRepositories();
    await repos.cards.remove(id);
    return id;
  } catch {
    throw new Error(GENERIC);
  }
});

const cardsSlice = createSlice({
  name: 'cards',
  initialState,
  reducers: {},
  extraReducers: (builder) => {
    builder
      .addCase(loadCards.pending, (state) => {
        state.status = 'loading';
      })
      .addCase(loadCards.fulfilled, (state, action) => {
        state.items = action.payload;
        state.status = 'ready';
      })
      .addCase(loadCards.rejected, (state) => {
        state.status = 'error';
      })
      .addCase(addCard.fulfilled, (state, action) => {
        state.items.push(action.payload);
      })
      .addCase(updateCard.fulfilled, (state, action) => {
        const index = state.items.findIndex((c) => c.id === action.payload.id);
        if (index >= 0) state.items[index] = action.payload;
      })
      .addCase(deleteCard.fulfilled, (state, action) => {
        state.items = state.items.filter((c) => c.id !== action.payload);
      });
  },
});

export const cardsReducer = cardsSlice.reducer;
