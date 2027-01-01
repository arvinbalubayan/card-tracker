import sources from '../../modules/notification-intake/config/notification_intake/bank-sources.json';

/**
 * The banks, bank apps and Messages apps Bank SMS reads (AC4, AC16). The values live in one
 * file, modules/notification-intake/config/notification_intake/bank-sources.json, which the
 * native listener reads too (it is packaged as an APK asset), so what the disclosure names is
 * exactly what the code reads. Values marked `verified: false` there could not be checked
 * against a public source and must be confirmed before release.
 *
 * Which notifications are read is decided natively only (IntakeFilter.kt, tested on the JVM).
 */
export interface VerifiedValue {
  verified: boolean;
  source: string;
}

export interface MessagingApp extends VerifiedValue {
  id: string;
  displayName: string;
  package: string;
}

export interface BankSource {
  id: string;
  displayName: string;
  /** The receipt rule for this bank's alerts (src/api/parsing/rules). */
  ruleId: string;
  appPackages: readonly (VerifiedValue & { package: string })[];
  smsSenders: readonly (VerifiedValue & { sender: string })[];
}

export const MESSAGING_APPS: readonly MessagingApp[] = sources.messagingApps;
export const BANK_SOURCES: readonly BankSource[] = sources.banks;

export function bankById(id: string): BankSource | undefined {
  return BANK_SOURCES.find((bank) => bank.id === id);
}

/** "A, B and C". */
function joinNames(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/** "BDO, BPI, Metrobank, Security Bank and UnionBank", in the file's order (design spec 4). */
export const BANK_NAMES_TEXT = joinNames(BANK_SOURCES.map((bank) => bank.displayName));

/** "Google Messages and Samsung Messages". */
export const MESSAGING_APPS_TEXT = joinNames(MESSAGING_APPS.map((app) => app.displayName));

/** Every value that still needs confirming, for the release checklist and the tests. */
export function unverifiedValues(): string[] {
  const out: string[] = [];
  for (const app of MESSAGING_APPS) if (!app.verified) out.push(`package ${app.package}`);
  for (const bank of BANK_SOURCES) {
    for (const p of bank.appPackages) if (!p.verified) out.push(`package ${p.package}`);
    for (const s of bank.smsSenders) if (!s.verified) out.push(`${bank.displayName} sender ${s.sender}`);
  }
  return out;
}
