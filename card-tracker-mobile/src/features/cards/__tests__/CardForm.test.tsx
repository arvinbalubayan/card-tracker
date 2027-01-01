import { fireEvent, screen } from '@testing-library/react-native';
import { TextInput } from 'react-native';

import { renderWithProviders } from '../../../../test/renderWithProviders';
import { messages } from '../../../utils/validation';
import { CardForm, SAVE_ERROR_MESSAGE } from '../components/CardForm';
import type { Card } from '../types';

const existing: Card = {
  id: 'existing',
  nickname: 'Everyday Visa',
  brand: 'visa',
  type: 'credit',
  bank: 'BDO',
  first4: null,
  last4: '1234',
  expMonth: 8,
  expYear: 2030,
  colorId: 'midnight',
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
};

async function setup(props: Partial<React.ComponentProps<typeof CardForm>> = {}) {
  const onSubmit = jest.fn(async () => undefined);
  const onCancel = jest.fn();
  await renderWithProviders(
    <CardForm mode="add" existingCards={[]} onSubmit={onSubmit} onCancel={onCancel} {...props} />,
  );
  return { onSubmit: (props.onSubmit as jest.Mock | undefined) ?? onSubmit, onCancel };
}

const value = (testID: string) => screen.getByTestId(testID).props.value as string;

async function fillValid(last4 = '5678') {
  await fireEvent.changeText(screen.getByTestId('input-nickname'), 'Travel card');
  await fireEvent.press(screen.getByTestId('select-brand'));
  await fireEvent.press(screen.getByTestId('select-brand-option-mastercard'));
  await fireEvent.press(screen.getByTestId('segment-type-credit'));
  await fireEvent.changeText(screen.getByTestId('input-last4'), last4);
  await fireEvent.changeText(screen.getByTestId('input-expiry'), '0');
  await fireEvent.changeText(screen.getByTestId('input-expiry'), '08');
  await fireEvent.changeText(screen.getByTestId('input-expiry'), '08/3');
  await fireEvent.changeText(screen.getByTestId('input-expiry'), '08/30');
}

describe('CardForm: safe data only', () => {
  it('has no CVV field and no full card number field', async () => {
    await setup();
    expect(screen.queryByLabelText(/cvv|cvc|security code/i)).toBeNull();
    expect(screen.queryByLabelText('Card number')).toBeNull();
    // Nickname, first 4, last 4, expiry, bank. Nothing else takes text.
    expect(screen.getAllByPlaceholderText(/./)).toHaveLength(5);
  });

  it('sets no maxLength on the first 4 or last 4 (no silent truncation of a paste)', async () => {
    await setup();
    expect(screen.getByTestId('input-last4').props.maxLength).toBeUndefined();
    expect(screen.getByTestId('input-first4').props.maxLength).toBeUndefined();
  });
});

describe('CardForm: last 4 digits (AC4)', () => {
  it('accepts up to 4 digits', async () => {
    await setup();
    await fireEvent.changeText(screen.getByTestId('input-last4'), '12');
    expect(value('input-last4')).toBe('12');
    await fireEvent.changeText(screen.getByTestId('input-last4'), '1234');
    expect(value('input-last4')).toBe('1234');
  });

  it('rejects letters and spaces, keeping the previous value, with an inline error', async () => {
    await setup();
    await fireEvent.changeText(screen.getByTestId('input-last4'), '12');
    await fireEvent.changeText(screen.getByTestId('input-last4'), '12a');
    expect(value('input-last4')).toBe('12');
    expect(screen.getByText(`Last 4 digits: ${messages.digitsOnly}`)).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('input-last4'), '12 ');
    expect(value('input-last4')).toBe('12');
  });

  it('rejects a typed 5th digit and keeps the 4 digits', async () => {
    await setup();
    await fireEvent.changeText(screen.getByTestId('input-last4'), '1234');
    await fireEvent.changeText(screen.getByTestId('input-last4'), '12345');
    expect(value('input-last4')).toBe('1234');
    expect(screen.getByText(messages.last4TooLong)).toBeTruthy();
  });

  it('rejects a pasted full number and keeps the previous value, never cutting it to 4', async () => {
    await setup();
    await fireEvent.changeText(screen.getByTestId('input-last4'), '98');
    await fireEvent.changeText(screen.getByTestId('input-last4'), '4111 1111 1111 1111');
    expect(value('input-last4')).toBe('98');
    await fireEvent.changeText(screen.getByTestId('input-last4'), '');
    await fireEvent.changeText(screen.getByTestId('input-last4'), '5555444433332222');
    expect(value('input-last4')).toBe('');
    expect(screen.getByText(messages.last4TooLong)).toBeTruthy();
  });

  it('shows "Enter all 4 digits." for 3 digits on blur', async () => {
    await setup();
    await fireEvent.changeText(screen.getByTestId('input-last4'), '123');
    await fireEvent(screen.getByTestId('input-last4'), 'blur');
    expect(screen.getByText(`Last 4 digits: ${messages.fourDigitsIncomplete}`)).toBeTruthy();
  });
});

describe('CardForm: no keyboard learning or autofill (AC9)', () => {
  it.each(['input-nickname', 'input-bank'])('%s turns off autofill, autocorrect and spell check', async (id) => {
    await setup();
    const props = screen.getByTestId(id).props;
    expect(props.autoComplete).toBe('off');
    expect(props.importantForAutofill).toBe('no');
    expect(props.autoCorrect).toBe(false);
    expect(props.spellCheck).toBe(false);
  });
});

describe('CardForm: one Card number field', () => {
  const focusMock = () => TextInput.prototype.focus as unknown as jest.Mock;
  const lastFocused = () => {
    const contexts = focusMock().mock.contexts as { props: { testID?: string } }[];
    return contexts.at(-1)?.props.testID;
  };

  // Hidden from screen readers, so the default queries skip it.
  const middle = () => screen.getByTestId('card-number-middle', { includeHiddenElements: true });

  beforeEach(() => focusMock().mockClear());

  it('shows [first 4] •••• •••• [last 4] with one label and a masked middle hidden from screen readers', async () => {
    await setup();
    expect(screen.getByText('Card number')).toBeTruthy();
    expect(middle().props.children).toBe('•••• ••••');
    expect(middle().props.selectable).toBe(false);
    expect(middle().props.accessibilityElementsHidden).toBe(true);
    expect(middle().props.importantForAccessibility).toBe('no-hide-descendants');
    expect(screen.queryByTestId('card-number-middle')).toBeNull();
    expect(screen.getByTestId('input-first4').props.accessibilityLabel).toBe(
      'First 4 digits of card number, optional',
    );
    expect(screen.getByTestId('input-last4').props.accessibilityLabel).toBe('Last 4 digits of card number');
  });

  it('shows 7 middle dots for Amex, detected or picked, and 8 for other brands', async () => {
    await setup();
    await fireEvent.changeText(screen.getByTestId('input-first4'), '3712');
    expect(middle().props.children).toBe('•••••••');
    await fireEvent.changeText(screen.getByTestId('input-first4'), '4111');
    expect(middle().props.children).toBe('•••• ••••');
    await fireEvent.press(screen.getByTestId('select-brand'));
    await fireEvent.press(screen.getByTestId('select-brand-option-amex'));
    expect(middle().props.children).toBe('•••••••');
  });

  it('moves to the last 4 when the first 4 is complete, and back on backspace in an empty last 4', async () => {
    await setup();
    await fireEvent.changeText(screen.getByTestId('input-first4'), '411');
    expect(focusMock()).not.toHaveBeenCalled();
    await fireEvent.changeText(screen.getByTestId('input-first4'), '4111');
    expect(lastFocused()).toBe('input-last4');

    focusMock().mockClear();
    await fireEvent(screen.getByTestId('input-last4'), 'keyPress', { nativeEvent: { key: 'Backspace' } });
    expect(lastFocused()).toBe('input-first4');

    focusMock().mockClear();
    await fireEvent.changeText(screen.getByTestId('input-last4'), '5');
    await fireEvent(screen.getByTestId('input-last4'), 'keyPress', { nativeEvent: { key: 'Backspace' } });
    expect(focusMock()).not.toHaveBeenCalled();
  });

  it('does not advance on a rejected paste into the first 4', async () => {
    await setup();
    await fireEvent.changeText(screen.getByTestId('input-first4'), '4111 1111 1111 1111');
    expect(value('input-first4')).toBe('');
    expect(screen.getByText(messages.first4TooLong)).toBeTruthy();
    expect(focusMock()).not.toHaveBeenCalled();
  });

  it('rejects a pasted full number in either segment and keeps the previous value', async () => {
    await setup();
    await fireEvent.changeText(screen.getByTestId('input-first4'), '41');
    await fireEvent.changeText(screen.getByTestId('input-first4'), '4111111111111111');
    expect(value('input-first4')).toBe('41');
    await fireEvent.changeText(screen.getByTestId('input-last4'), '56');
    await fireEvent.changeText(screen.getByTestId('input-last4'), '4111-1111-1111-1111');
    expect(value('input-last4')).toBe('56');
    expect(screen.getByText(messages.first4TooLong)).toBeTruthy();
    expect(screen.getByText(messages.last4TooLong)).toBeTruthy();
  });

  it('first 4 is optional, last 4 is required, and the error names the part', async () => {
    const { onSubmit } = await setup();
    await fillValid('');
    await fireEvent.press(screen.getByTestId('form-save'));
    expect(screen.getByTestId('input-last4-error').props.children).toBe(messages.last4Required);
    expect(screen.queryByTestId('input-first4-error')).toBeNull();
    expect(onSubmit).not.toHaveBeenCalled();

    await fireEvent.changeText(screen.getByTestId('input-first4'), '411');
    await fireEvent.changeText(screen.getByTestId('input-last4'), '5678');
    await fireEvent.press(screen.getByTestId('form-save'));
    expect(screen.getByTestId('input-first4-error').props.children).toBe(
      `First 4 digits: ${messages.fourDigitsIncomplete}`,
    );
    expect(onSubmit).not.toHaveBeenCalled();

    await fireEvent.changeText(screen.getByTestId('input-first4'), '');
    await fireEvent.press(screen.getByTestId('form-save'));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ first4: null, last4: '5678' }));
  });
});

describe('CardForm: first 4 digits and brand (AC4a)', () => {
  it('follows the same input rules as the last 4', async () => {
    await setup();
    await fireEvent.changeText(screen.getByTestId('input-first4'), '41');
    await fireEvent.changeText(screen.getByTestId('input-first4'), '41x');
    expect(value('input-first4')).toBe('41');
    expect(screen.getByText(`First 4 digits: ${messages.digitsOnly}`)).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('input-first4'), '4111111111111111');
    expect(value('input-first4')).toBe('41');
    expect(screen.getByText(messages.first4TooLong)).toBeTruthy();
  });

  it('detects the brand from a recognised prefix, with a note', async () => {
    await setup();
    await fireEvent.changeText(screen.getByTestId('input-first4'), '5412');
    expect(screen.getByTestId('select-brand').props.accessibilityLabel).toBe('Brand, Mastercard');
    expect(screen.getByTestId('brand-detected-note')).toBeTruthy();
    expect(screen.getByText('Detected from the first digits')).toBeTruthy();
  });

  it('lets the user change a detected brand in the dropdown', async () => {
    await setup();
    await fireEvent.changeText(screen.getByTestId('input-first4'), '4111');
    expect(screen.getByTestId('select-brand').props.accessibilityLabel).toBe('Brand, Visa');
    await fireEvent.press(screen.getByTestId('select-brand'));
    await fireEvent.press(screen.getByTestId('select-brand-option-other'));
    expect(screen.getByTestId('select-brand').props.accessibilityLabel).toBe('Brand, Other');
    expect(screen.queryByTestId('brand-detected-note')).toBeNull();
  });

  it('leaves the brand to the dropdown for an unrecognised prefix', async () => {
    await setup();
    await fireEvent.changeText(screen.getByTestId('input-first4'), '9999');
    expect(screen.getByTestId('select-brand').props.accessibilityLabel).toBe('Brand, not chosen');
    expect(screen.queryByTestId('brand-detected-note')).toBeNull();
  });

  it('clears a detected brand when the prefix changes to an unrecognised one', async () => {
    await setup();
    await fireEvent.changeText(screen.getByTestId('input-first4'), '3528');
    expect(screen.getByTestId('select-brand').props.accessibilityLabel).toBe('Brand, JCB');
    await fireEvent.changeText(screen.getByTestId('input-first4'), '352');
    expect(screen.getByTestId('select-brand').props.accessibilityLabel).toBe('Brand, not chosen');
  });
});

describe('CardForm: layout and free-text fields', () => {
  it('orders the fields Nickname, Card number (first 4, last 4), Brand, Type, Expiry, Bank, Color', async () => {
    await setup();
    const ids = screen
      .getAllByTestId(/^(input-(nickname|first4|last4|expiry|bank)|select-brand|segment-type-credit|color-midnight)$/)
      .map((node) => node.props.testID as string);
    expect(ids).toEqual([
      'input-nickname',
      'input-first4',
      'input-last4',
      'select-brand',
      'segment-type-credit',
      'input-expiry',
      'input-bank',
      'color-midnight',
    ]);
  });

  it('keeps a brand picked by hand after First 4 until First 4 is edited again', async () => {
    await setup();
    await fireEvent.changeText(screen.getByTestId('input-first4'), '4111');
    await fireEvent.press(screen.getByTestId('select-brand'));
    await fireEvent.press(screen.getByTestId('select-brand-option-amex'));
    await fireEvent.changeText(screen.getByTestId('input-last4'), '1234');
    expect(screen.getByTestId('select-brand').props.accessibilityLabel).toBe('Brand, Amex');
    await fireEvent.changeText(screen.getByTestId('input-first4'), '4000');
    expect(screen.getByTestId('select-brand').props.accessibilityLabel).toBe('Brand, Visa');
  });

  it('refuses a card number typed as the nickname or bank', async () => {
    const { onSubmit } = await setup();
    await fillValid();
    await fireEvent.changeText(screen.getByTestId('input-nickname'), '4111 1111 1111 1111');
    await fireEvent.changeText(screen.getByTestId('input-bank'), '4111-1111-1111-1111');
    await fireEvent.press(screen.getByTestId('form-save'));
    expect(screen.getAllByText(messages.looksLikeCardNumber)).toHaveLength(2);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('rejects a pasted expiry with more than 4 digits, keeping the previous value', async () => {
    await setup();
    await fireEvent.changeText(screen.getByTestId('input-expiry'), '0');
    await fireEvent.changeText(screen.getByTestId('input-expiry'), '4111111111111111');
    expect(value('input-expiry')).toBe('0');
  });
});

describe('CardForm: saving (AC5, AC6)', () => {
  it('shows every required-field error on Save and does not submit', async () => {
    const { onSubmit } = await setup();
    await fireEvent.press(screen.getByTestId('form-save'));
    expect(screen.getByText(messages.nicknameRequired)).toBeTruthy();
    expect(screen.getByText(messages.brandRequired)).toBeTruthy();
    expect(screen.getByText(messages.typeRequired)).toBeTruthy();
    expect(screen.getByText(messages.last4Required)).toBeTruthy();
    expect(screen.getByText(messages.expiryRequired)).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('shows the month error as soon as two digits are typed', async () => {
    await setup();
    await fireEvent.changeText(screen.getByTestId('input-expiry'), '1');
    await fireEvent.changeText(screen.getByTestId('input-expiry'), '13');
    expect(value('input-expiry')).toBe('13/');
    expect(screen.getByText(messages.expiryMonth)).toBeTruthy();
  });

  it('allows a past expiry, with a helper', async () => {
    const { onSubmit } = await setup();
    await fillValid();
    await fireEvent.changeText(screen.getByTestId('input-expiry'), '');
    for (const step of ['0', '03', '03/2', '03/20']) {
      await fireEvent.changeText(screen.getByTestId('input-expiry'), step);
    }
    expect(screen.getByText('This card has expired. You can still save it.')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('form-save'));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ expMonth: 3, expYear: 2020 }));
  });

  it('submits a valid card', async () => {
    const { onSubmit } = await setup();
    await fillValid();
    await fireEvent.changeText(screen.getByTestId('input-bank'), '  Chase ');
    await fireEvent.press(screen.getByTestId('color-ocean'));
    await fireEvent.press(screen.getByTestId('form-save-header'));
    expect(onSubmit).toHaveBeenCalledWith({
      nickname: 'Travel card',
      brand: 'mastercard',
      type: 'credit',
      bank: 'Chase',
      first4: null,
      last4: '5678',
      expMonth: 8,
      expYear: 2030,
      colorId: 'ocean',
    });
  });

  it('warns about a possible duplicate and lets the user save anyway', async () => {
    const onSubmit = jest.fn(async () => undefined);
    await setup({ existingCards: [existing], onSubmit });
    await fillValid('1234');
    await fireEvent.press(screen.getByTestId('select-brand'));
    await fireEvent.press(screen.getByTestId('select-brand-option-visa'));
    await fireEvent.press(screen.getByTestId('form-save'));
    expect(screen.getByText('This card may already exist')).toBeTruthy();
    expect(screen.getByText(/You already have a Visa card ending in 1234 \("Everyday Visa"\)/)).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId('duplicate-save-anyway'));
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it('"Go back" on the duplicate warning keeps the values', async () => {
    const onSubmit = jest.fn(async () => undefined);
    await setup({ existingCards: [existing], onSubmit });
    await fillValid('1234');
    await fireEvent.press(screen.getByTestId('select-brand'));
    await fireEvent.press(screen.getByTestId('select-brand-option-visa'));
    await fireEvent.press(screen.getByTestId('form-save'));
    await fireEvent.press(screen.getByTestId('duplicate-go-back'));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(value('input-last4')).toBe('1234');
    expect(value('input-nickname')).toBe('Travel card');
  });

  it('does not flag the card being edited as its own duplicate', async () => {
    const onSubmit = jest.fn(async () => undefined);
    await setup({ mode: 'edit', card: existing, existingCards: [existing], onSubmit });
    expect(screen.getByText('Edit card')).toBeTruthy();
    expect(value('input-last4')).toBe('1234');
    await fireEvent.press(screen.getByTestId('form-save'));
    expect(screen.queryByText('This card may already exist')).toBeNull();
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it('keeps the values and shows a banner when saving fails', async () => {
    const onSubmit = jest.fn(async () => {
      throw new Error('db');
    });
    await setup({ onSubmit });
    await fillValid();
    await fireEvent.press(screen.getByTestId('form-save'));
    expect(screen.getByText(SAVE_ERROR_MESSAGE)).toBeTruthy();
    expect(value('input-nickname')).toBe('Travel card');
  });
});

describe('CardForm: keyboard flow, focus and edge cases', () => {
  const focusMock = () => TextInput.prototype.focus as unknown as jest.Mock;
  const lastFocused = () => (focusMock().mock.contexts as { props: { testID?: string } }[]).at(-1)?.props.testID;
  beforeEach(() => focusMock().mockClear());

  it('Next moves Nickname to First 4, Last 4 to Expiry, and Expiry to Bank', async () => {
    await setup();
    await fireEvent(screen.getByTestId('input-nickname'), 'submitEditing');
    expect(lastFocused()).toBe('input-first4');
    await fireEvent(screen.getByTestId('input-last4'), 'submitEditing');
    expect(lastFocused()).toBe('input-expiry');
    await fireEvent(screen.getByTestId('input-expiry'), 'submitEditing');
    expect(lastFocused()).toBe('input-bank');
  });

  it('Save focuses the first invalid field: a text input, or a card number part', async () => {
    await setup();
    await fireEvent.press(screen.getByTestId('form-save'));
    expect(lastFocused()).toBe('input-nickname');
    await fireEvent.changeText(screen.getByTestId('input-nickname'), 'Travel card');
    await fireEvent.press(screen.getByTestId('form-save'));
    expect(lastFocused()).toBe('input-last4');
  });

  it('a group field with no text input (Brand) does not focus a text input', async () => {
    await setup();
    await fireEvent.changeText(screen.getByTestId('input-nickname'), 'Travel card');
    await fireEvent.changeText(screen.getByTestId('input-last4'), '5678');
    await fireEvent.press(screen.getByTestId('form-save'));
    expect(lastFocused()).not.toBe('input-bank');
    expect(screen.getByText(messages.brandRequired)).toBeTruthy();
  });

  it('clears a rejected input message when the field loses focus', async () => {
    await setup();
    await fireEvent.changeText(screen.getByTestId('input-last4'), 'ab');
    expect(screen.getByText(`Last 4 digits: ${messages.digitsOnly}`)).toBeTruthy();
    await fireEvent(screen.getByTestId('input-last4'), 'blur');
    expect(screen.queryByText(`Last 4 digits: ${messages.digitsOnly}`)).toBeNull();
    await fireEvent.changeText(screen.getByTestId('input-first4'), 'ab');
    expect(screen.getByText(`First 4 digits: ${messages.digitsOnly}`)).toBeTruthy();
    await fireEvent(screen.getByTestId('input-first4'), 'blur');
    expect(screen.queryByText(`First 4 digits: ${messages.digitsOnly}`)).toBeNull();
  });

  it('says a card expires soon', async () => {
    // Only the date is fixed (10 Dec 2026, so 01/27 is within 60 days); timers stay real.
    jest.useFakeTimers({
      now: new Date(2026, 11, 10),
      doNotFake: [
        'nextTick',
        'setImmediate',
        'setTimeout',
        'setInterval',
        'clearTimeout',
        'clearInterval',
        'clearImmediate',
        'queueMicrotask',
        'requestAnimationFrame',
        'cancelAnimationFrame',
        'requestIdleCallback',
        'cancelIdleCallback',
        'performance',
        'hrtime',
      ],
    });
    try {
      await setup();
      for (const step of ['0', '01', '01/2', '01/27']) {
        await fireEvent.changeText(screen.getByTestId('input-expiry'), step);
      }
      expect(screen.getByText('This card expires soon.')).toBeTruthy();
    } finally {
      jest.useRealTimers();
    }
  });

  it('names how many other cards may be the same one', async () => {
    const onSubmit = jest.fn(async () => undefined);
    await setup({ existingCards: [existing, { ...existing, id: 'second', nickname: 'Old Visa' }], onSubmit });
    await fillValid('1234');
    await fireEvent.press(screen.getByTestId('select-brand'));
    await fireEvent.press(screen.getByTestId('select-brand-option-visa'));
    await fireEvent.press(screen.getByTestId('form-save'));
    expect(screen.getByText(/\("Everyday Visa"\) and 1 other\. Save it anyway\?/)).toBeTruthy();
  });

  it('ignores a second Save while the first is still saving', async () => {
    let finish: (() => void) | undefined;
    const onSubmit = jest.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    await setup({ onSubmit });
    await fillValid();
    await fireEvent.press(screen.getByTestId('form-save'));
    await fireEvent.press(screen.getByTestId('form-save-header'));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    finish?.();
  });
});
