/**
 * Reminder copy (Insights design 4, 5.6, 5.7, 6). Every string here so tests can assert it.
 *
 * Notification text (section 6.2) never includes an amount, currency, card nickname, last 4,
 * brand, bank, cycle or date: only the service name as stored, or "A card".
 */
export const NOTIFICATION = {
  renewalTitle: (service: string, days: number) => {
    if (days <= 0) return `${service} renews today`;
    if (days === 1) return `${service} renews tomorrow`;
    return `${service} renews in ${days} days`;
  },
  renewalBody: 'Tap to see the details.',
  cardTitle: 'A card expires soon',
  cardEarlyBody: 'Tap to see which card and update its subscriptions.',
  cardMonthBody: 'It expires at the end of this month. Tap to see which one.',
} as const;

export const CHANNEL = {
  name: 'Reminders',
  description: 'Before a subscription renews or a card expires. Shows only the service name, never the amount, card or bank.',
} as const;

/** "Off", "1 day before", "3 days before". */
export function leadLabel(days: number): string {
  if (days <= 0) return 'Off';
  return days === 1 ? '1 day before' : `${days} days before`;
}

/** "Use default (3 days)", "Use default (1 day)", "Use default (off)". */
export function defaultLeadLabel(defaultDays: number): string {
  if (defaultDays <= 0) return 'Use default (off)';
  return `Use default (${defaultDays === 1 ? '1 day' : `${defaultDays} days`})`;
}

export const SETTINGS = {
  section: 'Reminders',
  notificationsLabel: 'Notifications',
  allowed: 'Allowed',
  notAllowed: 'Not allowed',
  blocked: 'Blocked',
  off: 'Off',
  notAskedSub: 'Allow notifications so reminders can show.',
  allowButton: 'Allow notifications',
  blockedBanner:
    "Notifications are off for Card Tracker, so reminders can't show. You can allow them in your phone's settings.",
  channelOffBanner: "Reminders are turned off in your phone's settings.",
  openSettings: 'Open phone settings',
  renewalsLabel: 'Before renewals',
  renewalsSub: 'For each subscription, unless you change it there',
  renewalsSheet: 'Remind me before renewals',
  renewalsNote: 'Yearly plans can have their own reminder. Open the subscription and change Reminder.',
  expiryLabel: 'Card expiry',
  expirySubOn: 'Plus a reminder on the 1st of the month a card expires',
  expirySubOff: 'No reminders for expiring cards',
  expirySheet: 'Remind me before a card expires',
  timeLabel: 'Reminder time',
  timeSub: 'When reminders show on the day',
  caption: 'Reminders show only the service name, never the amount or card.',
  saveFailed: "Couldn't save the setting. Please try again.",
} as const;

export const OVERRIDE = {
  label: 'Reminder',
  sheetTitle: (service: string) => `Reminder for ${service}`,
  saved: (service: string, choice: string) => `Reminder for ${service}: ${choice}.`,
  failed: "That didn't work. Please try again.",
  change: 'Change',
  changeA11y: (service: string) => `Change reminder for ${service}`,
  // Form helpers (5.7.1), the first that applies.
  formCancelled: "Cancelled subscriptions don't get reminders.",
  formNoDate: 'Reminders need a next charge date.',
  formBlocked: 'Notifications are blocked, so this reminder can\'t show. You can change that in Settings.',
  // Detail sub-labels (5.7.2).
  detailCancelled: 'Not for cancelled subscriptions',
  detailNoDate: 'Needs a next charge date',
  detailBlocked: 'Notifications are blocked. See Settings.',
  detailDeferred: 'Will be set closer to the date',
  detailDueNow: 'Due now. It should show shortly',
  detailNext: (when: string) => `Next: ${when}`,
} as const;

export const ASK = {
  /** After the automatic prompt was allowed (F7). */
  allowed: (days: number) => `You'll get a reminder ${days === 1 ? '1 day' : `${days} days`} before it renews.`,
  /** After it was refused, after the save message ("Netflix added. Reminders can't show…"). */
  refusedSuffix: "Reminders can't show until you allow notifications in Settings.",
} as const;

export const TAP = {
  subscriptionGone: 'That subscription is no longer in Card Tracker.',
  cardGone: 'That card is no longer in Card Tracker.',
} as const;
