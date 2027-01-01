/** iOS shows the inline calendar in a bottom sheet (DateField renders it). */
export const datePickerPresentation: 'dialog' | 'sheet' = 'sheet';

export function openDatePicker(_value: Date, _options: { maximumDate?: Date } = {}): Promise<Date | null> {
  return Promise.resolve(null);
}
