import { useEffect, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

import { addShareListener, discardPendingShare, hasPendingShare } from '../../api/sources/shareIntent';

/**
 * A text shared before onboarding is finished is discarded unread (F1, decision 2), and Welcome
 * shows a note to share it again. Only the fact that something was discarded is kept, in memory.
 */
let discarded = false;
const listeners = new Set<() => void>();

function setDiscarded(value: boolean): void {
  if (discarded === value) return;
  discarded = value;
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useShareDiscarded(): boolean {
  return useSyncExternalStore(subscribe, () => discarded);
}

/** Drops any share waiting now or arriving while onboarding is on screen. */
export function useDiscardSharesWhileOnboarding(): void {
  useEffect(() => {
    const drop = () => {
      if (hasPendingShare() && discardPendingShare()) setDiscarded(true);
    };
    drop();
    const share = addShareListener(drop);
    const app = AppState.addEventListener('change', (next) => {
      if (next === 'active') drop();
    });
    return () => {
      share?.remove();
      app.remove();
      setDiscarded(false);
    };
  }, []);
}

/** For tests. */
export function resetShareDiscarded(): void {
  setDiscarded(false);
}
