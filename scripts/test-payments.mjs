// Isolated tests for payment modes, signed-event state transitions and the paid STL download gate.
import assert from 'node:assert/strict';
import { paymentMode, money, PRODUCTS, designKey } from '../functions/_lib/payments.js';
import { processVerifiedEvent } from '../functions/api/webhook/waffo.js';
import { onRequestGet as readOrder } from '../functions/api/order.js';
import { onRequestGet as readFile } from '../functions/api/file.js';
import { sampleOutline, inspectBinarySTL } from '../src/lib/geometry.js';

class MemoryKV {
  constructor() { this.map = new Map(); }
  async get(key) { return this.map.get(key) ?? null; }
  async put(key, value) { this.map.set(key, value); }
  async delete(key) { this.map.delete(key); }
}
const env = {
  WAFFO_ENVIRONMENT: 'test', PAYMENT_MODE: 'test', PAYMENT_COPY_READY: 'false',
  WAFFO_STORE_ID: 'STO_test', WAFFO_MERCHANT_ID: 'MER_test', WAFFO_EXPORT_PRODUCT_ID: 'PROD_export',
  ORDERS: new MemoryKV(),
};
const intent = '11111111-1111-4111-8111-111111111111';
const url = `https://cutterbase.com/api/order?intent=${intent}`;
async function addIntent() {
  await env.ORDERS.put(`intent:${intent}`, JSON.stringify({ status: 'pending', productKey: 'export', productName: PRODUCTS.export.productName, amount: '10.00', currency: 'USD', mode: 'test', designId: intent, createdAt: new Date().toISOString() }));
  await env.ORDERS.put(designKey(intent), JSON.stringify({ outline: sampleOutline('star'), width: 80, thickness: 1.2, height: 12 }));
}
const base = { storeId: env.WAFFO_STORE_ID, mode: 'test', eventType: 'order.completed', eventId: 'evt_1', data: {
  orderMetadata: { intent_id: intent, product: 'export' }, orderId: 'ORD_1', paymentId: 'PAY_1', productName: PRODUCTS.export.productName,
  currency: 'USD', chargedAmount: '10.00', buyerEmail: 'buyer@example.test',
} };

assert.equal(paymentMode(env), 'test');
assert.equal(paymentMode({ ...env, PAYMENT_MODE: 'live', WAFFO_ENVIRONMENT: 'prod' }), 'disabled');
assert.equal(paymentMode({ ...env, PAYMENT_MODE: 'live', WAFFO_ENVIRONMENT: 'prod', PAYMENT_COPY_READY: 'true' }), 'live');
assert.equal(money('10'), '10.00'); assert.equal(money('not money'), null);

await addIntent();
let file = await readFile({ request: new Request(`https://cutterbase.com/api/file?intent=${intent}`), env });
assert.equal(file.status, 402, 'pending intent cannot download');
assert.equal((await processVerifiedEvent(base, env)).status, 200);
let rec = JSON.parse(await env.ORDERS.get(`intent:${intent}`));
assert.equal(rec.status, 'paid'); assert.equal(rec.amount, '10.00'); assert.equal(rec.buyerEmail, 'buyer@example.test');
assert.equal(await env.ORDERS.get('order:ORD_1'), intent);
let apiOrder = await (await readOrder({ request: new Request(url), env })).json();
assert.equal(apiOrder.paid, true); assert.equal(apiOrder.downloadable, true); assert.equal('buyerEmail' in apiOrder, false);
file = await readFile({ request: new Request(`https://cutterbase.com/api/file?intent=${intent}`), env });
assert.equal(file.status, 200); assert.equal(file.headers.get('content-type'), 'model/stl'); assert.match(file.headers.get('content-disposition'), /^attachment; filename="cutterbase-/);
const stl = new Uint8Array(await file.arrayBuffer()); const info = inspectBinarySTL(stl);
assert.ok(info.triangles >= 100); assert.ok(Math.abs(info.max[0] - info.min[0] - 80) < 0.001);

// Replayed event does nothing beyond the first application.
rec.buyerEmail = 'changed-after-processing@example.test'; await env.ORDERS.put(`intent:${intent}`, JSON.stringify(rec));
await processVerifiedEvent(base, env);
assert.equal(JSON.parse(await env.ORDERS.get(`intent:${intent}`)).buyerEmail, 'changed-after-processing@example.test');

// Refund revokes the download; replaying the older paid event cannot resurrect it.
const refund = { storeId: env.WAFFO_STORE_ID, mode: 'test', eventType: 'refund.succeeded', eventId: 'evt_2', data: { orderMetadata: { intent_id: intent }, orderId: 'ORD_1', refundedAmount: '10.00' } };
assert.equal((await processVerifiedEvent(refund, env)).status, 200);
rec = JSON.parse(await env.ORDERS.get(`intent:${intent}`));
assert.equal(rec.status, 'refunded'); assert.notEqual(await env.ORDERS.get(`revoked:${intent}`), null);
await processVerifiedEvent(base, env);
assert.equal(JSON.parse(await env.ORDERS.get(`intent:${intent}`)).status, 'refunded');
file = await readFile({ request: new Request(`https://cutterbase.com/api/file?intent=${intent}`), env });
assert.equal(file.status, 403, 'refunded intent cannot download even if old paid event is replayed');
apiOrder = await (await readOrder({ request: new Request(url), env })).json(); assert.equal(apiOrder.paid, false); assert.equal(apiOrder.status, 'refunded');

// Wrong store/mode/product/amount and absent metadata never unlock a file.
for (const [label, make] of [
  ['store', () => ({ ...structuredClone(base), storeId: 'STO_other', eventId: 'bad_store' })],
  ['mode', () => ({ ...structuredClone(base), mode: 'prod', eventId: 'bad_mode' })],
  ['amount', () => { const e = structuredClone(base); e.eventId = 'bad_amount'; e.data.chargedAmount = '1.00'; return e; }],
  ['product', () => { const e = structuredClone(base); e.eventId = 'bad_product'; e.data.productName = 'Some other product'; return e; }],
  ['intent missing', () => { const e = structuredClone(base); e.eventId = 'bad_intent'; delete e.data.orderMetadata; return e; }],
]) {
  await env.ORDERS.map.clear(); await addIntent();
  await processVerifiedEvent(make(), env);
  assert.equal(JSON.parse(await env.ORDERS.get(`intent:${intent}`)).status, 'pending', `${label} must remain pending`);
  const denied = await readFile({ request: new Request(`https://cutterbase.com/api/file?intent=${intent}`), env }); assert.equal(denied.status, 402);
}
await env.ORDERS.map.clear();
assert.equal((await processVerifiedEvent({ ...base, eventId: 'missing_intent_record' }, env)).status, 503);

// If the 30-day design window expired, a paid order reports it without regenerating anything.
await addIntent(); base.eventId = 'evt_paid_again'; await processVerifiedEvent(base, env); await env.ORDERS.delete(designKey(intent));
file = await readFile({ request: new Request(`https://cutterbase.com/api/file?intent=${intent}`), env }); assert.equal(file.status, 410);
env.PAYMENT_MODE = 'disabled'; file = await readFile({ request: new Request(`https://cutterbase.com/api/file?intent=${intent}`), env }); assert.equal(file.status, 503, 'disabled delivery does not leak files');
console.log('Payment checks passed: $10 export, idempotent paid receipt, watertight STL delivery, refund revocation, wrong event rejection and disabled mode.');
