import { createAssignmentsRepository, type AssignmentsRepository } from './assignmentsRepository';
import { createCardsRepository, type CardsRepository } from './cardsRepository';
import { createChargesRepository, type ChargesRepository } from './chargesRepository';
import { getDatabase, getExistingDatabase } from './database';
import { databaseFileExists } from './databaseFiles';
import { hasDatabaseKey } from './dbKey';
import type { SqlDriver } from './driver';
import { createSettingsRepository, type SettingsRepository } from './settingsRepository';
import { createSubscriptionsRepository, type SubscriptionsRepository } from './subscriptionsRepository';
import { queuedTransaction } from './transactionQueue';

export interface Repositories {
  cards: CardsRepository;
  settings: SettingsRepository;
  charges: ChargesRepository;
  subscriptions: SubscriptionsRepository;
  assignments: AssignmentsRepository;
  /**
   * Runs `task` in one transaction on the shared connection (never an exclusive one). Calls are
   * queued: only one transaction runs at a time.
   */
  transaction(task: () => Promise<void>): Promise<void>;
}

export function createRepositories(db: SqlDriver): Repositories {
  return {
    cards: createCardsRepository(db),
    settings: createSettingsRepository(db),
    charges: createChargesRepository(db),
    subscriptions: createSubscriptionsRepository(db),
    assignments: createAssignmentsRepository(db),
    transaction: (task) => queuedTransaction(db, task),
  };
}

let repositories: Promise<Repositories> | null = null;

/** Repositories over the shared encrypted connection. */
export function getRepositories(): Promise<Repositories> {
  if (!repositories) {
    repositories = getDatabase()
      .then(createRepositories)
      .catch((error: unknown) => {
        repositories = null;
        throw error;
      });
  }
  return repositories;
}

export interface ExistingRepositoriesDeps {
  databaseExists: () => boolean;
  hasKey: () => Promise<boolean>;
  open: () => Promise<Repositories>;
}

const existingDeps: ExistingRepositoriesDeps = {
  databaseExists: databaseFileExists,
  hasKey: hasDatabaseKey,
  // Never `getRepositories`: its key loader would create a key (review B3).
  open: () => getExistingDatabase().then(createRepositories),
};

/**
 * The repositories only when the encrypted database and its key are already there (Bank SMS in
 * the background, AC8). Unlike `getRepositories`, this never creates a key or a database: before
 * the app is set up, mid-reset, or while secure storage is locked it returns null, and the
 * caller drops what it was going to save.
 */
export async function getExistingRepositories(deps: ExistingRepositoriesDeps = existingDeps): Promise<Repositories | null> {
  if (repositories) return repositories.catch(() => null);
  try {
    if (!deps.databaseExists()) return null;
    if (!(await deps.hasKey())) return null;
    return await deps.open();
  } catch {
    return null;
  }
}

/** Drops the cached repositories, so the next call opens the database again (Reset app data). */
export function resetRepositories(): void {
  repositories = null;
}

export type { AssignmentsRepository } from './assignmentsRepository';
export type { CardsRepository } from './cardsRepository';
export type { ChargesRepository } from './chargesRepository';
export type { AppSettings, ReminderLog, ReminderLogEntry, SettingsRepository } from './settingsRepository';
export type { SubscriptionsRepository } from './subscriptionsRepository';
export { DEFAULT_SETTINGS, EXPIRY_LEAD_CHOICES, isReminderTime, RENEWAL_LEAD_CHOICES } from './settingsRepository';
