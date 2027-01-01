import { File } from 'expo-file-system';
import { defaultDatabaseDirectory } from 'expo-sqlite';

export const DATABASE_NAME = 'cardtracker.db';

/**
 * The files SQLite keeps next to the database, then the database itself. The main file goes
 * last, so a leftover -wal can never be replayed into a new database created after a reset.
 */
const DATABASE_FILE_SUFFIXES = ['-wal', '-shm', '-journal', ''] as const;

function directoryUri(): string {
  const dir = String(defaultDatabaseDirectory);
  return dir.startsWith('file://') ? dir : `file://${dir}`;
}

export function databaseFile(suffix: string): File {
  return new File(directoryUri(), `${DATABASE_NAME}${suffix}`);
}

/** Whether the encrypted database file is already on this phone. */
export function databaseFileExists(): boolean {
  return databaseFile('').exists;
}

/** Deletes the database file and its -wal, -shm and -journal files. The connection must be closed. */
export function deleteDatabaseFiles(): void {
  for (const suffix of DATABASE_FILE_SUFFIXES) {
    const file = databaseFile(suffix);
    if (file.exists) file.delete();
  }
  if (DATABASE_FILE_SUFFIXES.some((suffix) => databaseFile(suffix).exists)) {
    throw new Error('The database files could not be deleted.');
  }
}
