import { json, validIntent, publicOrder, revokedKey, designKey, deliveryState } from '../_lib/payments.js';

export async function onRequestGet({ request, env }) {
  const intent = new URL(request.url).searchParams.get('intent');
  if (!validIntent(intent)) return json({ ok: false, error: 'Invalid order reference.' }, 400);
  const raw = await env.ORDERS.get(`intent:${intent}`);
  if (!raw) return json({ ok: false, error: 'Order not found or expired.' }, 404);
  const record = JSON.parse(raw);
  // A revocation tombstone is terminal and outlives an older paid record.
  const revoked = Boolean(await env.ORDERS.get(revokedKey(intent)));
  if (revoked) record.status = 'refunded';
  let designExists = true;
  if (deliveryState(record, env, { revoked }) === 'ready') designExists = Boolean(await env.ORDERS.get(designKey(intent)));
  return json({ ok: true, ...publicOrder(record, env, { revoked, designExists }) }, 200, { 'cache-control': 'no-store' });
}

export async function onRequest() { return json({ ok: false, error: 'Method not allowed. Use GET.' }, 405); }
