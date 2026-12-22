import { verifyWebhook } from '@waffo/pancake-ts';
import { validIntent, productFor, money, paymentMatches, readLimitedText } from '../../_lib/payments.js';
import { storeFor } from '../../_lib/store.js';

function ok(text = 'OK', status = 200) {
  return new Response(text, { status, headers: { 'cache-control': 'no-store' } });
}

async function anomaly(store, event, reason, extra = {}) {
  console.error('Waffo webhook needs reconciliation', { reason, eventType: event.eventType, eventId: event.eventId });
  await store.recordAnomaly(event.eventId, reason, {
    eventId: event.eventId, eventType: event.eventType, mode: event.mode || null,
    orderId: event.data?.orderId || null, at: new Date().toISOString(), ...extra,
  });
}

function intentCandidates(data) {
  return [...new Set([data.orderMetadata?.intent_id, data.orderMerchantExternalId].filter(validIntent))];
}

async function markRefunded(store, intent, event) {
  const data = event.data || {};
  await store.applyRefund({ intent, data, orderId: data.orderId || null, eventId: event.eventId, mode: event.mode });
}

// State transitions are committed by the D1 store. Refunds are accepted regardless of
// current sales mode; only a completed payment in its own environment can release a file.
export async function processVerifiedEvent(event, env) {
  if (event.storeId !== env.WAFFO_STORE_ID) return ok('Wrong store', 400);
  if (!['test', 'prod'].includes(event.mode)) return ok('Wrong environment', 400);
  if (!event.eventType || !event.eventId) return ok('Malformed event', 400);
  const store = storeFor(env);
  const eventKey = `event:${event.eventType}:${event.eventId}`;
  try {
    const data = event.data || {};
    if (event.eventType === 'order.completed') {
      const candidates = intentCandidates(data);
      if (candidates.length !== 1) {
        await anomaly(store, event, candidates.length ? 'conflicting-intent' : 'missing-intent', { candidates });
        await store.recordEvent(eventKey, event);
        return ok('Recorded exception for manual reconciliation');
      }
      const intent = candidates[0];
      const record = await store.getIntent(intent);
      if (!record) {
        await anomaly(store, event, 'unknown-intent', { intent });
        return ok('Intent not available yet', 503);
      }
      if (record.mode !== event.mode) {
        await anomaly(store, event, 'payment-environment-differs', { intent, recordMode: record.mode });
        await store.recordEvent(eventKey, event);
        return ok('Environment mismatch recorded');
      }
      const orderId = data.orderId || null;
      const refundMarker = await store.getRefundForOrder(orderId);
      if (await store.getRevocation(intent) || refundMarker || record.status === 'refunded') {
        await store.applyRefund({ intent, data, orderId, eventId: refundMarker?.eventId || event.eventId, mode: event.mode });
        await store.recordEvent(eventKey, event);
        return ok('Refund already recorded');
      }
      const product = productFor(env, record.productKey);
      if (!product) {
        await anomaly(store, event, 'unknown-product', { intent, productKey: record.productKey });
        return ok('Order needs review', 500);
      }
      const paidAmount = money(data.chargedAmount ?? data.amount);
      if (data.productName !== product.productName || String(data.currency || '').toUpperCase() !== 'USD' || !paymentMatches(data, product.amount)) {
        await anomaly(store, event, 'order-mismatch', { intent, productName: data.productName || null, currency: data.currency || null, amount: data.chargedAmount ?? data.amount ?? null });
        return ok('Order needs review', 500);
      }
      if (record.status === 'paid') {
        if (orderId && record.orderId && orderId !== record.orderId) {
          await anomaly(store, event, 'second-order-for-intent', { intent, originalOrderId: record.orderId });
          return ok('Order needs review', 500);
        }
        await store.recordEvent(eventKey, event);
        return ok('Already paid');
      }
      record.paidAmount = paidAmount;
      const updated = await store.applyPaid({ intent, eventKey, event, record });
      if (updated?.status === 'paid' && (!orderId || updated.orderId === orderId)) {
        await store.recordEvent(eventKey, event);
        if (updated.orderId && orderId && updated.orderId !== orderId) {
          await anomaly(store, event, 'order-map-conflict', { intent, winner: updated.orderId });
          return ok('Order needs review', 500);
        }
        return ok();
      }
      if (updated?.status === 'refunded' || await store.getRevocation(intent) || await store.getRefundForOrder(orderId)) {
        await store.applyRefund({ intent, data, orderId, eventId: event.eventId, mode: event.mode });
        await store.recordEvent(eventKey, event);
        return ok('Refund won the race');
      }
      if (updated?.status === 'paid') {
        await anomaly(store, event, 'second-order-for-intent', { intent, originalOrderId: updated.orderId });
        return ok('Order needs review', 500);
      }
      if (orderId && await store.getOrderIntent(orderId) && await store.getOrderIntent(orderId) !== intent) {
        await anomaly(store, event, 'order-map-conflict', { intent, orderId, originalIntent: await store.getOrderIntent(orderId) });
        return ok('Order needs review', 500);
      }
      return ok('Retry later', 500);
    } else if (event.eventType === 'refund.succeeded' || event.eventType === 'chargeback.filed') {
      const candidates = intentCandidates(data);
      if (candidates.length > 1) {
        await anomaly(store, event, 'conflicting-refund-intent', { candidates });
        for (const intent of candidates) await markRefunded(store, intent, event);
        await store.recordEvent(eventKey, event);
        return ok();
      }
      let targetIntent = candidates[0] || null;
      if (!targetIntent && data.orderId) targetIntent = await store.getOrderIntent(data.orderId);
      if (validIntent(targetIntent)) {
        await markRefunded(store, targetIntent, event);
      } else if (data.orderId) {
        await store.recordOrphanRefund(data.orderId, {
          at: new Date().toISOString(), mode: event.mode, eventId: event.eventId,
          refundedAmount: data.refundedAmount || data.amount || null,
        });
      } else {
        await anomaly(store, event, 'refund-without-reference', {});
        return ok('Recorded exception for manual reconciliation', 500);
      }
      await store.recordEvent(eventKey, event);
      return ok();
    } else {
      return ok('Event type ignored');
    }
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
    // Pin the verification key to the event's declared environment. Without this, the SDK
    // tries prod then test keys, so a leaked test key could sign a payload claiming prod.
    const claimedMode = JSON.parse(raw)?.mode;
    if (!['test', 'prod'].includes(claimedMode)) return ok('Invalid event environment', 400);
    event = verifyWebhook(raw, signature, { environment: claimedMode });
  } catch {
    console.warn('Waffo webhook signature rejected');
    return ok('Invalid signature', 401);
  }
  return processVerifiedEvent(event, env);
}

export async function onRequestGet() { return ok('Method not allowed. Use POST.', 405); }
