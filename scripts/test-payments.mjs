// Unit checks for the payment state machine. No network or real money here.
import assert from 'node:assert/strict';
import { paymentMode, money, PRODUCTS } from '../functions/_lib/payments.js';
import { processVerifiedEvent } from '../functions/api/webhook/waffo.js';

class MemoryKV {
  constructor() { this.map = new Map(); }
  async get(key) { return this.map.get(key) ?? null; }
  async put(key, value) { this.map.set(key, value); }
  async delete(key) { this.map.delete(key); }
}

const env = {
  WAFFO_ENVIRONMENT: 'test', PAYMENT_MODE: 'test', PAYMENT_COPY_READY: 'false',
  WAFFO_STORE_ID: 'STO_test', WAFFO_MERCHANT_ID: 'MER_test',
  WAFFO_PILOT_PRODUCT_ID: 'PROD_pilot', WAFFO_CREDIT_PRODUCT_ID: 'PROD_credit',
  ORDERS: new MemoryKV(),
};
const intent = '11111111-1111-4111-8111-111111111111';
const base = { storeId: env.WAFFO_STORE_ID, mode: 'test', eventType: 'order.completed', eventId: 'evt_1', data: {
  orderMetadata: { intent_id: intent, product: 'pilot' }, orderId: 'ORD_1', paymentId: 'PAY_1', productName: PRODUCTS.pilot.productName,
  currency: 'USD', chargedAmount: '10.00', buyerEmail: 'buyer@example.test',
} };
async function addIntent(key = 'pilot') {
  const p = PRODUCTS[key];
  await env.ORDERS.put(`intent:${intent}`, JSON.stringify({ status: 'pending', productKey: key, amount: p.amount, currency: 'USD', mode: 'test', createdAt: new Date().toISOString() }));
}

assert.equal(paymentMode(env), 'test');
assert.equal(paymentMode({ ...env, PAYMENT_MODE: 'live', WAFFO_ENVIRONMENT: 'prod' }), 'disabled');
assert.equal(paymentMode({ ...env, PAYMENT_MODE: 'live', WAFFO_ENVIRONMENT: 'prod', PAYMENT_COPY_READY: 'true' }), 'live');
assert.equal(money('10'), '10.00');
assert.equal(money('not money'), null);

// A valid signed-event shape marks only its intended product paid.
await addIntent();
assert.equal((await processVerifiedEvent(base, env)).status, 200);
let rec = JSON.parse(await env.ORDERS.get(`intent:${intent}`));
assert.equal(rec.status, 'paid'); assert.equal(rec.amount, '10.00'); assert.equal(rec.buyerEmail, 'buyer@example.test');
assert.equal(await env.ORDERS.get('order:ORD_1'), intent);
// Replayed event does nothing beyond the first application.
rec.buyerEmail = 'changed-after-processing@example.test'; await env.ORDERS.put(`intent:${intent}`, JSON.stringify(rec));
await processVerifiedEvent(base, env);
assert.equal(JSON.parse(await env.ORDERS.get(`intent:${intent}`)).buyerEmail, 'changed-after-processing@example.test');

// Refund revokes; replaying the older paid event cannot resurrect it.
const refund = { storeId: env.WAFFO_STORE_ID, mode: 'test', eventType: 'refund.succeeded', eventId: 'evt_2', data: { orderMetadata: { intent_id: intent }, orderId: 'ORD_1', refundedAmount: '10.00' } };
assert.equal((await processVerifiedEvent(refund, env)).status, 200);
rec = JSON.parse(await env.ORDERS.get(`intent:${intent}`));
assert.equal(rec.status, 'refunded');
assert.equal(await env.ORDERS.get(`revoked:${intent}`) !== null, true);
await processVerifiedEvent(base, env);
assert.equal(JSON.parse(await env.ORDERS.get(`intent:${intent}`)).status, 'refunded');

// Credit uses its own $12 product and is stored as its own type.
await env.ORDERS.map.clear(); await addIntent('credit');
const credit = structuredClone(base); credit.eventId = 'evt_3'; credit.data.productName = PRODUCTS.credit.productName; credit.data.chargedAmount = '12.00'; credit.data.orderMetadata.product = 'credit';
assert.equal((await processVerifiedEvent(credit, env)).status, 200);
assert.equal(JSON.parse(await env.ORDERS.get(`intent:${intent}`)).productKey, 'credit');

// Wrong store, wrong live/test environment, wrong amount and absent metadata never unlock.
for (const [label, make] of [
  ['store', () => ({ ...structuredClone(base), storeId: 'STO_other', eventId: 'bad_store' })],
  ['mode', () => ({ ...structuredClone(base), mode: 'prod', eventId: 'bad_mode' })],
  ['amount', () => { const e = structuredClone(base); e.eventId = 'bad_amount'; e.data.chargedAmount = '1.00'; return e; }],
  ['product', () => { const e = structuredClone(base); e.eventId = 'bad_product'; e.data.productName = PRODUCTS.credit.productName; return e; }],
  ['intent missing', () => { const e = structuredClone(base); e.eventId = 'bad_intent'; delete e.data.orderMetadata; return e; }],
]) {
  await env.ORDERS.map.clear(); await addIntent();
  const status = (await processVerifiedEvent(make(), env)).status;
  const state = JSON.parse(await env.ORDERS.get(`intent:${intent}`)).status;
  assert.equal(state, 'pending', `${label} must remain pending`);
  assert.ok(status >= 200, label);
}
await env.ORDERS.map.clear();
assert.equal((await processVerifiedEvent({ ...base, eventId: 'missing_intent_record' }, env)).status, 503);

console.log('Payment state checks passed: modes, $10/$12, idempotent paid receipt, refund revocation, wrong-store/mode/product/amount rejection.');
