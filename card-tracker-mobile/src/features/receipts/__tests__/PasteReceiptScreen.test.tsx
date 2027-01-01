import { act, fireEvent, screen } from '@testing-library/react-native';
import * as Clipboard from 'expo-clipboard';
import { Provider } from 'react-redux';

import { renderWithProviders } from '../../../../test/renderWithProviders';
import { createAppStore } from '../../../store';
import { clearSession, startReading } from '../receiptSession';
import { PASTE_MESSAGES, PasteReceiptScreen } from '../screens/PasteReceiptScreen';

const mockNavigate = jest.fn();
const mockGoBack = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, goBack: mockGoBack }),
}));
jest.mock('../receiptSession', () => ({
  clearSession: jest.fn(),
  startReading: jest.fn(() => ({ sessionId: 'receipt-7', done: Promise.resolve() })),
}));

const TEXT = 'Made-up text: Spotify Premium ₱279.00 on December 18, 2026.';

beforeEach(() => {
  mockNavigate.mockClear();
  jest.mocked(startReading).mockClear();
});

async function setup() {
  return renderWithProviders(
    <Provider store={createAppStore({ cards: { items: [], status: 'ready' } })}>
      <PasteReceiptScreen />
    </Provider>,
  );
}

describe('PasteReceiptScreen (AC2)', () => {
  it('turns autofill off and has no maxLength', async () => {
    await setup();
    const input = screen.getByTestId('paste-input');
    expect(input.props).toMatchObject({
      autoComplete: 'off',
      importantForAutofill: 'no',
      autoCorrect: false,
      spellCheck: false,
      multiline: true,
    });
    expect(input.props.maxLength).toBeUndefined();
  });

  it('rejects empty text', async () => {
    await setup();
    await fireEvent.changeText(screen.getByTestId('paste-input'), '   ');
    await fireEvent.press(screen.getByTestId('paste-read'));
    expect(screen.getByText(PASTE_MESSAGES.empty)).toBeTruthy();
    expect(startReading).not.toHaveBeenCalled();
  });

  it('rejects more than 20,000 characters and shows the counter in danger', async () => {
    await setup();
    await fireEvent.changeText(screen.getByTestId('paste-input'), 'a'.repeat(20_001));
    expect(screen.getByTestId('paste-counter')).toHaveTextContent('20,001 / 20,000');
    await fireEvent.press(screen.getByTestId('paste-read'));
    expect(screen.getByText(PASTE_MESSAGES.tooLong)).toBeTruthy();
    expect(startReading).not.toHaveBeenCalled();
  });

  it('hides the counter up to 15,000 characters', async () => {
    await setup();
    await fireEvent.changeText(screen.getByTestId('paste-input'), 'a'.repeat(15_000));
    expect(screen.queryByTestId('paste-counter')).toBeNull();
  });

  it('reads the text and pushes the preview with only a session id', async () => {
    await setup();
    await fireEvent.changeText(screen.getByTestId('paste-input'), TEXT);
    await fireEvent.press(screen.getByTestId('paste-read'));
    const [message, source] = jest.mocked(startReading).mock.calls[0]!;
    expect(message.body).toBe(TEXT);
    expect(source).toBe('pasted-text');
    expect(mockNavigate).toHaveBeenCalledWith('ReceiptPreview', { sessionId: 'receipt-7', fromPaste: true });
  });

  it('Paste reads the clipboard only when tapped', async () => {
    jest.mocked(Clipboard.getStringAsync).mockClear();
    await setup();
    expect(Clipboard.getStringAsync).not.toHaveBeenCalled();
    jest.mocked(Clipboard.getStringAsync).mockResolvedValueOnce(TEXT);
    await fireEvent.press(screen.getByTestId('paste-button'));
    expect(Clipboard.getStringAsync).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('paste-input').props.value).toBe(TEXT);
    // Clear empties the field.
    await fireEvent.press(screen.getByTestId('paste-clear'));
    expect(screen.getByTestId('paste-input').props.value).toBe('');
  });

  it('says so when the clipboard is empty', async () => {
    jest.mocked(Clipboard.getStringAsync).mockResolvedValueOnce('');
    await setup();
    await fireEvent.press(screen.getByTestId('paste-button'));
    expect(screen.getByText(PASTE_MESSAGES.clipboardEmpty)).toBeTruthy();
  });

  it('closed while reading: no preview opens and the session is cleared (N8)', async () => {
    let finish: () => void = () => undefined;
    jest.mocked(startReading).mockImplementationOnce(() => ({
      sessionId: 'receipt-9',
      done: new Promise<void>((r) => (finish = r)),
    }));
    const view = await setup();
    await fireEvent.changeText(screen.getByTestId('paste-input'), TEXT);
    void fireEvent.press(screen.getByTestId('paste-read'));
    await view.unmount();
    await act(async () => finish());
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(clearSession).toHaveBeenCalledWith('receipt-9');
  });
});
