import { submitBankNotification } from './smsIntake';

/**
 * The headless JS task the native listener starts for each bank text
 * (modules/notification-intake, HeadlessDispatcher.kt), registered in index.ts. It resolves when
 * the text has been processed or dropped, and never rejects, so the native task always ends.
 */
export async function handleBankNotification(data: unknown): Promise<void> {
  await submitBankNotification(data);
}
