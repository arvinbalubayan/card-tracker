// Fallback used by TypeScript and by platforms without a specific file.
// Metro resolves datePicker.android.ts / .ios.ts first on those platforms.
export const datePickerPresentation: 'dialog' | 'sheet' = 'sheet';

export function openDatePicker(_value: Date, _options: { maximumDate?: Date } = {}): Promise<Date | null> {
  return Promise.resolve(null);
}
