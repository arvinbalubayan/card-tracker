import { screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { renderWithProviders } from '../../../../test/renderWithProviders';
import { CardNumberInput } from '../components/CardNumberInput';

const mockDimensions = { width: 360, height: 780, scale: 3, fontScale: 1 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => mockDimensions,
}));

async function render(brand: 'visa' | 'amex' = 'visa') {
  await renderWithProviders(
    <CardNumberInput
      first4="4111"
      last4="1234"
      brand={brand}
      onChangeFirst4={() => undefined}
      onChangeLast4={() => undefined}
      onBlurFirst4={() => undefined}
      onBlurLast4={() => undefined}
      first4Error={null}
      last4Error={null}
    />,
  );
}

const flat = (testID: string) => StyleSheet.flatten(screen.getByTestId(testID).props.style);
const middle = () => screen.getByTestId('card-number-middle', { includeHiddenElements: true });

describe('CardNumberInput at large font sizes (AC10)', () => {
  afterEach(() => {
    mockDimensions.fontScale = 1;
  });

  it('keeps 64 dp segments at 100% font size', async () => {
    await render();
    expect(flat('input-first4').minWidth).toBe(64);
    expect(flat('input-last4').minWidth).toBe(64);
  });

  it('at 200% on a 360 dp screen: both segments grow to fit 4 digits, the dots do not grow, the row wraps', async () => {
    mockDimensions.fontScale = 2;
    await render();
    expect(flat('input-first4').minWidth).toBe(128);
    expect(flat('input-last4').minWidth).toBe(128);
    expect(middle().props.maxFontSizeMultiplier).toBe(1);
    expect(middle().props.numberOfLines).toBe(1);
    expect(flat('card-number-field').flexWrap).toBe('wrap');
    // Neither segment has a fixed width or maxLength that could clip or cut the digits.
    expect(flat('input-first4').width).toBeUndefined();
    expect(screen.getByTestId('input-last4').props.maxLength).toBeUndefined();
    expect(screen.getByTestId('input-first4').props.editable).not.toBe(false);
    expect(screen.getByTestId('input-last4').props.editable).not.toBe(false);
  });

  it('shows 7 dots for Amex at any size', async () => {
    mockDimensions.fontScale = 2;
    await render('amex');
    expect(middle().props.children).toBe('•••••••');
  });
});
