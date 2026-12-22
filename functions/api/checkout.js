import { WaffoPancake } from '@waffo/pancake-ts';
import { json, validIntent, allowRate, paymentMode, productFor, readLimitedText, TIMES } from '../_lib/payments.js';
import { storeFor } from '../_lib/store.js';
import { buildCutterMesh, GeometryError, LIMITS } from '../../src/lib/geometry.js';

export async function onRequestPost({ request, env }) {
  const mode = paymentMode(env);
  if (mode === 'disabled') return json({ ok: false, error: 'Checkout is not active.' }, 503);
  if (!(await allowRate(env, request, 'checkout', 10, 60))) return json({ ok: false, error: 'Too many checkout attempts. Wait a minute and try again.' }, 429);
  const limited = await readLimitedText(request, 200000);
  if (limited.tooLarge) return json({ ok: false, error: 'The outline is too large to submit.' }, 413);

  let body;
  try { body = JSON.parse(limited.text); } catch { return json({ ok: false, error: 'Invalid request body.' }, 400); }
  const product = productFor(env, body?.product);
  if (!product) return json({ ok: false, error: 'Unknown product.' }, 400);
  const source = body?.design;
  if (!source || !Array.isArray(source.outline) || !source.outline.length) return json({ ok: false, error: 'Generate a valid preview before checkout.' }, 400);
  const options = { width: Number(source.width), thickness: Number(source.thickness), height: Number(source.height) };
  const nested = Array.isArray(source.outline[0]) && Array.isArray(source.outline[0][0]);
  const contours = nested ? source.outline : [source.outline];
  const pointCount = contours.reduce((sum, contour) => sum + (Array.isArray(contour) ? contour.length : 1), 0);
  if (!contours.length || contours.length > LIMITS.contours || pointCount > LIMITS.totalPoints) return json({ ok: false, error: 'The outline design is too large. Simplify it or use fewer shapes.' }, 413);
  const points = contours.flat(1);
  if (points.some(p => !Array.isArray(p) || p.length !== 2 || !Number.isFinite(p[0]) || !Number.isFinite(p[1]) || Math.abs(p[0]) > 1e7 || Math.abs(p[1]) > 1e7)) return json({ ok: false, error: 'The outline contains invalid coordinates.' }, 400);
  try { buildCutterMesh(source.outline, options); } catch (error) {
    if (error instanceof GeometryError) return json({ ok: false, error: error.message, code: error.code }, 422);
    console.error('Unexpected geometry failure during checkout validation', { message: error?.message });
    return json({ ok: false, error: 'That outline could not be turned into a reliable cutter. Try a simpler shape or different dimensions.' }, 422);
  }

  const intent = crypto.randomUUID();
  if (!validIntent(intent)) return json({ ok: false, error: 'Could not create an order reference.' }, 500);
  const cleanContours = contours.map(contour => contour.map(p => [Number(p[0]), Number(p[1])]));
  const design = { outline: nested ? cleanContours : cleanContours[0], ...options };
  const store = storeFor(env);
  const record = {
    intentId: intent, status: 'pending', productKey: product.key, productName: product.productName,
    amount: product.amount, currency: 'USD', mode: mode === 'live' ? 'prod' : 'test',
    createdAt: new Date().toISOString(), designId: intent,
  };
  try {
    // Pending records cover late webhooks. The design gets its real 30-day window
    // when the signed payment arrives; an abandoned design never lives that long.
    await store.putPending(intent, record, design);
    const client = new WaffoPancake({ merchantId: env.WAFFO_MERCHANT_ID, privateKey: env.WAFFO_PRIVATE_KEY, environment: mode === 'live' ? 'prod' : 'test' });
    const origin = new URL(request.url).origin;
    const session = await client.checkout.createSession({
      productId: product.productId, currency: 'USD', successUrl: `${origin}/success/?intent=${intent}`, expiresInSeconds: TIMES.sessionSeconds,
      metadata: { intent_id: intent, product: product.key }, orderMerchantExternalId: intent,
    });
    if (!session.checkoutUrl || !/^https:\/\//.test(session.checkoutUrl)) throw new Error('Checkout URL missing');
    record.sessionId = session.sessionId || null;
    record.expiresAt = session.expiresAt || null;
    await store.updatePending(intent, record);
    return json({ ok: true, intent, checkoutUrl: session.checkoutUrl, expiresAt: session.expiresAt || null });
  } catch (error) {
    console.error('Waffo checkout creation failed', { status: error?.status, code: error?.code, message: error?.message });
    await store.deletePendingAbandoned(intent).catch(() => {});
    return json({ ok: false, error: 'Secure checkout could not be opened. Please try again.' }, 502);
  }
}

export async function onRequestGet() { return json({ ok: false, error: 'Method not allowed. Use POST with a generated design.' }, 405); }
export async function onRequest() { return json({ ok: false, error: 'Method not allowed.' }, 405); }
