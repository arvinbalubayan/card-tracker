import { looksLikeCardNumber } from '../../../utils/validation';
import { cleanMerchant } from '../extract';

/**
 * The item on a store receipt ("Item: Duolingo Super"), without a price on the same line.
 * Null when the receipt names none.
 */
export function findItemName(text: string, labels: RegExp): string | null {
  const match = new RegExp(String.raw`(?:${labels.source})\s*:\s*([^\n]+)`, 'i').exec(text);
  if (!match?.[1]) return null;
  const name = cleanMerchant(
    match[1]
      // A name is at most 40 characters: cut first, so the patterns below stay cheap on a long line.
      .slice(0, 120)
      // Stop at the end of the sentence.
      .replace(/\.\s.*$/, '')
      // Drop a price, a cycle or a dash clause at the end of the line.
      .replace(/\s+(?:[₱$€£¥]|PHP|USD|[A-Z]{3}\s)\s?[\d,.]+.*$/, '')
      .replace(/\s+[\d,]+\.\d{2}.*$/, '')
      .replace(/\s*\((?:monthly|yearly|annual|weekly)\)\s*$/i, '')
      .replace(/\s+[-–]\s+.*$/, ''),
  );
  // A card number is never an item name to save.
  return name.length >= 2 && name.length <= 40 && !looksLikeCardNumber(name) ? name : null;
}
