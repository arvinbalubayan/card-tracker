import { CommonActions } from '@react-navigation/native';
import { useEffect } from 'react';
import { AppState } from 'react-native';

import { getRepositories } from '../../api/db';
import { useSnackbar } from '../../context/SnackbarContext';
import { navigationRef } from '../../navigation/navigationRef';
import { isAppLocking } from '../lock/lockState';
import { TAP } from './copy';
import { requestReminderSync } from './reminderSync';
import { onReminderTap, restorePendingReminderTap, takePendingReminderTap, type ReminderTarget } from './reminderTaps';

type TabName = 'SubscriptionsTab' | 'CardsTab';

/** While navigation isn't ready, a waiting tap is tried again every 250 ms, for up to 5 s (R7). */
const READY_RETRY_MS = 250;
const READY_RETRIES = 20;

/**
 * Opens a tab with its stack set to [root, detail], so Back goes to the list (F9 step 2). When
 * the tab's stack already exists it is reset in place; otherwise it is created that way.
 */
function openInTab(tab: TabName, root: string, detail: { name: string; params: Record<string, string> } | null): void {
  const rootState = navigationRef.getRootState();
  const tabsRoute = rootState?.routes.find((r) => r.name === 'Tabs');
  const tabRoute = tabsRoute?.state?.routes.find((r) => r.name === tab);
  const stackKey = tabRoute?.state?.key;
  if (tab === 'SubscriptionsTab') {
    navigationRef.navigate('Tabs', { screen: 'SubscriptionsTab', params: { screen: 'SubscriptionsList' } });
  } else {
    navigationRef.navigate('Tabs', { screen: 'CardsTab', params: { screen: 'CardsList' } });
  }
  if (!detail) return;
  const routes = [{ name: root }, { name: detail.name, params: detail.params }];
  if (stackKey) {
    navigationRef.dispatch({ ...CommonActions.reset({ index: 1, routes }), target: stackKey });
  } else if (tab === 'SubscriptionsTab') {
    navigationRef.navigate('Tabs', {
      screen: 'SubscriptionsTab',
      params: { screen: 'SubscriptionDetail', params: { subscriptionId: detail.params.subscriptionId ?? '' }, initial: false },
    });
  } else {
    navigationRef.navigate('Tabs', {
      screen: 'CardsTab',
      params: { screen: 'CardDetail', params: { cardId: detail.params.cardId ?? '' }, initial: false },
    });
  }
}

export async function openReminderTarget(target: ReminderTarget, show: (message: string) => void): Promise<void> {
  if (!navigationRef.isReady()) {
    restorePendingReminderTap(target);
    return;
  }
  const repos = await getRepositories().catch(() => null);
  if (target.kind === 'renewal') {
    const subscription = repos ? await repos.subscriptions.get(target.id).catch(() => null) : null;
    if (!subscription) {
      openInTab('SubscriptionsTab', 'SubscriptionsList', null);
      show(TAP.subscriptionGone);
      return;
    }
    openInTab('SubscriptionsTab', 'SubscriptionsList', { name: 'SubscriptionDetail', params: { subscriptionId: target.id } });
    return;
  }
  const card = repos ? await repos.cards.get(target.id).catch(() => null) : null;
  if (!card) {
    openInTab('CardsTab', 'CardsList', null);
    show(TAP.cardGone);
    return;
  }
  openInTab('CardsTab', 'CardsList', { name: 'CardDetail', params: { cardId: target.id } });
}

/**
 * Inside LockGate, so it exists only while unlocked: a reminder tap that waited for the unlock
 * opens now (F9). A tap is taken only while the app is active, one tick later, so LockGate has
 * decided whether to lock first (coming back after the lock timeout locks, and the tap waits for
 * the unlock, N1; `isAppLocking` is set before the lock screen renders). Coming back to the foreground also reconciles (a new day can turn
 * a planned reminder into a catch-up).
 */
export function ReminderTapHandler() {
  const snackbar = useSnackbar();

  useEffect(() => {
    let mounted = true;
    const timers = new Set<ReturnType<typeof setTimeout>>();
    const handle = (attempt = 0) => {
      if (AppState.currentState !== 'active') return;
      const timer = setTimeout(
        () => {
          timers.delete(timer);
          // Unmounted, or LockGate has just decided to lock: the tap waits for the unlock.
          if (!mounted || isAppLocking()) return;
          // Navigation not ready yet (a cold start): try again shortly, a bounded number of times (R7).
          if (!navigationRef.isReady()) {
            if (attempt < READY_RETRIES) handle(attempt + 1);
            return;
          }
          const target = takePendingReminderTap();
          if (target) void openReminderTarget(target, snackbar.show);
        },
        attempt === 0 ? 0 : READY_RETRY_MS,
      );
      timers.add(timer);
    };
    handle();
    const unsubscribe = onReminderTap(() => handle());
    const sub = AppState.addEventListener('change', (next) => {
      if (next !== 'active') return;
      void requestReminderSync();
      handle();
    });
    return () => {
      mounted = false;
      timers.forEach(clearTimeout);
      unsubscribe();
      sub.remove();
    };
  }, [snackbar]);

  return null;
}
