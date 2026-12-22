export const PRODUCTS = {
  export: {
    key: 'export',
    name: 'Cookie cutter STL file',
    productName: 'Cutterbase Maker - STL Export',
    amount: '10.00',
    productIdVar: 'WAFFO_EXPORT_PRODUCT_ID',
  },
};

// A checkout session lives for one hour. Pending records survive late signed webhooks
// for seven days; a paid design is deliberately renewed to run thirty days from payment.
export const TIMES = {
  sessionSeconds: 60 * 60,
  pendingSeconds: 60 * 60 * 24 * 7,
  designPendingSeconds: 60 * 60 * 24 * 7,
  designPaidSeconds: 60 * 60 * 24 * 30,
};

export function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...extraHeaders },
  });
}

export function validIntent(value) {
  return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

// Signed Waffo amounts are decimal display strings. Do not coerce arrays, booleans,
// hex strings or arbitrary numbers to money.
export function money(value) {
  if (typeof value !== 'string' || !/^(?:0|[1-9]\d{0,9})\.\d{2}$/.test(value)) return null;
  return value;
}

export function toCents(value) {
  if (typeof value !== 'string' || !/^(?:0|[1-9]\d{0,9})(?:\.\d{2})?$/.test(value)) return null;
  const [whole, fraction = ''] = value.split('.');
  const cents = Number(whole) * 100 + Number((fraction + '00').slice(0, 2));
  return Number.isSafeInteger(cents) ? cents : null;
}

// Waffo product prices are tax-exclusive. The signed payment's chargedAmount is the
// actual cash collected, including tax. Verify the product subtotal and the tax line
// separately instead of demanding that a taxed buyer happened to pay exactly $10.00.
export function paymentMatches(data, expectedAmount) {
  const expected = toCents(expectedAmount);
  const charged = toCents(data?.chargedAmount ?? data?.amount);
  if (expected === null || charged === null) return false;
  const tax = toCents(data?.taxAmount ?? '0.00');
  if (tax === null || tax < 0 || charged !== expected + tax) return false;
  const price = data?.listPrice;
  if (price && typeof price === 'object') {
    if (price.subtotal != null && toCents(price.subtotal) !== expected) return false;
    if (price.taxAmount != null && toCents(price.taxAmount) !== tax) return false;
    if (price.total != null && toCents(price.total) !== charged) return false;
    if (price.discountAmount != null && toCents(price.discountAmount) !== 0) return false;
  }
  return true;
}

export function paymentMode(env) {
  if (env.PAYMENT_MODE === 'test' && env.WAFFO_ENVIRONMENT === 'test') return 'test';
  // Changing an environment name alone must never start charging.
  if (env.PAYMENT_MODE === 'live' && env.WAFFO_ENVIRONMENT === 'prod' && env.PAYMENT_COPY_READY === 'true') return 'live';
  return 'disabled';
}

export function expectedEnvironment(env) {
  return paymentMode(env) === 'live' ? 'prod' : 'test';
}

export function productFor(env, key) {
  const product = PRODUCTS[key];
  if (!product) return null;
  const productId = env[product.productIdVar];
  return productId ? { ...product, productId } : null;
}

export function revokedKey(intent) { return `revoked:${intent}`; }
export function refundOrderKey(orderId) { return `refund-order:${orderId}`; }
export function designKey(intent) { return `design:${intent}`; }

// One eligibility function for both the order status page and the actual STL response.
export function deliveryState(record, env, { revoked = false, designExists = true } = {}) {
  if (revoked || record?.status === 'refunded') return 'refunded';
  if (!record || record.status !== 'paid') return record?.status === 'pending' ? 'pending' : 'unpaid';
  const mode = paymentMode(env);
  if (mode === 'disabled') return 'closed';
  const expected = mode === 'live' ? 'prod' : 'test';
  if (record.mode !== expected || record.webhookEnvironment !== expected || record.productKey !== 'export' || !record.designId) return 'unavailable';
  if (!designExists) return 'expired';
  return 'ready';
}

export function deliveryMessage(state) {
  switch (state) {
    case 'refunded': return 'This order was refunded; its download is no longer available.';
    case 'pending': return 'Payment has not been confirmed for this order.';
    case 'closed': return 'File delivery is temporarily closed. Keep this order link and try again once downloads reopen.';
    case 'unavailable': return 'This order cannot be downloaded from this checkout environment.';
    case 'expired': return 'The 30-day download window has ended. Email hello@cutterbase.com with your reference if you need help.';
    case 'unpaid': return 'This order has no paid STL file.';
    default: return null;
  }
}

export function publicOrder(record, env, { revoked = false, designExists = true } = {}) {
  const product = PRODUCTS[record.productKey];
  const state = deliveryState(record, env, { revoked, designExists });
  return {
    status: state === 'refunded' ? 'refunded' : record.status,
    paid: record.status === 'paid' && state !== 'refunded',
    product: record.productKey,
    label: product?.name || record.productName || 'Cutterbase order',
    amount: record.amount,
    currency: record.currency || 'USD',
    orderId: record.orderId || null,
    mode: record.mode || null,
    createdAt: record.createdAt || null,
    paidAt: record.paidAt || null,
    downloadable: state === 'ready',
    deliveryState: state,
    deliveryMessage: deliveryMessage(state),
  };
}

// Read at most maxBytes of the real request stream. Content-Length may be absent or false.
export async function readLimitedText(request, maxBytes) {
  const declared = Number(request.headers.get('content-length') || 0);
  if (declared > maxBytes) return { tooLarge: true, text: '' };
  if (!request.body) return { tooLarge: false, text: '' };
  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        return { tooLarge: true, text: '' };
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return { tooLarge: false, text: new TextDecoder().decode(bytes) };
}

// Best-effort KV counter. It never stores the raw IP address. This is a speed bump,
// not an atomic rate limiter; production should also keep Cloudflare edge protections on.
export async function allowRate(env, request, scope, limit, windowSeconds) {
  try {
    const ip = request.headers.get('cf-connecting-ip') || 'unknown';
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${scope}:${ip}`));
    const id = [...new Uint8Array(digest)].slice(0, 12).map(byte => byte.toString(16).padStart(2, '0')).join('');
    const bucket = Math.floor(Date.now() / (windowSeconds * 1000));
    const key = `rate:${scope}:${bucket}:${id}`;
    const current = Number(await env.RATE_LIMITS.get(key) || 0);
    if (current >= limit) return false;
    await env.RATE_LIMITS.put(key, String(current + 1), { expirationTtl: Math.max(60, windowSeconds * 2) });
    return true;
  } catch (error) {
    console.warn('Rate-limit store unavailable', { scope, message: error?.message });
    return false;
  }
}
