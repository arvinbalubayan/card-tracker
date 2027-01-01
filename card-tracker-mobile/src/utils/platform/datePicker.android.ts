import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';

/** Android shows the system date dialog. */
export const datePickerPresentation: 'dialog' | 'sheet' = 'dialog';

/** Opens the system date dialog. Resolves with the picked date, or null when dismissed. */
export function openDatePicker(value: Date, options: { maximumDate?: Date } = {}): Promise<Date | null> {
  return new Promise((resolve) => {
    DateTimePickerAndroid.open({
      value,
      mode: 'date',
      maximumDate: options.maximumDate,
      onChange: (event, date) => resolve(event.type === 'set' && date ? date : null),
    });
  });
}
