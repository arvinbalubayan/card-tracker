import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';

/** Android shows the system time dialog. */
export const timePickerPresentation: 'dialog' | 'sheet' = 'dialog';

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

/**
 * Opens the system time dialog at "HH:mm" (12 or 24-hour, as the phone is set). Resolves with
 * the picked "HH:mm", or null when dismissed.
 */
export function openTimePicker(value: string): Promise<string | null> {
  const [h, m] = value.split(':').map(Number);
  const start = new Date();
  start.setHours(h ?? 9, m ?? 0, 0, 0);
  return new Promise((resolve) => {
    DateTimePickerAndroid.open({
      value: start,
      mode: 'time',
      onChange: (event, date) => resolve(event.type === 'set' && date ? `${pad(date.getHours())}:${pad(date.getMinutes())}` : null),
    });
  });
}
