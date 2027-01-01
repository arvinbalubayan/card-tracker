import * as Clipboard from 'expo-clipboard';

/**
 * Reads the clipboard's text once, when the user taps Paste (5.2). Never called in the
 * background and never kept: the caller puts it straight into the field.
 */
export async function readClipboardText(): Promise<string> {
  try {
    return await Clipboard.getStringAsync();
  } catch {
    return '';
  }
}
