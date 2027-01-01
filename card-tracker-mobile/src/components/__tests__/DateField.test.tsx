import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { act, fireEvent, screen } from '@testing-library/react-native';

import { renderWithProviders } from '../../../test/renderWithProviders';
import { DateField } from '../DateField';

// The date field with the Android dialog (the iOS sheet is in DateField.sheet.test.tsx).

const open = jest.mocked(DateTimePickerAndroid.open);
type OpenArgs = Parameters<typeof DateTimePickerAndroid.open>[0];
const lastOpen = () => open.mock.calls.at(-1)![0] as OpenArgs & { onChange: (e: { type: string }, d?: Date) => void };

async function setup(props: Partial<React.ComponentProps<typeof DateField>> = {}) {
  const onChange = jest.fn();
  await renderWithProviders(<DateField label="Next charge" value={null} onChange={onChange} testID="date" {...props} />);
  return onChange;
}

beforeEach(() => {
  open.mockClear();
});

describe('DateField on Android', () => {
  it('opens the dialog on the current value with the latest allowed date, and saves the pick', async () => {
    const max = new Date(2027, 0, 1);
    const onChange = await setup({ value: '2026-12-20', maximumDate: max });
    expect(screen.getByLabelText(/^Next charge, /)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('date'));
    const args = lastOpen();
    expect(args.value).toEqual(new Date(2026, 11, 20));
    expect(args.maximumDate).toBe(max);
    await act(async () => args.onChange({ type: 'set' }, new Date(2026, 11, 25)));
    expect(onChange).toHaveBeenCalledWith('2026-12-25');
  });

  it('changes nothing when the dialog is dismissed', async () => {
    const onChange = await setup();
    expect(screen.getByLabelText('Next charge, Not set')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('date'));
    await act(async () => lastOpen().onChange({ type: 'dismissed' }));
    expect(onChange).not.toHaveBeenCalled();
  });

  it('Clear empties the value', async () => {
    const onChange = await setup({ value: '2026-12-20' });
    await fireEvent.press(screen.getByTestId('date-clear'));
    expect(onChange).toHaveBeenCalledWith(null);
  });

  it('hides Clear when not clearable, and shows an error over the helper', async () => {
    await setup({ value: '2026-12-20', clearable: false, error: 'Pick a date', helper: 'Some help' });
    expect(screen.queryByTestId('date-clear')).toBeNull();
    expect(screen.getByTestId('date-error')).toBeTruthy();
    expect(screen.queryByText('Some help')).toBeNull();
  });

  it('shows the helper when there is no error', async () => {
    await setup({ helper: 'This date has passed', helperTone: 'warning' });
    expect(screen.getByText('This date has passed')).toBeTruthy();
  });
});
