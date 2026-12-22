export const PRODUCTS = {
  export: {
    key: 'export',
    name: 'Cookie cutter STL file',
    productName: 'Cutterbase Maker - STL Export',
    amount: '10.00',
    productIdVar: 'WAFFO_EXPORT_PRODUCT_ID',
  },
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

export function money(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number.toFixed(2) : null;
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

export function publicOrder(record) {
  const product = PRODUCTS[record.productKey];
  return {
    status: record.status,
    paid: record.status === 'paid',
    product: record.productKey,
    label: product?.name || record.productName || 'Cutterbase order',
    amount: record.amount,
    currency: record.currency || 'USD',
    orderId: record.orderId || null,
    mode: record.mode || null,
    createdAt: record.createdAt || null,
    paidAt: record.paidAt || null,
    downloadable: record.productKey === 'export' && record.status === 'paid' && Boolean(record.designId),
  };
}

export function revokedKey(intent) { return `revoked:${intent}`; }
export function designKey(intent) { return `design:${intent}`; }

// Best-effort KV counter. It never stores the raw IP address.
export async function allowRate(env, request, scope, limit, windowSeconds) {
  try {
    const ip = request.headers.get('cf-connecting-ip') || 'unknown';
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${scope}:${ip}`));
    const id = [...new Uint8Array(digest)].slice(0, 12).map(byte => byte.toString(16).padStart(2, '0')).join('');
    const bucket = Math.floor(Date.now() / (windowSeconds * 1000));
    const key = `rate:${scope}:${bucket}:${id}`;
    const current = Number(await env.ORDERS.get(key) || 0);
    if (current >= limit) return false;
    await env.ORDERS.put(key, String(current + 1), { expirationTtl: Math.max(60, windowSeconds * 2) });
    return true;
  } catch {
    return true;
  }
}
