import { json, validIntent, publicOrder, deliveryState } from '../_lib/payments.js';
import { storeFor } from '../_lib/store.js';

export async function onRequestGet({ request, env }) {
  const intent = new URL(request.url).searchParams.get('intent');
  if (!validIntent(intent)) return json({ ok: false, error: 'Invalid order reference.' }, 400);
  const store = storeFor(env);
  const record = await store.getIntent(intent);
  if (!record) return json({ ok: false, error: 'Order not found or expired.' }, 404);
  // A revocation tombstone is terminal and outlives an older paid record.
  const revoked = Boolean(await store.getRevocation(intent));
  let designExists = true;
  if (deliveryState(record, env, { revoked }) === 'ready') designExists = Boolean(await store.getDesign(intent));
  return json({ ok: true, ...publicOrder(record, env, { revoked, designExists }) }, 200, { 'cache-control': 'no-store' });
}

export async function onRequest() { return json({ ok: false, error: 'Method not allowed. Use GET.' }, 405); }
