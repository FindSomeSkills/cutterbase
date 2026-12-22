import { json, validIntent, paymentMode, revokedKey, designKey } from '../_lib/payments.js';
import { buildCutterMesh, meshToBinarySTL } from '../../src/lib/geometry.js';

export async function onRequestGet({ request, env }) {
  const intent = new URL(request.url).searchParams.get('intent');
  if (!validIntent(intent)) return json({ ok: false, error: 'Invalid order reference.' }, 400);
  const mode = paymentMode(env);
  if (mode === 'disabled') return json({ ok: false, error: 'File delivery is not active.' }, 503);
  const raw = await env.ORDERS.get(`intent:${intent}`);
  if (!raw) return json({ ok: false, error: 'Order not found or expired.' }, 404);
  const record = JSON.parse(raw);
  if (await env.ORDERS.get(revokedKey(intent))) record.status = 'refunded';
  if (record.status !== 'paid') {
    return json({ ok: false, error: record.status === 'refunded' ? 'This order was refunded; its download is no longer available.' : 'Payment has not been confirmed for this order.' }, record.status === 'refunded' ? 403 : 402);
  }
  const expected = mode === 'live' ? 'prod' : 'test';
  if (record.mode !== expected || record.webhookEnvironment !== expected || record.productKey !== 'export' || !record.designId) {
    return json({ ok: false, error: 'This order cannot be used for this download.' }, 403);
  }
  const designRaw = await env.ORDERS.get(designKey(intent));
  if (!designRaw) return json({ ok: false, error: 'The 30-day download window has ended. Email hello@cutterbase.com with your reference if you need help.' }, 410);
  try {
    const mesh = buildCutterMesh(JSON.parse(designRaw).outline, JSON.parse(designRaw));
    const stl = meshToBinarySTL(mesh);
    return new Response(stl, {
      status: 200,
      headers: {
        'content-type': 'model/stl',
        'content-disposition': `attachment; filename="cutterbase-${intent.slice(0, 8)}.stl"`,
        'content-length': String(stl.byteLength),
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
      },
    });
  } catch (error) {
    console.error('STL delivery failed', { intent, code: error?.code, message: error?.message });
    return json({ ok: false, error: 'The saved design could not be generated. Email hello@cutterbase.com with your reference.' }, 500);
  }
}

export async function onRequest() { return json({ ok: false, error: 'Method not allowed. Use GET.' }, 405); }
