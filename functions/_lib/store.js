// Authoritative order state lives in Cloudflare D1. Multi-row changes use one D1 batch,
// which SQLite executes as a single transaction. KV is no longer used for orders.
const SEC = 1000;
const TTL = { pending: 7 * 24 * 3600, designPending: 7 * 24 * 3600, designPaid: 30 * 24 * 3600, anomaly: 90 * 24 * 3600 };

export const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS intents (
    id TEXT PRIMARY KEY,
    record TEXT NOT NULL,
    expires_at INTEGER
  )`,
  `CREATE INDEX IF NOT EXISTS intents_expiry ON intents(expires_at)`,
  `CREATE TABLE IF NOT EXISTS designs (
    id TEXT PRIMARY KEY,
    data TEXT NOT NULL,
    expires_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS designs_expiry ON designs(expires_at)`,
  `CREATE TABLE IF NOT EXISTS order_intents (
    order_id TEXT PRIMARY KEY,
    intent TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS revocations (
    intent TEXT PRIMARY KEY,
    data TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS refund_orders (
    order_id TEXT PRIMARY KEY,
    data TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS processed_events (
    event_key TEXT PRIMARY KEY,
    event_type TEXT NOT NULL,
    event_id TEXT NOT NULL,
    processed_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS anomalies (
    id TEXT PRIMARY KEY,
    data TEXT NOT NULL,
    expires_at INTEGER NOT NULL
  )`,
];

export class D1Store {
  constructor(db, now = Date.now) { this.db = db; this.now = now; }
  stmt(sql, ...args) { return this.db.prepare(sql).bind(...args); }
  async batch(statements) { if (statements.length) await this.db.batch(statements); }

  async getIntent(id) {
    const row = await this.stmt('SELECT record FROM intents WHERE id=? AND (expires_at IS NULL OR expires_at>?)', id, this.now()).first();
    return row ? JSON.parse(row.record) : null;
  }
  async putPending(intent, record, design) {
    const now = this.now();
    await this.batch([
      this.stmt('INSERT INTO intents(id,record,expires_at) VALUES(?,?,?)', intent, JSON.stringify(record), now + TTL.pending * SEC),
      this.stmt('INSERT INTO designs(id,data,expires_at) VALUES(?,?,?)', intent, JSON.stringify(design), now + TTL.designPending * SEC),
    ]);
  }
  async updatePending(intent, record) {
    // Only a still-pending, unexpired checkout may receive its session metadata.
    await this.stmt("UPDATE intents SET record=?, expires_at=? WHERE id=? AND json_extract(record,'$.status')='pending' AND expires_at>?", JSON.stringify(record), this.now() + TTL.pending * SEC, intent, this.now()).run();
  }
  async putDesign(id, data) {
    await this.stmt('INSERT INTO designs(id,data,expires_at) VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data, expires_at=excluded.expires_at', id, JSON.stringify(data), this.now() + TTL.designPending * SEC).run();
  }
  async getDesign(id) {
    const row = await this.stmt('SELECT data FROM designs WHERE id=? AND expires_at>?', id, this.now()).first();
    return row ? JSON.parse(row.data) : null;
  }
  async deletePendingAbandoned(intent) {
    // Rollback only removes an unpaid checkout. Never delete a concurrently paid order.
    await this.batch([
      this.stmt("DELETE FROM designs WHERE id=? AND EXISTS(SELECT 1 FROM intents WHERE id=? AND json_extract(record,'$.status')='pending')", intent, intent),
      this.stmt("DELETE FROM intents WHERE id=? AND json_extract(record,'$.status')='pending'", intent),
    ]);
  }
  async getRevocation(intent) {
    const row = await this.stmt('SELECT data FROM revocations WHERE intent=?', intent).first();
    return row ? JSON.parse(row.data) : null;
  }
  async getOrderIntent(orderId) {
    if (!orderId) return null;
    const row = await this.stmt('SELECT intent FROM order_intents WHERE order_id=?', orderId).first();
    return row?.intent || null;
  }
  async getRefundForOrder(orderId) {
    if (!orderId) return null;
    const row = await this.stmt('SELECT data FROM refund_orders WHERE order_id=?', orderId).first();
    return row ? JSON.parse(row.data) : null;
  }
  async recordEvent(eventKey, event) {
    await this.stmt('INSERT OR IGNORE INTO processed_events(event_key,event_type,event_id,processed_at) VALUES(?,?,?,?)', eventKey, event.eventType, event.eventId, this.now()).run();
  }
  async recordAnomaly(eventId, reason, payload) {
    const id = `${eventId}:${reason}`;
    await this.stmt('INSERT INTO anomalies(id,data,expires_at) VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data, expires_at=excluded.expires_at', id, JSON.stringify({ reason, ...payload }), this.now() + TTL.anomaly * SEC).run();
  }

  // All statements below commit together. A refund racing a payment is serialized by D1:
  // refund adds a permanent tombstone; payment only succeeds from pending with none present.
  async applyPaid({ intent, eventKey, event, record, designPaidTtl = TTL.designPaid }) {
    const now = this.now();
    const orderId = event.data?.orderId || null;
    const paidAt = new Date(now).toISOString();
    await this.batch([
      this.stmt("UPDATE intents SET record=json_set(record,'$.status','paid','$.orderId',?,'$.paymentId',?,'$.buyerEmail',?,'$.paidAmount',?,'$.currency','USD','$.paidAt',?,'$.webhookEnvironment',?), expires_at=NULL WHERE id=? AND json_extract(record,'$.status')='pending' AND NOT EXISTS(SELECT 1 FROM revocations WHERE intent=?) AND (? IS NULL OR NOT EXISTS(SELECT 1 FROM refund_orders WHERE order_id=?)) AND NOT EXISTS(SELECT 1 FROM order_intents WHERE order_id=? AND intent<>?)", orderId, event.data?.paymentId || null, event.data?.buyerEmail || null, record.paidAmount, paidAt, event.mode, intent, intent, orderId, orderId, orderId, intent),
      this.stmt("INSERT OR IGNORE INTO order_intents(order_id,intent) SELECT ?,? WHERE EXISTS(SELECT 1 FROM intents WHERE id=? AND json_extract(record,'$.status')='paid' AND json_extract(record,'$.orderId')=?)", orderId, intent, intent, orderId),
      this.stmt("UPDATE designs SET expires_at=? WHERE id=? AND EXISTS(SELECT 1 FROM intents WHERE id=? AND json_extract(record,'$.status')='paid' AND json_extract(record,'$.orderId')=?)", now + designPaidTtl * SEC, intent, intent, orderId),
    ]);
    return this.getIntent(intent);
  }

  async applyRefund({ intent, data, orderId, eventId, mode }) {
    const at = new Date(this.now()).toISOString();
    const statements = [
      this.stmt('INSERT INTO revocations(intent,data) VALUES(?,?) ON CONFLICT(intent) DO UPDATE SET data=excluded.data', intent, JSON.stringify({ at, mode, eventId, amount: data.refundedAmount || data.amount || null })),
      this.stmt("UPDATE intents SET record=json_set(record,'$.status','refunded','$.refundedAmount',?,'$.refundedAt',?) WHERE id=?", data.refundedAmount || data.amount || null, at, intent),
    ];
    if (orderId) statements.push(this.stmt('INSERT INTO refund_orders(order_id,data) VALUES(?,?) ON CONFLICT(order_id) DO UPDATE SET data=excluded.data', orderId, JSON.stringify({ intent, at, eventId, mode })));
    await this.batch(statements);
    return this.getIntent(intent);
  }
  async recordOrphanRefund(orderId, data) {
    await this.stmt('INSERT INTO refund_orders(order_id,data) VALUES(?,?) ON CONFLICT(order_id) DO UPDATE SET data=excluded.data', orderId, JSON.stringify(data)).run();
  }
}

export function storeFor(env) {
  if (!env.DB) throw new Error('The CUTTERBASE_DB binding is missing.');
  return new D1Store(env.DB);
}
