/**
 * Manage-link helpers (AC15). Only https:// links are accepted. The hostname is parsed here
 * rather than with `URL`, so it behaves the same on every JS engine, and it is shown in
 * ASCII (punycode): an internationalised look-alike name shows as "xn--…".
 */

export const URL_MAX = 2048;

export const urlMessages = {
  invalid: 'Use a link that starts with https://',
} as const;

// https://, then a host with no user info ("user@"), an optional port, then the rest.
const HTTPS_URL = /^https:\/\/([^\s/?#@:\\]+)(?::(\d{1,5}))?([/?#][^\s]*)?$/i;
const ASCII_LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

// RFC 3492 punycode, for internationalised labels.
const BASE = 36;
const T_MIN = 1;
const T_MAX = 26;
const SKEW = 38;
const DAMP = 700;
const INITIAL_BIAS = 72;
const INITIAL_N = 128;

function adapt(delta: number, numPoints: number, firstTime: boolean): number {
  let d = firstTime ? Math.floor(delta / DAMP) : delta >> 1;
  d += Math.floor(d / numPoints);
  let k = 0;
  while (d > ((BASE - T_MIN) * T_MAX) >> 1) {
    d = Math.floor(d / (BASE - T_MIN));
    k += BASE;
  }
  return k + Math.floor(((BASE - T_MIN + 1) * d) / (d + SKEW));
}

function digitToChar(digit: number): string {
  return String.fromCharCode(digit + 22 + 75 * (digit < 26 ? 1 : 0));
}

function punycodeEncode(input: string): string {
  const codePoints = Array.from(input, (ch) => ch.codePointAt(0) ?? 0);
  let output = codePoints.filter((cp) => cp < 0x80).map((cp) => String.fromCharCode(cp)).join('');
  const basicLength = output.length;
  let handled = basicLength;
  if (basicLength > 0) output += '-';
  let n = INITIAL_N;
  let delta = 0;
  let bias = INITIAL_BIAS;
  while (handled < codePoints.length) {
    const m = Math.min(...codePoints.filter((cp) => cp >= n));
    delta += (m - n) * (handled + 1);
    n = m;
    for (const cp of codePoints) {
      if (cp < n) delta += 1;
      if (cp === n) {
        let q = delta;
        for (let k = BASE; ; k += BASE) {
          const t = k <= bias ? T_MIN : k >= bias + T_MAX ? T_MAX : k - bias;
          if (q < t) break;
          output += digitToChar(t + ((q - t) % (BASE - t)));
          q = Math.floor((q - t) / (BASE - t));
        }
        output += digitToChar(q);
        bias = adapt(delta, handled + 1, handled === basicLength);
        delta = 0;
        handled += 1;
      }
    }
    delta += 1;
    n += 1;
  }
  return output;
}

/** A hostname in ASCII: each non-ASCII label becomes "xn--…". */
export function toAsciiHostname(host: string): string {
  return host
    .normalize('NFC')
    .toLowerCase()
    .split('.')
    .map((label) =>
      Array.from(label).every((ch) => (ch.codePointAt(0) ?? 0) < 0x80) ? label : `xn--${punycodeEncode(label)}`,
    )
    .join('.');
}

interface ParsedHttpsUrl {
  hostname: string;
}

function parseHttpsUrl(value: string): ParsedHttpsUrl | null {
  const text = value.trim();
  if (text.length === 0 || text.length > URL_MAX) return null;
  const match = HTTPS_URL.exec(text);
  if (!match?.[1]) return null;
  const hostname = toAsciiHostname(match[1]);
  const labels = hostname.split('.');
  if (labels.length < 2) return null;
  if (!labels.every((label) => ASCII_LABEL.test(label))) return null;
  // The top-level domain is letters (or an IDN), never a number: no bare IP addresses.
  const tld = labels[labels.length - 1] ?? '';
  if (!/^(?:[a-z]{2,63}|xn--[a-z0-9-]+)$/.test(tld)) return null;
  const port = match[2];
  if (port !== undefined && (Number(port) < 1 || Number(port) > 65535)) return null;
  return { hostname };
}

/** Null when the link is a valid https:// URL, otherwise the error message. */
export function validateHttpsUrl(value: string): string | null {
  return parseHttpsUrl(value) ? null : urlMessages.invalid;
}

export function isValidHttpsUrl(value: string): boolean {
  return parseHttpsUrl(value) !== null;
}

/** "www.netflix.com" for "https://www.netflix.com/youraccount". Null for an invalid link. */
export function displayHostname(value: string): string | null {
  return parseHttpsUrl(value)?.hostname ?? null;
}
