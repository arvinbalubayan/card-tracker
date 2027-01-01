/**
 * Whether a text carries a link (AC19). Phishing texts that fake a bank's sender ID almost
 * always do; real charge alerts don't. A Messages text with a link isn't saved automatically
 * (Bank SMS); the user can still share or paste it. One literal alternation: linear time.
 *
 * "t.co" and the other shorteners need a word boundary on both sides, so "NETFLIX.COM" or
 * "SAMPLE MART.CO" don't count.
 */
const LINK =
  /\bhttps?:\/\/|\bwww\.|\b(?:bit\.ly|tinyurl\.com|tinyurl|t\.co|goo\.gl|rb\.gy|is\.gd|cutt\.ly|shorturl\.at|shorturl)\b/i;

export function containsLink(text: string): boolean {
  return LINK.test(text);
}
