import { WaffoPancake } from '@waffo/pancake-ts';
import { json, validIntent, allowRate, paymentMode, productFor, designKey } from '../_lib/payments.js';
import { buildCutterMesh, GeometryError } from '../../src/lib/geometry.js';

export async function onRequestPost({ request, env }) {
  const mode = paymentMode(env);
  if (mode === 'disabled') return json({ ok: false, error: 'Checkout is not active.' }, 503);
  if (!(await allowRate(env, request, 'checkout', 10, 60))) return json({ ok: false, error: 'Too many checkout attempts. Wait a minute and try again.' }, 429);
  const declaredLength = Number(request.headers.get('content-length') || 0);
  if (declaredLength > 200000) return json({ ok: false, error: 'The outline is too large to submit.' }, 413);

  let body;
  try { body = await request.json(); } catch { return json({ ok: false, error: 'Invalid request body.' }, 400); }
  const product = productFor(env, body?.product);
  if (!product) return json({ ok: false, error: 'Unknown product.' }, 400);
  const source = body?.design;
  if (!source || !Array.isArray(source.outline) || source.outline.length > 1600) return json({ ok: false, error: 'Generate a valid preview before checkout.' }, 400);
  const options = { width: Number(source.width), thickness: Number(source.thickness), height: Number(source.height) };
  if (source.outline.some(p => !Array.isArray(p) || p.length !== 2 || !Number.isFinite(p[0]) || !Number.isFinite(p[1]) || Math.abs(p[0]) > 1e7 || Math.abs(p[1]) > 1e7)) return json({ ok: false, error: 'The outline contains invalid coordinates.' }, 400);
  try { buildCutterMesh(source.outline, options); } catch (error) {
    if (error instanceof GeometryError) return json({ ok: false, error: error.message, code: error.code }, 422);
    throw error;
  }

  const intent = crypto.randomUUID();
  if (!validIntent(intent)) return json({ ok: false, error: 'Could not create an order reference.' }, 500);
  const design = { outline: source.outline.map(p => [Number(p[0]), Number(p[1])]), ...options };
  const record = {
    intentId: intent, status: 'pending', productKey: product.key, productName: product.productName,
    amount: product.amount, currency: 'USD', mode: mode === 'live' ? 'prod' : 'test',
    createdAt: new Date().toISOString(), designId: intent,
  };
  try {
    // Pending orders expire after 24h. The design stays available for 30 days for a paid download.
    await env.ORDERS.put(`intent:${intent}`, JSON.stringify(record), { expirationTtl: 60 * 60 * 24 });
    await env.ORDERS.put(designKey(intent), JSON.stringify(design), { expirationTtl: 60 * 60 * 24 * 30 });
    const client = new WaffoPancake({ merchantId: env.WAFFO_MERCHANT_ID, privateKey: env.WAFFO_PRIVATE_KEY, environment: mode === 'live' ? 'prod' : 'test' });
    const origin = new URL(request.url).origin;
    const session = await client.checkout.createSession({
      productId: product.productId, currency: 'USD', successUrl: `${origin}/success/?intent=${intent}`,
      metadata: { intent_id: intent, product: product.key }, orderMerchantExternalId: intent,
    });
    if (!session.checkoutUrl || !/^https:\/\//.test(session.checkoutUrl)) throw new Error('Checkout URL missing');
    record.sessionId = session.sessionId || null;
    record.expiresAt = session.expiresAt || null;
    await env.ORDERS.put(`intent:${intent}`, JSON.stringify(record), { expirationTtl: 60 * 60 * 24 });
    return json({ ok: true, intent, checkoutUrl: session.checkoutUrl, expiresAt: session.expiresAt || null });
  } catch (error) {
    console.error('Waffo checkout creation failed', { status: error?.status, code: error?.code, message: error?.message });
    await env.ORDERS.delete(`intent:${intent}`).catch(() => {});
    await env.ORDERS.delete(designKey(intent)).catch(() => {});
    return json({ ok: false, error: 'Secure checkout could not be opened. Please try again.' }, 502);
  }
}

export async function onRequestGet() { return json({ ok: false, error: 'Method not allowed. Use POST with a generated design.' }, 405); }
export async function onRequest() { return json({ ok: false, error: 'Method not allowed.' }, 405); }
