import { act, fireEvent, screen } from '@testing-library/react-native';
import * as LocalAuthentication from 'expo-local-authentication';
import { AppState, type AppStateStatus } from 'react-native';
import { Provider } from 'react-redux';

import { renderWithProviders } from '../../../../test/renderWithProviders';
import { addShareListener, discardPendingShare, hasPendingShare, takeSharedText } from '../../../api/sources/shareIntent';
import { PrivacyCoverContext } from '../../../context/PrivacyCoverContext';
import { navigationRef } from '../../../navigation/navigationRef';
import { createAppStore } from '../../../store';
import { LockGate } from '../../lock/LockGate';
import { clearAllSessions, createSession, setPreviewOpen, startReading, updateSession } from '../receiptSession';
import { ShareIntentHandler } from '../ShareIntentHandler';
import { DEFAULT_SETTINGS } from '../../../api/db/settingsRepository';

const SHARED = 'Made-up text: Netflix ₱549.00 on December 20, 2026.';
let pending = false;

jest.mock('../../../api/sources/shareIntent', () => ({
  addShareListener: jest.fn(() => ({ remove: jest.fn() })),
  discardPendingShare: jest.fn(),
  hasPendingShare: jest.fn(),
  isShareIntakeAvailable: jest.fn(() => true),
  takeSharedText: jest.fn(),
}));
jest.mock('../../../navigation/navigationRef', () => ({
  navigationRef: { isReady: jest.fn(() => true), navigate: jest.fn() },
}));
jest.mock('../receiptSession', () => ({
  ...jest.requireActual<object>('../receiptSession'),
  startReading: jest.fn(() => ({ sessionId: 'receipt-x', done: Promise.resolve() })),
}));

beforeEach(() => {
  pending = true;
  jest.mocked(hasPendingShare).mockImplementation(() => pending);
  jest.mocked(takeSharedText).mockImplementation(() => {
    if (!pending) return null;
    pending = false;
    return { text: SHARED, subject: null };
  });
  jest.mocked(discardPendingShare).mockImplementation(() => {
    pending = false;
    return true;
  });
  jest.mocked(takeSharedText).mockClear();
  jest.mocked(startReading).mockClear();
  jest.mocked(navigationRef.navigate).mockClear();
});
afterEach(() => clearAllSessions());

const flush = () => act(async () => new Promise((r) => setTimeout(r, 5)));

function storeWithCards(status: 'ready' | 'loading' = 'ready') {
  return createAppStore({ cards: { items: [], status } });
}

async function renderHandler({ covered = false, status = 'ready' as 'ready' | 'loading' } = {}) {
  const store = storeWithCards(status);
  const view = await renderWithProviders(
    <Provider store={store}>
      <PrivacyCoverContext.Provider value={covered}>
        <ShareIntentHandler />
      </PrivacyCoverContext.Provider>
    </Provider>,
  );
  await flush();
  return { store, view };
}

describe('ShareIntentHandler (AC1)', () => {
  it('reads the share and opens the preview with only a session id', async () => {
    await renderHandler();
    expect(takeSharedText).toHaveBeenCalledTimes(1);
    const [message, source] = jest.mocked(startReading).mock.calls[0]!;
    expect(message.body).toBe(SHARED);
    expect(source).toBe('shared-text');
    expect(navigationRef.navigate).toHaveBeenCalledWith('ReceiptPreview', { sessionId: 'receipt-x', fromPaste: false });
    expect(JSON.stringify(jest.mocked(navigationRef.navigate).mock.calls)).not.toContain('Netflix');
  });

  it('waits while the privacy cover is up', async () => {
    await renderHandler({ covered: true });
    expect(takeSharedText).not.toHaveBeenCalled();
  });

  it('waits until the cards are loaded', async () => {
    await renderHandler({ status: 'loading' });
    expect(takeSharedText).not.toHaveBeenCalled();
  });

  it('asks before replacing an open preview; Keep reviewing drops the new share', async () => {
    setPreviewOpen(createSession('shared-text'));
    await renderHandler();
    expect(screen.getByText('Read the new text?')).toBeTruthy();
    expect(takeSharedText).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId('share-replace-keep'));
    expect(discardPendingShare).toHaveBeenCalled();
    await flush();
    expect(takeSharedText).not.toHaveBeenCalled();
  });

  it('Read new text reads the new share', async () => {
    setPreviewOpen(createSession('shared-text'));
    await renderHandler();
    await fireEvent.press(screen.getByTestId('share-replace-read'));
    await flush();
    expect(takeSharedText).toHaveBeenCalledTimes(1);
    expect(navigationRef.navigate).toHaveBeenCalledWith('ReceiptPreview', { sessionId: 'receipt-x', fromPaste: false });
  });

  it('does not ask when the open preview has nothing unsaved (Already added, No text…)', async () => {
    const done = createSession('shared-text');
    updateSession(done, { status: 'empty' });
    setPreviewOpen(done);
    await renderHandler();
    expect(screen.queryByText('Read the new text?')).toBeNull();
    expect(takeSharedText).toHaveBeenCalledTimes(1);
  });

  it('clears the session when navigation never becomes ready', async () => {
    jest.useFakeTimers();
    try {
      jest.mocked(navigationRef.isReady).mockReturnValue(false);
      const real = jest.requireActual<typeof import('../receiptSession')>('../receiptSession');
      jest.mocked(startReading).mockImplementationOnce(() => ({ sessionId: real.createSession('shared-text'), done: Promise.resolve() }));
      const store = storeWithCards();
      await renderWithProviders(
        <Provider store={store}>
          <ShareIntentHandler />
        </Provider>,
      );
      await act(async () => {
        jest.advanceTimersByTime(10);
      });
      const sessionId = jest.mocked(startReading).mock.results[0]!.value.sessionId as string;
      expect(real.getSession(sessionId)).toBeDefined();
      await act(async () => {
        jest.advanceTimersByTime(3500);
      });
      expect(real.getSession(sessionId)).toBeUndefined();
      expect(navigationRef.navigate).not.toHaveBeenCalled();
    } finally {
      jest.mocked(navigationRef.isReady).mockReturnValue(true);
      jest.useRealTimers();
    }
  });

  it('stops waiting for navigation and clears the session when it unmounts (R5)', async () => {
    jest.useFakeTimers();
    try {
      jest.mocked(navigationRef.isReady).mockReturnValue(false);
      const real = jest.requireActual<typeof import('../receiptSession')>('../receiptSession');
      jest.mocked(startReading).mockImplementationOnce(() => ({ sessionId: real.createSession('shared-text'), done: Promise.resolve() }));
      const store = storeWithCards();
      const view = await renderWithProviders(
        <Provider store={store}>
          <ShareIntentHandler />
        </Provider>,
      );
      await act(async () => {
        jest.advanceTimersByTime(10);
      });
      const sessionId = jest.mocked(startReading).mock.results[0]!.value.sessionId as string;
      expect(real.getSession(sessionId)).toBeDefined();
      await view.unmount();
      expect(real.getSession(sessionId)).toBeUndefined();
      // Navigation becoming ready later opens nothing: the wait was cancelled.
      jest.mocked(navigationRef.isReady).mockReturnValue(true);
      await act(async () => {
        jest.advanceTimersByTime(3500);
      });
      expect(navigationRef.navigate).not.toHaveBeenCalled();
    } finally {
      jest.mocked(navigationRef.isReady).mockReturnValue(true);
      jest.useRealTimers();
    }
  });

  it('reads nothing while the app is locked, then reads after the unlock', async () => {
    let resolve: (v: LocalAuthentication.LocalAuthenticationResult) => void = () => undefined;
    jest.mocked(LocalAuthentication.authenticateAsync).mockImplementation(() => new Promise((r) => (resolve = r)));
    const store = createAppStore({
      cards: { items: [], status: 'ready' },
      settings: { ...DEFAULT_SETTINGS, onboardingDone: true, appLockEnabled: true, lockAvailable: true, status: 'ready' },
    });
    await renderWithProviders(
      <Provider store={store}>
        <LockGate lockOnMount>
          <ShareIntentHandler />
        </LockGate>
      </Provider>,
    );
    await flush();
    expect(screen.getByText('Unlock to read the text you shared')).toBeTruthy();
    expect(takeSharedText).not.toHaveBeenCalled();
    await act(async () => resolve({ success: true }));
    await flush();
    expect(takeSharedText).toHaveBeenCalledTimes(1);
  });

  it('reads nothing when the app comes back after more than 60 s with a new share; the lock comes first (N16)', async () => {
    pending = false;
    let clock = 1_000_000;
    jest.spyOn(Date, 'now').mockImplementation(() => clock);
    jest.spyOn(performance, 'now').mockImplementation(() => clock);
    const appHandlers: Record<string, ((state: AppStateStatus) => void)[]> = {};
    jest.spyOn(AppState, 'addEventListener').mockImplementation(((type: string, handler: (s: AppStateStatus) => void) => {
      (appHandlers[type] ??= []).push(handler);
      return { remove: jest.fn() };
    }) as unknown as typeof AppState.addEventListener);
    const shareListeners: (() => void)[] = [];
    jest.mocked(addShareListener).mockImplementation((listener) => {
      shareListeners.push(listener);
      return { remove: jest.fn() } as never;
    });
    // The mock's currentState isn't a string; make it one for this test.
    let appStateValue: AppStateStatus = 'active';
    const original = Object.getOwnPropertyDescriptor(AppState, 'currentState');
    Object.defineProperty(AppState, 'currentState', { get: () => appStateValue, configurable: true });
    let resolve: (v: LocalAuthentication.LocalAuthenticationResult) => void = () => undefined;
    jest.mocked(LocalAuthentication.authenticateAsync).mockImplementation(() => new Promise((r) => (resolve = r)));
    try {
      const store = createAppStore({
        cards: { items: [], status: 'ready' },
        settings: { ...DEFAULT_SETTINGS, onboardingDone: true, appLockEnabled: true, lockAvailable: true, status: 'ready' },
      });
      await renderWithProviders(
        <Provider store={store}>
          <LockGate lockOnMount={false}>
            <ShareIntentHandler />
          </LockGate>
        </Provider>,
      );
      await flush();
      expect(takeSharedText).not.toHaveBeenCalled();

      // Away for 61 s; the share arrives while in the background, then the app is active.
      appStateValue = 'background';
      await act(async () => appHandlers.change?.forEach((h) => h('background')));
      clock += 61_000;
      pending = true;
      await act(async () => shareListeners.forEach((l) => l()));
      appStateValue = 'active';
      await act(async () => appHandlers.change?.forEach((h) => h('active')));
      await flush();

      expect(screen.getByTestId('lock-screen')).toBeTruthy();
      expect(takeSharedText).not.toHaveBeenCalled();

      await act(async () => resolve({ success: true }));
      await flush();
      expect(takeSharedText).toHaveBeenCalledTimes(1);
    } finally {
      if (original) Object.defineProperty(AppState, 'currentState', original);
      jest.restoreAllMocks();
    }
  });
});
