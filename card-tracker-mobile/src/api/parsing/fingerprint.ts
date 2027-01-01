import { hmacSha256, toHex, utf8Bytes } from '../security/hmac';
import { normaliseForFingerprint } from './text';

/**
 * HMAC-SHA-256 (hex) of the normalised text, keyed with the random fingerprint key kept in the
 * encrypted database (settings). Only this value is stored, never the text, so a second share
 * of the same message is recognised (AC9). The key means a stored value can't be checked
 * against a guessed text without the database; Reset app data deletes it with everything else.
 */
export async function fingerprintText(text: string, key: Uint8Array): Promise<string> {
  return toHex(await hmacSha256(key, utf8Bytes(normaliseForFingerprint(text))));
}
