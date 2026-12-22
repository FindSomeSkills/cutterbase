import { json, paymentMode, PRODUCTS } from '../_lib/payments.js';

export async function onRequestGet({ env }) {
  const mode = paymentMode(env);
  return json({
    mode,
    currency: 'USD',
    products: Object.values(PRODUCTS).map(product => ({
      key: product.key,
      label: product.name,
      amount: product.amount,
      available: Boolean(env[product.productIdVar]) && mode !== 'disabled',
    })),
    version: 1,
  });
}

export async function onRequest() { return json({ ok: false, error: 'Method not allowed. Use GET.' }, 405); }
