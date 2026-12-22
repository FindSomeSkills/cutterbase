import { verifyWebhook } from '@waffo/pancake-ts';
import { validIntent, revokedKey, expectedEnvironment, paymentMode, productFor, money } from '../../_lib/payments.js';

function ok(text = 'OK', status = 200) {
  return new Response(text, { status, headers: { 'cache-control': 'no-store' } });
}

// Exported without the HTTP wrapper so state transitions can be tested in isolation.
export async function processVerifiedEvent(event, env) {
  if (event.storeId !== env.WAFFO_STORE_ID) return ok('Wrong store', 400);
  if (event.mode !== env.WAFFO_ENVIRONMENT || event.mode !== expectedEnvironment(env)) return ok('Wrong environment', 400);
  const eventKey = `event:${event.eventType}:${event.eventId}`;
  if (await env.ORDERS.get(eventKey)) return ok('Already processed');
  try {
    const data = event.data || {};
    const intent = data.orderMetadata?.intent_id;
    if (event.eventType === 'order.completed') {
      if (!validIntent(intent)) {
        await env.ORDERS.put(`anomaly:${event.eventId}:missing-intent`, JSON.stringify({
          eventId: event.eventId,
          orderId: data.orderId || null,
          productName: data.productName || null,
          amount: data.chargedAmount ?? data.amount ?? null,
        }), { expirationTtl: 60 * 60 * 24 * 90 });
        await env.ORDERS.put(eventKey, '1', { expirationTtl: 60 * 60 * 24 * 90 });
        return ok('Recorded exception for manual reconciliation');
      }
      const rawRecord = await env.ORDERS.get(`intent:${intent}`);
      if (!rawRecord) {
        // A non-2xx lets Waffo retry a transient ordering delay.
        await env.ORDERS.put(`anomaly:${event.eventId}:unknown-intent`, JSON.stringify({ intent, orderId: data.orderId || null, at: new Date().toISOString() }), { expirationTtl: 60 * 60 * 24 * 90 });
        return ok('Intent not available yet', 503);
      }
      const record = JSON.parse(rawRecord);
      const product = productFor(env, record.productKey);
      if (!product || record.mode !== event.mode || await env.ORDERS.get(revokedKey(intent)) || record.status === 'refunded') {
        await env.ORDERS.put(eventKey, '1', { expirationTtl: 60 * 60 * 24 * 90 });
        return ok('Already revoked or environment mismatch');
      }
      if (data.productName !== product.productName || String(data.currency || '').toUpperCase() !== 'USD' || money(data.chargedAmount ?? data.amount) !== product.amount) {
        console.warn('Waffo order did not match the product or amount', { eventId: event.eventId, productName: data.productName, amount: data.chargedAmount ?? data.amount });
        await env.ORDERS.put(`anomaly:${event.eventId}:mismatch`, JSON.stringify({
          intent,
          orderId: data.orderId || null,
          productName: data.productName || null,
          currency: data.currency || null,
          amount: data.chargedAmount ?? data.amount ?? null,
          expectedProduct: product.productName,
          expectedAmount: product.amount,
        }), { expirationTtl: 60 * 60 * 24 * 90 });
        return ok('Order needs review', 500);
      }
      record.status = 'paid';
      record.orderId = data.orderId || null;
      record.paymentId = data.paymentId || null;
      record.buyerEmail = data.buyerEmail || null;
      record.paidAmount = money(data.chargedAmount ?? data.amount);
      record.currency = 'USD';
      record.paidAt = new Date().toISOString();
      record.webhookEnvironment = event.mode;
      // Paid records and the alternate order-ID lookup do not expire.
      await env.ORDERS.put(`intent:${intent}`, JSON.stringify(record));
      if (data.orderId) await env.ORDERS.put(`order:${data.orderId}`, intent);
    } else if (event.eventType === 'refund.succeeded') {
      let targetIntent = validIntent(intent) ? intent : null;
      if (!targetIntent && data.orderId) targetIntent = await env.ORDERS.get(`order:${data.orderId}`);
      if (validIntent(targetIntent)) {
        await env.ORDERS.put(revokedKey(targetIntent), JSON.stringify({
          at: new Date().toISOString(),
          refundedAmount: data.refundedAmount || data.amount || null,
          eventId: event.eventId,
        }));
        const rawRecord = await env.ORDERS.get(`intent:${targetIntent}`);
        if (rawRecord) {
          const record = JSON.parse(rawRecord);
          record.status = 'refunded';
          record.refundedAmount = data.refundedAmount || data.amount || null;
          record.refundedAt = new Date().toISOString();
          await env.ORDERS.put(`intent:${targetIntent}`, JSON.stringify(record));
        }
      }
    }
    await env.ORDERS.put(eventKey, '1', { expirationTtl: 60 * 60 * 24 * 90 });
    return ok();
  } catch (error) {
    console.error('Waffo webhook processing failed', { eventType: event.eventType, eventId: event.eventId, message: error?.message });
    return ok('Retry later', 500);
  }
}

export async function onRequestPost({ request, env }) {
  if (paymentMode(env) === 'disabled') return ok('Payments disabled', 503);
  const raw = await request.text();
  const signature = request.headers.get('x-waffo-signature');
  let event;
  try {
    event = verifyWebhook(raw, signature);
  } catch {
    console.warn('Waffo webhook signature rejected');
    return ok('Invalid signature', 401);
  }
  return processVerifiedEvent(event, env);
}

export async function onRequestGet() { return ok('Method not allowed. Use POST.', 405); }
