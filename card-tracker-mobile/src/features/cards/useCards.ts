import { useEffect } from 'react';

import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { loadCards } from './cardsSlice';
import { selectCardsStatus, selectSortedCards } from './selectors';

/** The cards in the Cards list order, loading them first if no screen has yet. */
export function useCards() {
  const dispatch = useAppDispatch();
  const status = useAppSelector(selectCardsStatus);
  const cards = useAppSelector(selectSortedCards);
  useEffect(() => {
    if (status === 'idle') void dispatch(loadCards());
  }, [dispatch, status]);
  return { cards, status };
}
