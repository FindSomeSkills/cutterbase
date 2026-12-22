import { WaffoPancake } from '@waffo/pancake-ts';
import { json, validIntent, allowRate, paymentMode, productFor } from '../_lib/payments.js';

async function createCheckout({ request, env }) {
  const mode = paymentMode(env);
  if (mode === 'disabled') return json({ ok: false, error: 'Checkout is not active.' }, 503);
  if (!(await allowRate(env, request, 'checkout', 10, 60))) return json({ ok: false, error: 'Too many checkout attempts. Wait a minute and try again.' }, 429);

  let key = 'pilot';
  if (request.method === 'POST') {
    try {
      const body = await request.json();
      if (body?.product) key = body.product;
    } catch {
      return json({ ok: false, error: 'Invalid request body.' }, 400);
    }
  } else {
    key = new URL(request.url).searchParams.get('product') || 'pilot';
  }
  const product = productFor(env, key);
  if (!product) return json({ ok: false, error: 'Unknown product.' }, 400);

  const intent = crypto.randomUUID();
  if (!validIntent(intent)) return json({ ok: false, error: 'Could not create an order reference.' }, 500);
  const record = {
    intentId: intent,
    status: 'pending',
    productKey: product.key,
    productName: product.productName,
    amount: product.amount,
    currency: 'USD',
    mode: mode === 'live' ? 'prod' : 'test',
    createdAt: new Date().toISOString(),
  };
  await env.ORDERS.put(`intent:${intent}`, JSON.stringify(record), { expirationTtl: 60 * 60 * 24 });

  try {
    const client = new WaffoPancake({
      merchantId: env.WAFFO_MERCHANT_ID,
      privateKey: env.WAFFO_PRIVATE_KEY,
      environment: mode === 'live' ? 'prod' : 'test',
    });
    const origin = new URL(request.url).origin;
    const session = await client.checkout.createSession({
      productId: product.productId,
      currency: 'USD',
      successUrl: `${origin}/success/?intent=${intent}`,
      metadata: { intent_id: intent, product: product.key },
      orderMerchantExternalId: intent,
    });
    if (!session.checkoutUrl || !/^https:\/\//.test(session.checkoutUrl)) throw new Error('Checkout URL missing');
    record.sessionId = session.sessionId || null;
    record.expiresAt = session.expiresAt || null;
    await env.ORDERS.put(`intent:${intent}`, JSON.stringify(record), { expirationTtl: 60 * 60 * 24 });
    if (request.method === 'GET') {
      return new Response(null, { status: 302, headers: { location: session.checkoutUrl, 'cache-control': 'no-store' } });
    }
    return json({ ok: true, intent, checkoutUrl: session.checkoutUrl, expiresAt: session.expiresAt || null });
  } catch (error) {
    console.error('Waffo checkout creation failed', { status: error?.status, code: error?.code, message: error?.message });
    await env.ORDERS.delete(`intent:${intent}`);
    return json({ ok: false, error: 'Secure checkout could not be opened. Please try again.' }, 502);
  }
}

export async function onRequestGet(context) { return createCheckout(context); }
export async function onRequestPost(context) { return createCheckout(context); }
export async function onRequest() { return json({ ok: false, error: 'Method not allowed.' }, 405); }
