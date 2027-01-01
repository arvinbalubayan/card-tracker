/**
 * Schema v1. Only `cards` and `settings` are used in Phase 1. The other tables are created
 * now so later phases add data to the same encrypted database without restructuring.
 *
 * OAuth tokens are never stored here; they go in secure storage (Phase 2).
 */
export const SCHEMA_V1 = `
CREATE TABLE cards (
  id TEXT PRIMARY KEY NOT NULL,
  nickname TEXT NOT NULL,
  brand TEXT NOT NULL,
  type TEXT NOT NULL,
  bank TEXT,
  first4 TEXT,
  last4 TEXT NOT NULL,
  exp_month INTEGER NOT NULL,
  exp_year INTEGER NOT NULL,
  color_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_cards_brand_last4 ON cards (brand, last4);

CREATE TABLE email_accounts (
  id TEXT PRIMARY KEY NOT NULL,
  provider TEXT NOT NULL,
  address TEXT NOT NULL,
  display_name TEXT,
  linked_at TEXT NOT NULL,
  last_scan_at TEXT,
  scanned_from TEXT,
  UNIQUE (provider, address)
);

CREATE TABLE subscriptions (
  id TEXT PRIMARY KEY NOT NULL,
  card_id TEXT REFERENCES cards (id) ON DELETE SET NULL,
  service_name TEXT NOT NULL,
  amount_minor INTEGER,
  currency TEXT,
  cycle TEXT,
  next_charge_date TEXT,
  manage_url TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  review_state TEXT NOT NULL DEFAULT 'confirmed',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_subscriptions_card ON subscriptions (card_id);

CREATE TABLE charges (
  id TEXT PRIMARY KEY NOT NULL,
  card_id TEXT REFERENCES cards (id) ON DELETE SET NULL,
  subscription_id TEXT REFERENCES subscriptions (id) ON DELETE SET NULL,
  merchant TEXT NOT NULL,
  amount_minor INTEGER NOT NULL,
  currency TEXT NOT NULL,
  charged_at TEXT NOT NULL,
  card_brand TEXT,
  card_first4 TEXT,
  card_last4 TEXT,
  sources TEXT NOT NULL,
  message_refs TEXT,
  parser_source TEXT,
  confidence REAL,
  review_state TEXT NOT NULL DEFAULT 'confirmed',
  created_at TEXT NOT NULL
);
CREATE INDEX idx_charges_card ON charges (card_id);
CREATE INDEX idx_charges_subscription ON charges (subscription_id);
CREATE INDEX idx_charges_charged_at ON charges (charged_at);

CREATE TABLE settings (
  key TEXT PRIMARY KEY NOT NULL,
  value TEXT NOT NULL
);
`;

/**
 * Schema v2 (Phase 2): receipts, matching and subscriptions.
 * - `service_key` on subscriptions and charges: the service or merchant, for remembered
 *   cards, de-duplication and subscription detection. v1 rows get theirs from
 *   `backfillServiceKeys` (migrations.ts) in the same migration.
 * - `origin` on subscriptions: from receipts, or added by hand.
 * - `card_removed` on charges: its card was deleted ("Its card was removed." in Unassigned).
 * - `service_assignments`: the card remembered for a service (AC8). Deleting the card deletes
 *   the assignment.
 * - `message_fingerprints`: HMAC-SHA-256 of each text that was read (AC9), keyed with a random
 *   key kept in `settings`. The text itself is never stored. Deleting the charge deletes its
 *   fingerprint, so the same text can be shared again.
 */
export const SCHEMA_V2 = `
ALTER TABLE subscriptions ADD COLUMN service_key TEXT;
ALTER TABLE subscriptions ADD COLUMN origin TEXT NOT NULL DEFAULT 'receipt';
ALTER TABLE charges ADD COLUMN service_key TEXT;
ALTER TABLE charges ADD COLUMN card_removed INTEGER NOT NULL DEFAULT 0;
CREATE INDEX idx_subscriptions_service ON subscriptions (service_key, card_id);
CREATE INDEX idx_charges_service ON charges (service_key, card_id, charged_at);

CREATE TABLE service_assignments (
  service_key TEXT PRIMARY KEY NOT NULL,
  card_id TEXT NOT NULL REFERENCES cards (id) ON DELETE CASCADE,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_service_assignments_card ON service_assignments (card_id);

CREATE TABLE message_fingerprints (
  fingerprint TEXT PRIMARY KEY NOT NULL,
  charge_id TEXT REFERENCES charges (id) ON DELETE CASCADE,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_message_fingerprints_charge ON message_fingerprints (charge_id);
`;

/**
 * Schema v3 (Bank SMS, review S4): `sms_origins` on charges, a JSON list of the kinds of app
 * that reported an SMS charge ("messaging", "bank-app"). Two SMS charges merge only when one
 * came from each, the same purchase reported twice.
 */
export const SCHEMA_V3 = `
ALTER TABLE charges ADD COLUMN sms_origins TEXT NOT NULL DEFAULT '[]';
`;

/**
 * Schema v4 (Insights and reminders):
 * - `reminder_lead_days` on subscriptions: the per-subscription renewal reminder (AC12). NULL is
 *   "Use default", 0 is Off, 1, 3, 7 or 14 days before.
 * - `merchant_search` on charges: the merchant, normalised for search (NFD, accents removed,
 *   lower case; `normaliseSearch` in utils/search.ts). v3 rows get theirs from
 *   `backfillMerchantSearch` (migrations.ts) in the same migration.
 * - An index for Payment history's order (charged_at, created_at, id, newest first).
 */
export const SCHEMA_V4 = `
ALTER TABLE subscriptions ADD COLUMN reminder_lead_days INTEGER CHECK (reminder_lead_days IN (0, 1, 3, 7, 14));
ALTER TABLE charges ADD COLUMN merchant_search TEXT NOT NULL DEFAULT '';
CREATE INDEX idx_charges_history ON charges (charged_at DESC, created_at DESC, id DESC);
`;
