/** iOS shows the time picker in a bottom sheet (RemindersSection renders it). */
export const timePickerPresentation: 'dialog' | 'sheet' = 'sheet';

export function openTimePicker(_value: string): Promise<string | null> {
  return Promise.resolve(null);
}
