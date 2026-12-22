import { json } from '../_lib/payments.js';
import { buildCutterMesh, meshToBinarySTL, sampleOutline, GeometryError } from '../../src/lib/geometry.js';

const SAMPLES = new Set(['heart', 'star', 'round']);

// Free trial files exist only for Cutterbase's three original shapes. User uploads never
// reach this endpoint and never receive a free custom file.
export async function onRequestGet({ request }) {
  const query = new URL(request.url).searchParams;
  const kind = query.get('kind') || 'heart';
  if (!SAMPLES.has(kind)) return json({ ok: false, error: 'Choose heart, star or round.' }, 400);
  const options = {
    width: Number(query.get('width') ?? 80),
    thickness: Number(query.get('thickness') ?? 1.2),
    height: Number(query.get('height') ?? 12),
  };
  try {
    const mesh = buildCutterMesh(sampleOutline(kind), options);
    const stl = meshToBinarySTL(mesh);
    const name = `cutterbase-sample-${kind}-${mesh.stats.width.toFixed(0)}mm-${mesh.stats.thickness.toFixed(1)}wall-${mesh.stats.depth.toFixed(0)}high.stl`;
    return new Response(stl, {
      status: 200,
      headers: {
        'content-type': 'model/stl',
        'content-disposition': `attachment; filename="${name}"`,
        'content-length': String(stl.byteLength),
        'cache-control': 'public, max-age=300',
        'x-content-type-options': 'nosniff',
      },
    });
  } catch (error) {
    if (error instanceof GeometryError) return json({ ok: false, error: error.message, code: error.code }, 422);
    console.error('Sample STL generation failed', { kind, message: error?.message });
    return json({ ok: false, error: 'That sample could not be generated with those settings.' }, 500);
  }
}

export async function onRequest() { return json({ ok: false, error: 'Method not allowed. Use GET.' }, 405); }
