import { verifyWebhook } from '@waffo/pancake-ts';
import { validIntent, revokedKey, refundOrderKey, productFor, money, designKey, readLimitedText, TIMES } from '../../_lib/payments.js';

function ok(text = 'OK', status = 200) {
  return new Response(text, { status, headers: { 'cache-control': 'no-store' } });
}

const ANOMALY_TTL = 60 * 60 * 24 * 90;

async function anomaly(env, event, reason, extra = {}) {
  console.error('Waffo webhook needs reconciliation', { reason, eventType: event.eventType, eventId: event.eventId });
  await env.ORDERS.put(`anomaly:${event.eventId}:${reason}`, JSON.stringify({
    eventId: event.eventId, eventType: event.eventType, mode: event.mode || null,
    orderId: event.data?.orderId || null, at: new Date().toISOString(), ...extra,
  }), { expirationTtl: ANOMALY_TTL });
}

// Evidence from either the event metadata or the inherited merchant external id is enough
// to revoke access. Conflicting ids are never silently resolved in favour of granting.
function intentCandidates(data) {
  return [...new Set([data.orderMetadata?.intent_id, data.orderMerchantExternalId].filter(validIntent))];
}

async function markRefunded(env, intent, event) {
  const data = event.data || {};
  const at = new Date().toISOString();
  // Tombstones have no expiry and are written before the paid record is touched.
  await env.ORDERS.put(revokedKey(intent), JSON.stringify({
    at, mode: event.mode || null, refundedAmount: data.refundedAmount || data.amount || null, eventId: event.eventId,
  }));
  if (data.orderId) await env.ORDERS.put(refundOrderKey(data.orderId), JSON.stringify({ intent, at, eventId: event.eventId }));
  const rawRecord = await env.ORDERS.get(`intent:${intent}`);
  if (!rawRecord) return;
  const record = JSON.parse(rawRecord);
  if (record.mode && event.mode && record.mode !== event.mode) await anomaly(env, event, 'refund-environment-differs', { intent, recordMode: record.mode });
  record.status = 'refunded';
  record.refundedAmount = data.refundedAmount || data.amount || null;
  record.refundedAt = at;
  await env.ORDERS.put(`intent:${intent}`, JSON.stringify(record));
}

// Exported without the HTTP wrapper so state transitions can be tested in isolation.
// Signed refunds are always recorded, including while checkout is disabled or after a
// switch between test/prod. Only a completed payment in its own environment can grant a file.
export async function processVerifiedEvent(event, env) {
  if (event.storeId !== env.WAFFO_STORE_ID) return ok('Wrong store', 400);
  if (!['test', 'prod'].includes(event.mode)) return ok('Wrong environment', 400);
  if (!event.eventType || !event.eventId) return ok('Malformed event', 400);
  const eventKey = `event:${event.eventType}:${event.eventId}`;
  if (await env.ORDERS.get(eventKey)) return ok('Already processed');
  try {
    const data = event.data || {};
    if (event.eventType === 'order.completed') {
      const candidates = intentCandidates(data);
      if (candidates.length !== 1) {
        await anomaly(env, event, candidates.length ? 'conflicting-intent' : 'missing-intent', { candidates });
        await env.ORDERS.put(eventKey, '1', { expirationTtl: ANOMALY_TTL });
        return ok('Recorded exception for manual reconciliation');
      }
      const intent = candidates[0];
      const rawRecord = await env.ORDERS.get(`intent:${intent}`);
      if (!rawRecord) {
        // A non-2xx lets Waffo retry a transient ordering delay.
        await anomaly(env, event, 'unknown-intent', { intent });
        return ok('Intent not available yet', 503);
      }
      const record = JSON.parse(rawRecord);
      if (record.mode !== event.mode) {
        await anomaly(env, event, 'payment-environment-differs', { intent, recordMode: record.mode });
        await env.ORDERS.put(eventKey, '1', { expirationTtl: ANOMALY_TTL });
        return ok('Environment mismatch recorded');
      }
      const refundMarker = data.orderId ? await env.ORDERS.get(refundOrderKey(data.orderId)) : null;
      if (await env.ORDERS.get(revokedKey(intent)) || refundMarker || record.status === 'refunded') {
        if (record.status !== 'refunded') {
          record.status = 'refunded';
          await env.ORDERS.put(`intent:${intent}`, JSON.stringify(record));
        }
        if (!(await env.ORDERS.get(revokedKey(intent)))) await env.ORDERS.put(revokedKey(intent), JSON.stringify({ at: new Date().toISOString(), eventId: refundMarker?.eventId || event.eventId, reason: 'refund arrived before payment record' }));
        await env.ORDERS.put(eventKey, '1', { expirationTtl: ANOMALY_TTL });
        return ok('Refund already recorded');
      }
      const product = productFor(env, record.productKey);
      if (!product) {
        await anomaly(env, event, 'unknown-product', { intent, productKey: record.productKey });
        return ok('Order needs review', 500);
      }
      if (data.productName !== product.productName || String(data.currency || '').toUpperCase() !== 'USD' || money(data.chargedAmount ?? data.amount) !== product.amount) {
        await anomaly(env, event, 'order-mismatch', { intent, productName: data.productName || null, currency: data.currency || null, amount: data.chargedAmount ?? data.amount ?? null });
        return ok('Order needs review', 500);
      }
      if (record.status === 'paid') {
        if (data.orderId && record.orderId && data.orderId !== record.orderId) {
          await anomaly(env, event, 'second-order-for-intent', { intent, originalOrderId: record.orderId });
          return ok('Order needs review', 500);
        }
        await env.ORDERS.put(eventKey, '1', { expirationTtl: ANOMALY_TTL });
        return ok('Already paid');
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
      const designRaw = await env.ORDERS.get(designKey(intent));
      if (designRaw) await env.ORDERS.put(designKey(intent), designRaw, { expirationTtl: TIMES.designPaidSeconds });
      else await anomaly(env, event, 'paid-design-missing', { intent });
    } else if (event.eventType === 'refund.succeeded' || event.eventType === 'chargeback.filed') {
      const candidates = intentCandidates(data);
      if (candidates.length > 1) {
        await anomaly(env, event, 'conflicting-refund-intent', { candidates });
        // Revoke both legitimate intent-shaped candidates rather than leave one downloadable.
        for (const intent of candidates) await markRefunded(env, intent, event);
        await env.ORDERS.put(eventKey, '1', { expirationTtl: ANOMALY_TTL });
        return ok();
      }
      let targetIntent = candidates[0] || null;
      if (!targetIntent && data.orderId) targetIntent = await env.ORDERS.get(`order:${data.orderId}`);
      if (validIntent(targetIntent)) {
        await markRefunded(env, targetIntent, event);
      } else if (data.orderId) {
        // The refund arrived before the order mapping existed and without metadata.
        // Keep a permanent order-id marker so the later payment can never unlock it.
        await env.ORDERS.put(refundOrderKey(data.orderId), JSON.stringify({
          at: new Date().toISOString(), mode: event.mode, refundedAmount: data.refundedAmount || data.amount || null, eventId: event.eventId,
        }));
      } else {
        await anomaly(env, event, 'refund-without-reference', {});
        return ok('Recorded exception for manual reconciliation', 500);
      }
    } else {
      return ok('Event type ignored');
    }
    await env.ORDERS.put(eventKey, '1', { expirationTtl: ANOMALY_TTL });
    return ok();
  } catch (error) {
    console.error('Waffo webhook processing failed', { eventType: event.eventType, eventId: event.eventId, message: error?.message });
    return ok('Retry later', 500);
  }
}

export async function onRequestPost({ request, env }) {
  const signature = request.headers.get('x-waffo-signature');
  if (!signature || signature.length > 2048) return ok('Invalid signature', 401);
  const limited = await readLimitedText(request, 32 * 1024);
  if (limited.tooLarge) return ok('Payload too large', 413);
  const raw = limited.text;
  let event;
  try {
    // The SDK checks the signature for both environments. Which payments may be granted
    // is checked separately below; refunds must remain recordable in every mode.
    event = verifyWebhook(raw, signature);
  } catch {
    console.warn('Waffo webhook signature rejected');
    return ok('Invalid signature', 401);
  }
  return processVerifiedEvent(event, env);
}

export async function onRequestGet() { return ok('Method not allowed. Use POST.', 405); }
