/**
 * Merchant search (Insights AC3): case and accents are ignored, so "nestle" finds "Nestlé" and
 * "jollibee" finds "JOLLIBEE". The same normalisation is stored with each charge
 * (`charges.merchant_search`, migration v4) and applied to what the user types.
 */

/** No merchant name is longer than this, so typed text past it is ignored (design 5.2.1). */
export const SEARCH_MAX = 40;

// Combining diacritical marks, left over after NFD splits "é" into "e" + U+0301.
const COMBINING_MARKS = /[\u0300-\u036f]/g;

/** NFD, combining marks removed, lower case, spaces collapsed and trimmed. */
export function normaliseSearch(text: string): string {
  return text.normalize('NFD').replace(COMBINING_MARKS, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

/** The typed search as a LIKE pattern: normalised, cut to SEARCH_MAX, with `%`, `_` and `\` escaped. */
export function searchPattern(typed: string): string | null {
  const value = normaliseSearch(typed.slice(0, SEARCH_MAX));
  if (value === '') return null;
  return `%${value.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}
