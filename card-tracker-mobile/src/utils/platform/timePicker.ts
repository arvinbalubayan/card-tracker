// Fallback used by TypeScript and by platforms without a specific file.
// Metro resolves timePicker.android.ts / .ios.ts first on those platforms.
export const timePickerPresentation: 'dialog' | 'sheet' = 'sheet';

export function openTimePicker(_value: string): Promise<string | null> {
  return Promise.resolve(null);
}
