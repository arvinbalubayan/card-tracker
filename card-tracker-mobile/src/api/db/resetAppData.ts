import { afterAbandonedOpens, closeDatabase } from './database';
import { deleteDatabaseFiles } from './databaseFiles';
import { deleteDatabaseKey } from './dbKey';
import { resetRepositories } from './index';

export interface ResetAppDataDeps {
  resetRepositories: () => void;
  closeDatabase: () => Promise<void>;
  deleteDatabaseFiles: () => void;
  deleteDatabaseKey: () => Promise<void>;
  /** Runs the cleanup once the background opens closeDatabase didn't wait for have settled. */
  afterAbandonedOpens: (cleanUp: () => void) => Promise<void>;
}

const defaultDeps: ResetAppDataDeps = {
  resetRepositories,
  closeDatabase,
  deleteDatabaseFiles,
  deleteDatabaseKey,
  afterAbandonedOpens,
};

/**
 * Deletes everything Card Tracker stores on this phone: closes the connection, deletes the
 * database file (and its -wal, -shm, -journal files), then deletes the key from secure
 * storage. Files go first: if deleting the key failed, a retry still finds no old data. The
 * next start creates a new key and an empty database. In-memory state is cleared by the
 * caller (the resetApp thunk).
 *
 * closeDatabase doesn't wait for a background open still under way (Bank SMS, review N1). If
 * that open goes on to open the file after it was deleted, it creates a new, keyless one; once
 * it has settled the files are deleted again (security review AC20). The reset doesn't wait for
 * that: a stuck open must not hold it up.
 */
export async function resetAppData(deps: ResetAppDataDeps = defaultDeps): Promise<void> {
  deps.resetRepositories();
  await deps.closeDatabase();
  deps.deleteDatabaseFiles();
  await deps.deleteDatabaseKey();
  void deps.afterAbandonedOpens(deps.deleteDatabaseFiles);
}
