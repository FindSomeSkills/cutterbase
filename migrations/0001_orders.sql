-- Cutterbase transactional order store. Applied to D1 database cutterbase-orders.
CREATE TABLE IF NOT EXISTS intents (
  id TEXT PRIMARY KEY,
  record TEXT NOT NULL,
  expires_at INTEGER
);
CREATE INDEX IF NOT EXISTS intents_expiry ON intents(expires_at);
CREATE TABLE IF NOT EXISTS designs (
  id TEXT PRIMARY KEY,
  data TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS designs_expiry ON designs(expires_at);
CREATE TABLE IF NOT EXISTS order_intents (
  order_id TEXT PRIMARY KEY,
  intent TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS revocations (
  intent TEXT PRIMARY KEY,
  data TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS refund_orders (
  order_id TEXT PRIMARY KEY,
  data TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS processed_events (
  event_key TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  event_id TEXT NOT NULL,
  processed_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS anomalies (
  id TEXT PRIMARY KEY,
  data TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
