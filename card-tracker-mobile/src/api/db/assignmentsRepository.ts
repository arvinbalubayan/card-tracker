import type { SqlDriver } from './driver';

/**
 * The card remembered for each service (AC8). Set when the user picks a card for a charge or a
 * subscription; used for later receipts from that service that have no card digits. Deleting
 * the card deletes its assignments (ON DELETE CASCADE).
 */
export interface AssignmentsRepository {
  get(serviceKey: string): Promise<string | null>;
  set(serviceKey: string, cardId: string): Promise<void>;
  clearForCard(cardId: string): Promise<void>;
}

export function createAssignmentsRepository(db: SqlDriver, now: () => string = () => new Date().toISOString()): AssignmentsRepository {
  return {
    async get(serviceKey) {
      const row = await db.getFirstAsync<{ card_id: string }>(
        'SELECT card_id FROM service_assignments WHERE service_key = ?;',
        [serviceKey],
      );
      return row?.card_id ?? null;
    },

    async set(serviceKey, cardId) {
      await db.runAsync(
        `INSERT INTO service_assignments (service_key, card_id, updated_at) VALUES (?, ?, ?)
          ON CONFLICT (service_key) DO UPDATE SET card_id = excluded.card_id, updated_at = excluded.updated_at;`,
        [serviceKey, cardId, now()],
      );
    },

    async clearForCard(cardId) {
      await db.runAsync('DELETE FROM service_assignments WHERE card_id = ?;', [cardId]);
    },
  };
}
