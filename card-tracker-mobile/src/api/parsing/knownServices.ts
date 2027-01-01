import type { SubscriptionCycle } from '../../utils/money';

/**
 * Services the rules know (AC3, AC15). `descriptor` matches the merchant name as it appears in
 * a bank alert ("NETFLIX.COM", "OPENAI *CHATGPT SUBSCR"). `manageUrl` is each service's public
 * account page for changing or cancelling a plan. Users can edit it.
 */
export interface KnownService {
  key: string;
  name: string;
  descriptor: RegExp;
  manageUrl: string;
  /** Whether every charge from this service is a subscription. */
  subscription: boolean;
  defaultCycle: SubscriptionCycle;
}

export const KNOWN_SERVICES: readonly KnownService[] = [
  {
    key: 'netflix',
    name: 'Netflix',
    descriptor: /netflix/i,
    manageUrl: 'https://www.netflix.com/youraccount',
    subscription: true,
    defaultCycle: 'monthly',
  },
  {
    key: 'spotify',
    name: 'Spotify',
    descriptor: /spotify/i,
    manageUrl: 'https://www.spotify.com/account/subscription/',
    subscription: true,
    defaultCycle: 'monthly',
  },
  {
    key: 'youtube-premium',
    name: 'YouTube Premium',
    descriptor: /youtube\s?(?:premium|music)|google\s?\*\s?youtube/i,
    manageUrl: 'https://www.youtube.com/paid_memberships',
    subscription: true,
    defaultCycle: 'monthly',
  },
  {
    key: 'disney-plus',
    name: 'Disney+',
    descriptor: /disney\s?(?:\+|plus)/i,
    manageUrl: 'https://www.disneyplus.com/account',
    subscription: true,
    defaultCycle: 'monthly',
  },
  {
    key: 'amazon-prime',
    name: 'Amazon Prime',
    descriptor: /amazon\s?prime|amzn\s?prime|prime\s?video/i,
    manageUrl: 'https://www.amazon.com/gp/primecentral',
    subscription: true,
    defaultCycle: 'monthly',
  },
  {
    key: 'chatgpt',
    name: 'ChatGPT',
    descriptor: /openai|chatgpt/i,
    manageUrl: 'https://chatgpt.com/#settings/Subscription',
    subscription: true,
    defaultCycle: 'monthly',
  },
  {
    key: 'microsoft-365',
    name: 'Microsoft 365',
    descriptor: /microsoft\s?\*?\s?365|office\s?365|msft\s?\*\s?(?:microsoft\s?)?365/i,
    manageUrl: 'https://account.microsoft.com/services',
    subscription: true,
    defaultCycle: 'yearly',
  },
  {
    // Google Play sells one-off purchases too, so only a receipt that says so is a subscription.
    key: 'google-play',
    name: 'Google Play',
    descriptor: /google\s?\*|google\s?play/i,
    manageUrl: 'https://play.google.com/store/account/subscriptions',
    subscription: false,
    defaultCycle: 'monthly',
  },
  {
    // Apple bills one-off purchases too.
    key: 'apple',
    name: 'Apple',
    descriptor: /apple\.com\/bill|\bapple\b|itunes/i,
    manageUrl: 'https://apps.apple.com/account/subscriptions',
    subscription: false,
    defaultCycle: 'monthly',
  },
];

export function getKnownService(key: string): KnownService | undefined {
  return KNOWN_SERVICES.find((s) => s.key === key);
}

/** The known service a bank-alert merchant name belongs to. More specific services come first. */
export function findKnownService(merchant: string): KnownService | undefined {
  return KNOWN_SERVICES.find((s) => s.descriptor.test(merchant));
}

/** A key for any merchant: "netflix" for a known service, "m:sm-supermarket" otherwise. */
export function serviceKeyFor(merchant: string): string {
  const known = findKnownService(merchant);
  if (known) return known.key;
  return merchantKey(merchant);
}

/**
 * Letters of any script are kept ("m:セブン" stays distinct from "m:ジョリビー"); accents on Latin
 * letters are dropped, and spaces, punctuation and symbols become "-".
 */
export function merchantKey(merchant: string): string {
  const slug = merchant
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[\s!-/:-@[-`{-~\u00a0-\u00bf\u00d7\u00f7\u2000-\u206f\u20a0-\u20cf\u3000-\u303f\uff01-\uff0f]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `m:${slug || 'unknown'}`;
}
