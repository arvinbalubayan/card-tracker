import { AppState } from 'react-native';

import { presentChargeInApp, setChargePresenter } from '../chargeNotice';

// Who tells the user a bank text was recorded (F5): the in-app snackbar only while open and active.
let appState = 'active';
const original = Object.getOwnPropertyDescriptor(AppState, 'currentState');
beforeAll(() => {
  // The mock's currentState isn't a string; make it one for these tests.
  Object.defineProperty(AppState, 'currentState', { get: () => appState, configurable: true });
});
afterAll(() => {
  if (original) Object.defineProperty(AppState, 'currentState', original);
});
afterEach(() => setChargePresenter(null));

it('shows the snackbar only while a presenter is set and the app is active', () => {
  const presenter = jest.fn();
  appState = 'active';
  expect(presentChargeInApp()).toBe(false);

  setChargePresenter(presenter);
  expect(presentChargeInApp()).toBe(true);
  expect(presenter).toHaveBeenCalledTimes(1);

  appState = 'background';
  expect(presentChargeInApp()).toBe(false);
  expect(presenter).toHaveBeenCalledTimes(1);
});
