import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { addShareListener, discardPendingShare, hasPendingShare } from '../../api/sources/shareIntent';
import { sharedTextSource } from '../../api/sources/sharedTextSource';
import { AppDialog } from '../../components/AppDialog';
import { usePrivacyCovered } from '../../context/PrivacyCoverContext';
import { navigationRef } from '../../navigation/navigationRef';
import { useCards } from '../cards/useCards';
import { clearSession, getOpenPreview, startReading } from './receiptSession';

/** How long to wait for navigation to be ready (a cold start) before dropping the preview. */
export const NAVIGATION_WAIT_MS = 3000;
const NAVIGATION_POLL_MS = 100;

interface NavigationWait {
  sessionId: string;
  timer: ReturnType<typeof setTimeout>;
}

function appIsActive(): boolean {
  const state = AppState.currentState;
  return state !== 'background' && state !== 'inactive';
}

/**
 * Reads a text shared to Card Tracker (F1, AC1). Mounted inside LockGate's children, so it does
 * not exist while the app is locked: nothing is read before an unlock. It also waits while the
 * privacy cover is up and until the cards are loaded (to match the card). The text goes straight
 * into the parser and is dropped; only the session id goes into the route.
 */
export function ShareIntentHandler() {
  const covered = usePrivacyCovered();
  const { cards, status } = useCards();
  const [askReplace, setAskReplace] = useState(false);
  const blocked = useRef(true);
  const cardsRef = useRef(cards);
  useLayoutEffect(() => {
    blocked.current = covered || (status !== 'ready' && status !== 'error') || askReplace;
    cardsRef.current = cards;
  });

  const mounted = useRef(true);
  const waiting = useRef<NavigationWait | null>(null);

  /** Stops waiting for navigation and drops the session nobody will open. */
  const cancelWait = useCallback(() => {
    const wait = waiting.current;
    if (!wait) return;
    clearTimeout(wait.timer);
    clearSession(wait.sessionId);
    waiting.current = null;
  }, []);

  /** Opens the preview once navigation is ready; clears the session if it never is (N8). */
  const openPreviewWhenReady = useCallback(
    (sessionId: string) => {
      cancelWait();
      const attempt = (waited: number) => {
        if (navigationRef.isReady()) {
          waiting.current = null;
          navigationRef.navigate('ReceiptPreview', { sessionId, fromPaste: false });
        } else if (waited >= NAVIGATION_WAIT_MS) {
          waiting.current = null;
          clearSession(sessionId);
        } else {
          waiting.current = { sessionId, timer: setTimeout(() => attempt(waited + NAVIGATION_POLL_MS), NAVIGATION_POLL_MS) };
        }
      };
      attempt(0);
    },
    [cancelWait],
  );

  // Unmounted (the app locked, R5): stop waiting and drop the session, so no timer outlives the
  // handler and no parsed receipt stays in memory without a screen.
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      cancelWait();
    };
  }, [cancelWait]);

  const read = useCallback(async () => {
    const [message] = await sharedTextSource.fetchMessages({ since: new Date(0).toISOString() });
    // Unmounted while the share was being taken: nothing to show it, so it is dropped.
    if (!message || !mounted.current) return;
    const { sessionId } = startReading(message, 'shared-text', cardsRef.current);
    openPreviewWhenReady(sessionId);
  }, [openPreviewWhenReady]);

  const check = useCallback(() => {
    if (blocked.current || !appIsActive() || !hasPendingShare()) return;
    if (getOpenPreview() !== null) {
      setAskReplace(true);
      return;
    }
    void read();
  }, [read]);

  // On mount (just unlocked, or a cold start without a lock), when the cover lifts, when the
  // cards are loaded, and when a new share arrives or the app comes back.
  useEffect(() => {
    // After the commit, so the refs above hold this render's values.
    const timer = setTimeout(check, 0);
    return () => clearTimeout(timer);
  }, [check, covered, status, askReplace]);

  useEffect(() => {
    const share = addShareListener(check);
    const app = AppState.addEventListener('change', (next) => {
      if (next === 'active') check();
    });
    return () => {
      share?.remove();
      app.remove();
    };
  }, [check]);

  return (
    <AppDialog
      visible={askReplace}
      testID="share-replace-dialog"
      title="Read the new text?"
      body="The receipt you're reviewing hasn't been saved. Reading the new text will discard it."
      cancel={{
        label: 'Keep reviewing',
        testID: 'share-replace-keep',
        onPress: () => {
          discardPendingShare();
          setAskReplace(false);
        },
      }}
      confirm={{
        label: 'Read new text',
        testID: 'share-replace-read',
        onPress: () => {
          setAskReplace(false);
          void read();
        },
      }}
    />
  );
}
