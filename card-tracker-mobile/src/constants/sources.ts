/**
 * Where a charge came from (AC9, AC23; Bank SMS AC6, AC17). Stored on each charge, separate
 * from the `MessageSource` kind: shared and pasted text both come through the `shared-text`
 * source. Bank texts and bank-app alerts read through notification access are both
 * `sms-notification` ("From SMS"). `manual` is a charge added by hand in the charge form
 * (Insights AC4). Email arrives in a later phase.
 */
export type ChargeSource = 'sms-notification' | 'shared-text' | 'pasted-text' | 'manual';

/**
 * Which kind of app posted an `sms-notification` charge (review S4): a Messages app (the bank's
 * text) or the bank's own app (its push alert). Not sensitive; it decides whether two SMS
 * charges are one purchase reported twice. Not shown in the app: both are "From SMS".
 */
export type SmsOrigin = 'messaging' | 'bank-app';

export function isSmsOrigin(value: unknown): value is SmsOrigin {
  return value === 'messaging' || value === 'bank-app';
}

/** Also the display order, whatever order the sources arrived in (AC17). */
export const CHARGE_SOURCES: readonly ChargeSource[] = ['sms-notification', 'shared-text', 'pasted-text', 'manual'];

const LABELS: Record<ChargeSource, string> = {
  'sms-notification': 'From SMS',
  'shared-text': 'Shared text',
  'pasted-text': 'Pasted text',
  manual: 'Added by hand',
};

/**
 * What a screen reader says after "from" (AC17). Separate from the visible labels, which would
 * give "from from sms". "SMS" stays upper case so TalkBack spells it.
 */
const SPOKEN: Record<ChargeSource, string> = {
  'sms-notification': 'SMS',
  'shared-text': 'shared text',
  'pasted-text': 'pasted text',
  // Not read after "from": see formatSourcesSpoken.
  manual: 'added by hand',
};

export function isChargeSource(value: unknown): value is ChargeSource {
  return typeof value === 'string' && (CHARGE_SOURCES as readonly string[]).includes(value);
}

export function sourceLabel(source: ChargeSource): string {
  return LABELS[source];
}

/** The spoken form, for use inside a sentence: "recorded from SMS". */
export function sourceSpoken(source: ChargeSource): string {
  return SPOKEN[source];
}

/** The sources in the fixed display order, without repeats. */
export function orderSources(sources: readonly ChargeSource[]): ChargeSource[] {
  return CHARGE_SOURCES.filter((source) => sources.includes(source));
}

/**
 * Added to a charge read from a Messages text only (AC19): its sender ID could be faked, so it
 * waits for a bank-app alert, a shared or pasted copy, or the user to confirm it.
 */
export const UNCONFIRMED_LABEL = 'not confirmed';

/** "From SMS · Shared text", or "From SMS · not confirmed" (AC19). */
export function formatSources(sources: readonly ChargeSource[], options: { unconfirmed?: boolean } = {}): string {
  const labels = orderSources(sources).map(sourceLabel);
  if (options.unconfirmed) labels.push(UNCONFIRMED_LABEL);
  return labels.join(' · ');
}

/**
 * "SMS and shared text", for screen readers (after "from"). "Added by hand" is not a place a
 * charge came from, so it is left out here; `formatSourcesSpoken` adds it as its own phrase.
 */
export function formatSourcesA11y(sources: readonly ChargeSource[]): string {
  const labels = orderSources(sources)
    .filter((source) => source !== 'manual')
    .map(sourceSpoken);
  if (labels.length <= 1) return labels[0] ?? '';
  return `${labels.slice(0, -1).join(', ')} and ${labels[labels.length - 1]}`;
}

/**
 * The whole spoken source phrase (Insights design 4): "from SMS and shared text", "from pasted
 * text, added by hand", or just "added by hand". Empty when there are no sources.
 */
export function formatSourcesSpoken(sources: readonly ChargeSource[]): string {
  const from = formatSourcesA11y(sources);
  const manual = sources.includes('manual') ? SPOKEN.manual : '';
  if (from && manual) return `from ${from}, ${manual}`;
  if (from) return `from ${from}`;
  return manual;
}
