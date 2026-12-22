import { json, validIntent, deliveryState, deliveryMessage } from '../_lib/payments.js';
import { storeFor } from '../_lib/store.js';
import { buildCutterMesh, meshToBinarySTL } from '../../src/lib/geometry.js';

export async function onRequestGet({ request, env }) {
  const intent = new URL(request.url).searchParams.get('intent');
  if (!validIntent(intent)) return json({ ok: false, error: 'Invalid order reference.' }, 400);
  if (env.PAYMENT_MODE !== 'test' && env.PAYMENT_MODE !== 'live') return json({ ok: false, error: 'File delivery is not active.' }, 503);
  const store = storeFor(env);
  const record = await store.getIntent(intent);
  if (!record) return json({ ok: false, error: 'Order not found or expired.' }, 404);
  const state = deliveryState(record, env, { revoked: Boolean(await store.getRevocation(intent)) });
  if (state !== 'ready') return json({ ok: false, error: deliveryMessage(state) }, state === 'pending' ? 402 : state === 'closed' ? 503 : 403);
  const design = await store.getDesign(intent);
  if (!design) return json({ ok: false, error: 'The 30-day download window has ended. Email hello@cutterbase.com with your reference if you need help.' }, 410);
  try {
    const mesh = buildCutterMesh(design.outline, design);
    const stl = meshToBinarySTL(mesh);
    // A refund may have landed while the file was being generated. Recheck the terminal
    // tombstone immediately before releasing bytes.
    const fresh = await store.getIntent(intent);
    const freshState = deliveryState(fresh, env, { revoked: Boolean(await store.getRevocation(intent)) });
    if (freshState !== 'ready') return json({ ok: false, error: deliveryMessage(freshState) }, freshState === 'closed' ? 503 : 403);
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
