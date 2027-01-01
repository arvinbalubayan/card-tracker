import { AppState } from 'react-native';

/**
 * Calls every AppState 'change' listener registered so far. React Native's jest mock records the
 * calls, so tests don't need to replace it (with Jest 30, restoring a spy on that mock would
 * clear its implementation for the tests after).
 */
export function emitAppState(state: string): void {
  for (const [type, listener] of jest.mocked(AppState.addEventListener).mock.calls) {
    if (type === 'change') (listener as (s: string) => void)(state);
  }
}
