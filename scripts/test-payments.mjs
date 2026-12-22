// Isolated tests for payment modes, signed-event state transitions and the paid STL download gate.
import assert from 'node:assert/strict';
import { paymentMode, money, PRODUCTS, designKey, revokedKey, refundOrderKey, TIMES } from '../functions/_lib/payments.js';
import { processVerifiedEvent } from '../functions/api/webhook/waffo.js';
import { onRequestGet as readOrder } from '../functions/api/order.js';
import { onRequestGet as readFile } from '../functions/api/file.js';
import { sampleOutline, inspectBinarySTL } from '../src/lib/geometry.js';

class MemoryKV {
  constructor() { this.map = new Map(); this.ttls = new Map(); }
  async get(key) { return this.map.get(key) ?? null; }
  async put(key, value, options = {}) { this.map.set(key, value); if (options.expirationTtl) this.ttls.set(key, options.expirationTtl); else this.ttls.delete(key); }
  async delete(key) { this.map.delete(key); this.ttls.delete(key); }
}
const env = {
  WAFFO_ENVIRONMENT: 'test', PAYMENT_MODE: 'test', PAYMENT_COPY_READY: 'false',
  WAFFO_STORE_ID: 'STO_test', WAFFO_MERCHANT_ID: 'MER_test', WAFFO_EXPORT_PRODUCT_ID: 'PROD_export',
  ORDERS: new MemoryKV(),
};
const intent = '11111111-1111-4111-8111-111111111111';
const fileUrl = `https://cutterbase.com/api/file?intent=${intent}`;
const orderUrl = `https://cutterbase.com/api/order?intent=${intent}`;
async function addIntent() {
  await env.ORDERS.put(`intent:${intent}`, JSON.stringify({ status: 'pending', productKey: 'export', productName: PRODUCTS.export.productName, amount: '10.00', currency: 'USD', mode: 'test', designId: intent, createdAt: new Date().toISOString() }), { expirationTtl: TIMES.pendingSeconds });
  await env.ORDERS.put(designKey(intent), JSON.stringify({ outline: sampleOutline('star'), width: 80, thickness: 1.2, height: 12 }), { expirationTtl: TIMES.designPendingSeconds });
}
const base = { storeId: env.WAFFO_STORE_ID, mode: 'test', eventType: 'order.completed', eventId: 'evt_1', data: {
  orderMetadata: { intent_id: intent, product: 'export' }, orderMerchantExternalId: intent, orderId: 'ORD_1', paymentId: 'PAY_1', productName: PRODUCTS.export.productName,
  currency: 'USD', chargedAmount: '10.00', buyerEmail: 'buyer@example.test',
} };
const refundEvent = (eventId = 'evt_refund', data = {}) => ({ storeId: env.WAFFO_STORE_ID, mode: 'test', eventType: 'refund.succeeded', eventId, data: { orderMetadata: { intent_id: intent }, orderMerchantExternalId: intent, orderId: 'ORD_1', refundedAmount: '10.00', ...data } });

assert.equal(paymentMode(env), 'test');
assert.equal(paymentMode({ ...env, PAYMENT_MODE: 'live', WAFFO_ENVIRONMENT: 'prod' }), 'disabled');
assert.equal(paymentMode({ ...env, PAYMENT_MODE: 'live', WAFFO_ENVIRONMENT: 'prod', PAYMENT_COPY_READY: 'true' }), 'live');
assert.equal(TIMES.sessionSeconds, 3600); assert.equal(TIMES.pendingSeconds, 7 * 24 * 3600); assert.equal(TIMES.designPaidSeconds, 30 * 24 * 3600);
assert.equal(money('10.00'), '10.00'); assert.equal(money('not money'), null);
for (const bad of ['10', '10.004', '0xa', '1e1', '', true, [10], {}, null]) assert.equal(money(bad), null, 'non-decimal money must be rejected');

await addIntent();
let file = await readFile({ request: new Request(fileUrl), env });
assert.equal(file.status, 402, 'pending intent cannot download');
assert.equal((await processVerifiedEvent(base, env)).status, 200);
let rec = JSON.parse(await env.ORDERS.get(`intent:${intent}`));
assert.equal(rec.status, 'paid'); assert.equal(rec.amount, '10.00'); assert.equal(rec.buyerEmail, 'buyer@example.test');
assert.equal(await env.ORDERS.get('order:ORD_1'), intent);
assert.equal(env.ORDERS.ttls.get(designKey(intent)), TIMES.designPaidSeconds, '30-day delivery window starts on paid receipt');
let apiOrder = await (await readOrder({ request: new Request(orderUrl), env })).json();
assert.equal(apiOrder.paid, true); assert.equal(apiOrder.downloadable, true); assert.equal(apiOrder.deliveryState, 'ready'); assert.equal('buyerEmail' in apiOrder, false);
file = await readFile({ request: new Request(fileUrl), env });
assert.equal(file.status, 200); assert.equal(file.headers.get('content-type'), 'model/stl'); assert.match(file.headers.get('content-disposition'), /^attachment; filename="cutterbase-/);
const stl = new Uint8Array(await file.arrayBuffer()); const info = inspectBinarySTL(stl);
assert.ok(info.triangles >= 100); assert.ok(Math.abs(info.max[0] - info.min[0] - 80) < 0.001);

// A second event for the same already-paid order cannot rewrite its receipt or paid time.
const paidAt = rec.paidAt;
const duplicate = structuredClone(base); duplicate.eventId = 'evt_duplicate_same_order'; assert.equal((await processVerifiedEvent(duplicate, env)).status, 200);
assert.equal(JSON.parse(await env.ORDERS.get(`intent:${intent}`)).paidAt, paidAt);
const secondOrder = structuredClone(base); secondOrder.eventId = 'evt_other_order'; secondOrder.data.orderId = 'ORD_other'; assert.equal((await processVerifiedEvent(secondOrder, env)).status, 500);
assert.equal(JSON.parse(await env.ORDERS.get(`intent:${intent}`)).orderId, 'ORD_1');

// A new event for an already paid intent leaves the existing receipt untouched; a real refund is terminal.
rec = JSON.parse(await env.ORDERS.get(`intent:${intent}`)); rec.buyerEmail = 'changed-after-processing@example.test'; await env.ORDERS.put(`intent:${intent}`, JSON.stringify(rec));
assert.equal((await processVerifiedEvent(structuredClone(base), env)).status, 200);
assert.equal(JSON.parse(await env.ORDERS.get(`intent:${intent}`)).buyerEmail, 'changed-after-processing@example.test');
assert.equal((await processVerifiedEvent(refundEvent(), env)).status, 200);
rec = JSON.parse(await env.ORDERS.get(`intent:${intent}`));
assert.equal(rec.status, 'refunded'); assert.notEqual(await env.ORDERS.get(revokedKey(intent)), null);
assert.equal((await processVerifiedEvent(structuredClone(base), env)).status, 200);
assert.equal(JSON.parse(await env.ORDERS.get(`intent:${intent}`)).status, 'refunded');
file = await readFile({ request: new Request(fileUrl), env }); assert.equal(file.status, 403, 'refunded intent cannot download even if an older paid event repeats');
apiOrder = await (await readOrder({ request: new Request(orderUrl), env })).json(); assert.equal(apiOrder.paid, false); assert.equal(apiOrder.status, 'refunded'); assert.equal(apiOrder.deliveryState, 'refunded');

// Out-of-order refund carrying only inherited orderMerchantExternalId must not be acknowledged and lost.
await env.ORDERS.map.clear(); await addIntent();
let early = refundEvent('evt_early_external', { orderId: 'ORD_early', orderMetadata: undefined });
assert.equal((await processVerifiedEvent(early, env)).status, 200);
assert.notEqual(await env.ORDERS.get(revokedKey(intent)), null);
let paid = structuredClone(base); paid.eventId = 'evt_paid_late'; paid.data.orderId = 'ORD_early'; paid.data.orderMetadata = undefined;
assert.equal((await processVerifiedEvent(paid, env)).status, 200);
assert.equal(JSON.parse(await env.ORDERS.get(`intent:${intent}`)).status, 'refunded');
assert.equal((await readFile({ request: new Request(fileUrl), env })).status, 403);

// Refund with neither metadata nor external id arrives before any intent/order mapping exists.
const orphanIntent = '22222222-2222-4222-8222-222222222222';
const orphanRefund = { storeId: env.WAFFO_STORE_ID, mode: 'test', eventType: 'refund.succeeded', eventId: 'evt_orphan_refund', data: { orderId: 'ORD_orphan', refundedAmount: '10.00' } };
assert.equal((await processVerifiedEvent(orphanRefund, env)).status, 200);
assert.ok(await env.ORDERS.get(refundOrderKey('ORD_orphan'))); assert.equal(await env.ORDERS.get(revokedKey(orphanIntent)), null);
await env.ORDERS.put(`intent:${orphanIntent}`, JSON.stringify({ status: 'pending', productKey: 'export', mode: 'test', designId: orphanIntent }));
await env.ORDERS.put(designKey(orphanIntent), JSON.stringify({ outline: sampleOutline('round'), width: 80, thickness: 1.2, height: 12 }));
const orphanPaid = { storeId: env.WAFFO_STORE_ID, mode: 'test', eventType: 'order.completed', eventId: 'evt_orphan_paid', data: { orderMerchantExternalId: orphanIntent, orderId: 'ORD_orphan', paymentId: 'PAY_orphan', productName: PRODUCTS.export.productName, currency: 'USD', chargedAmount: '10.00', buyerEmail: 'buyer2@example.test' } };
assert.equal((await processVerifiedEvent(orphanPaid, env)).status, 200);
let orphan = JSON.parse(await env.ORDERS.get(`intent:${orphanIntent}`)); assert.equal(orphan.status, 'refunded'); assert.ok(await env.ORDERS.get(revokedKey(orphanIntent)));
assert.equal((await readFile({ request: new Request(`https://cutterbase.com/api/file?intent=${orphanIntent}`), env })).status, 403);

// A signed refund is recorded even after checkout is disabled or moved to another environment.
await env.ORDERS.map.clear(); await addIntent(); assert.equal((await processVerifiedEvent(structuredClone(base), env)).status, 200);
const liveEnv = { ...env, PAYMENT_MODE: 'live', WAFFO_ENVIRONMENT: 'prod', PAYMENT_COPY_READY: 'true' };
let mismatchedOrder = await (await readOrder({ request: new Request(orderUrl), env: liveEnv })).json();
assert.equal(mismatchedOrder.paid, true); assert.equal(mismatchedOrder.downloadable, false); assert.equal(mismatchedOrder.deliveryState, 'unavailable');
assert.equal((await readFile({ request: new Request(fileUrl), env: liveEnv })).status, 403);
assert.equal((await processVerifiedEvent(refundEvent('evt_refund_after_live_switch'), liveEnv)).status, 200, 'old-environment signed refund must still be recorded');
assert.equal(JSON.parse(await env.ORDERS.get(`intent:${intent}`)).status, 'refunded');
assert.equal((await readFile({ request: new Request(fileUrl), env: liveEnv })).status, 403);

// Disabled checkout still accounts for a late completed payment but serves no file until its own environment reopens.
await env.ORDERS.map.clear(); await addIntent();
const disabledEnv = { ...env, PAYMENT_MODE: 'disabled' };
assert.equal((await processVerifiedEvent(structuredClone(base), disabledEnv)).status, 200);
let paused = await (await readOrder({ request: new Request(orderUrl), env: disabledEnv })).json();
assert.equal(paused.paid, true); assert.equal(paused.downloadable, false); assert.equal(paused.deliveryState, 'closed'); assert.match(paused.deliveryMessage, /temporarily closed/i);
assert.equal((await readFile({ request: new Request(fileUrl), env: disabledEnv })).status, 503);
assert.equal((await processVerifiedEvent(refundEvent('evt_refund_while_disabled', { orderId: 'ORD_1' }), disabledEnv)).status, 200);
assert.equal((await readFile({ request: new Request(fileUrl), env })).status, 403);

// A chargeback filing revokes the file through the same terminal tombstone.
await env.ORDERS.map.clear(); await addIntent(); const chargebackEnv = { ...env, PAYMENT_MODE: 'test' };
assert.equal((await processVerifiedEvent({ ...structuredClone(base), eventId: 'evt_paid_chargeback' }, chargebackEnv)).status, 200);
assert.equal((await processVerifiedEvent({ storeId: env.WAFFO_STORE_ID, mode: 'test', eventType: 'chargeback.filed', eventId: 'evt_chargeback', data: { orderId: 'ORD_1', orderMerchantExternalId: intent, disputedAmount: '10.00' } }, chargebackEnv)).status, 200);
assert.equal(JSON.parse(await env.ORDERS.get(`intent:${intent}`)).status, 'refunded');
assert.equal((await readFile({ request: new Request(fileUrl), env: chargebackEnv })).status, 403);

// Wrong store/product/amount never unlock a pending file. Boolean and numeric arrays are not money.
for (const [label, make] of [
  ['store', () => ({ ...structuredClone(base), storeId: 'STO_other', eventId: 'bad_store' })],
  ['mode', () => ({ ...structuredClone(base), mode: 'prod', eventId: 'bad_mode' })],
  ['amount', () => { const e = structuredClone(base); e.eventId = 'bad_amount'; e.data.chargedAmount = '1.00'; return e; }],
  ['array amount', () => { const e = structuredClone(base); e.eventId = 'bad_array_amount'; e.data.chargedAmount = [10]; return e; }],
  ['product', () => { const e = structuredClone(base); e.eventId = 'bad_product'; e.data.productName = 'Some other product'; return e; }],
  ['intent missing', () => { const e = structuredClone(base); e.eventId = 'bad_intent'; delete e.data.orderMetadata; delete e.data.orderMerchantExternalId; return e; }],
]) {
  await env.ORDERS.map.clear(); await addIntent();
  await processVerifiedEvent(make(), env);
  assert.equal(JSON.parse(await env.ORDERS.get(`intent:${intent}`)).status, 'pending', `${label} must remain pending`);
  assert.equal((await readFile({ request: new Request(fileUrl), env })).status, 402);
}
await env.ORDERS.map.clear(); assert.equal((await processVerifiedEvent({ ...base, eventId: 'missing_intent_record' }, env)).status, 503);

// An expired design gives an explicit 410 and a paid order page agrees it is expired.
await env.ORDERS.map.clear(); await addIntent(); base.eventId = 'evt_paid_for_expiry'; await processVerifiedEvent(base, env);
let beforeExpiry = await (await readOrder({ request: new Request(orderUrl), env })).json(); assert.equal(beforeExpiry.downloadable, true);
await env.ORDERS.delete(designKey(intent));
file = await readFile({ request: new Request(fileUrl), env }); assert.equal(file.status, 410);
let expired = await (await readOrder({ request: new Request(orderUrl), env })).json(); assert.equal(expired.paid, true); assert.equal(expired.downloadable, false); assert.equal(expired.deliveryState, 'expired');
env.PAYMENT_MODE = 'disabled'; file = await readFile({ request: new Request(fileUrl), env }); assert.equal(file.status, 503, 'disabled delivery leaks no file');
console.log('Payment checks passed: strict money, TTL reset, idempotent receipts, out-of-order refunds, mode-switch refunds, state consistency and watertight STL delivery.');
