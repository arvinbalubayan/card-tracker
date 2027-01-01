import { createSelector } from '@reduxjs/toolkit';

import type { RootState } from '../../store';
import { sortCards } from '../../utils/cards';

export const selectCards = (state: RootState) => state.cards.items;
export const selectCardsStatus = (state: RootState) => state.cards.status;

export const selectSortedCards = createSelector([selectCards], (cards) => sortCards(cards));

export const selectCardById = (state: RootState, id: string) => state.cards.items.find((c) => c.id === id);
