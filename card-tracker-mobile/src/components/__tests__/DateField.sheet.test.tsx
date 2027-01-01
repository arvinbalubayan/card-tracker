import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { act, fireEvent, screen } from '@testing-library/react-native';

import { renderWithProviders } from '../../../test/renderWithProviders';
import { DateField } from '../DateField';

// The iOS presentation: an inline calendar in a sheet (the Android preset never picks it).
jest.mock('../../utils/platform', () => ({
  ...jest.requireActual<object>('../../utils/platform'),
  datePickerPresentation: 'sheet',
}));
// The inline picker, with its props kept so the test can pick a date.
jest.mock('@react-native-community/datetimepicker', () => {
  const { createElement } = jest.requireActual<typeof import('react')>('react');
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  const Picker = (props: object) => createElement(View, { ...props, testID: 'date-picker' });
  return { __esModule: true, default: Picker, DateTimePickerAndroid: { open: jest.fn(), dismiss: jest.fn() } };
});

describe('DateField in a sheet (iOS)', () => {
  it('opens the inline calendar in a sheet and saves each pick', async () => {
    const onChange = jest.fn();
    await renderWithProviders(<DateField label="Next charge" value="2026-12-20" onChange={onChange} testID="date" />);
    await fireEvent.press(screen.getByTestId('date'));
    expect(DateTimePickerAndroid.open).not.toHaveBeenCalled();
    const picker = screen.getByTestId('date-picker');
    expect(picker.props.display).toBe('inline');
    await act(async () => picker.props.onChange({}, new Date(2026, 11, 24)));
    expect(onChange).toHaveBeenCalledWith('2026-12-24');
    await act(async () => picker.props.onChange({}, undefined));
    expect(onChange).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByText('Done'));
    expect(screen.queryByText('Done')).toBeNull();
  });
});
