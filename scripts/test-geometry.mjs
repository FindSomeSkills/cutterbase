// Deterministic geometry checks: closed manifold, exact dimensions, binary STL round-trip and useful errors.
import assert from 'node:assert/strict';
import { buildCutterMesh, meshToBinarySTL, inspectBinarySTL, sampleOutline, GeometryError } from '../src/lib/geometry.js';
import { onRequestGet as downloadSample } from '../functions/api/sample.js';

for (const kind of ['star', 'heart', 'round']) {
  const mesh = buildCutterMesh(sampleOutline(kind), { width: 80, thickness: 1.2, height: 12 });
  assert.equal(mesh.stats.watertight, true, `${kind} must be watertight`);
  assert.equal(mesh.stats.boundaryEdges, 0);
  assert.equal(mesh.stats.nonManifoldEdges, 0);
  assert.ok(mesh.stats.volumeMm3 > 0);
  assert.ok(Math.abs(mesh.stats.width - 80) < 1e-9);
  assert.equal(mesh.stats.depth, 12);
  const stl = meshToBinarySTL(mesh);
  const read = inspectBinarySTL(stl);
  assert.equal(read.triangles, mesh.stats.triangles);
  assert.equal(read.bytes, 84 + read.triangles * 50);
  assert.ok(Math.abs(read.max[0] - read.min[0] - 80) < 1e-4);
  assert.ok(Math.abs(read.max[2] - read.min[2] - 12) < 1e-4);
  console.log(kind, mesh.stats.width.toFixed(2) + '×' + mesh.stats.height.toFixed(2) + '×' + mesh.stats.depth + ' mm', mesh.stats.triangles + ' triangles', read.bytes + ' bytes', 'watertight');
}

const widerWall = buildCutterMesh(sampleOutline('round'), { width: 80, thickness: 1.8, height: 12 });
const thinWall = buildCutterMesh(sampleOutline('round'), { width: 80, thickness: 1.2, height: 12 });
assert.ok(widerWall.stats.volumeMm3 > thinWall.stats.volumeMm3, 'a thicker wall should use more material');
const taller = buildCutterMesh(sampleOutline('round'), { width: 80, thickness: 1.2, height: 18 });
assert.ok(taller.stats.volumeMm3 > thinWall.stats.volumeMm3, 'a taller cutter should use more material');
const scaled = buildCutterMesh(sampleOutline('heart'), { width: 120, thickness: 1.2, height: 12 });
assert.ok(Math.abs(scaled.stats.width - 120) < 1e-9, 'finished width is the outer cutting edge width');

function rejects(outline, options, code) {
  assert.throws(() => buildCutterMesh(outline, options), error => error instanceof GeometryError && error.code === code);
}
rejects([[0,0],[100,0],[100,1],[0,1]], {width:80,thickness:1.2}, 'WALL_TOO_THICK');
rejects([[0,0],[10,10],[10,0],[0,10]], {width:80}, 'SELF_INTERSECTION');
rejects([[-1,8],[0,-10],[-9,4],[-3,8],[-6,-10],[-7,-4]], {width:80}, 'SELF_INTERSECTION');
rejects([[0,0],[1,0],[1,1e7],[0,1e7]], {width:300,thickness:0.8,height:12}, 'OUTLINE_ASPECT');
rejects([[0,0],[1e-300,0],[1e-300,1],[0,1]], {width:80}, 'OUTLINE_ASPECT');
rejects([[0,0],[1e-320,0],[1e-320,1],[0,1]], {width:80}, 'OUTLINE_RANGE');
rejects([[0,0],[100,0],[100,1e-7],[0,1e-7]], {width:80}, 'TOO_SMALL');
rejects(sampleOutline('round'), {width:19}, 'OUT_OF_RANGE');
rejects(sampleOutline('round'), {width:80,thickness:0.2}, 'OUT_OF_RANGE');
rejects(sampleOutline('round'), {width:80,height:4}, 'OUT_OF_RANGE');
rejects([[0,0],[1,0]], {width:80}, 'OUTLINE_SIZE');
rejects([[0,0],[1,0],[1,1]], {width:NaN}, 'BAD_NUMBER');
// Float32 output must not silently contain zero-area triangles even for unusual legal inputs.
for (const kind of ['star','heart','round']) {
  const mesh = buildCutterMesh(sampleOutline(kind), { width: 300, thickness: 3, height: 30 });
  const bytes = meshToBinarySTL(mesh); const view = new DataView(bytes.buffer);
  for (let t = 0; t < mesh.faces.length; t++) {
    const at = 84 + t * 50 + 12;
    const p = Array.from({length:3}, (_,i) => [0,1,2].map(k => view.getFloat32(at + i*12 + k*4, true)));
    const u=p[1].map((v,i)=>v-p[0][i]), v=p[2].map((x,i)=>x-p[0][i]);
    const area2=Math.hypot(u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]);
    assert.ok(area2 > 1e-12, 'quantized STL triangle must have positive area');
  }
}
for (const kind of ['heart','star','round']) {
  const response = await downloadSample({ request: new Request(`https://cutterbase.com/api/sample?kind=${kind}&width=90&thickness=1.4&height=15`) });
  assert.equal(response.status, 200); assert.equal(response.headers.get('content-type'), 'model/stl'); assert.match(response.headers.get('content-disposition'), new RegExp(`cutterbase-sample-${kind}-90mm-1.4wall-15high\\.stl`));
  const info = inspectBinarySTL(new Uint8Array(await response.arrayBuffer())); assert.ok(Math.abs(info.max[0]-info.min[0]-90) < .001); assert.ok(Math.abs(info.max[2]-info.min[2]-15) < .001);
}
assert.equal((await downloadSample({ request: new Request('https://cutterbase.com/api/sample?kind=my-upload') })).status, 400);
assert.equal((await downloadSample({ request: new Request('https://cutterbase.com/api/sample?kind=heart&width=10') })).status, 422);

// Multiple closed shapes become multiple cutter rings in one plate. Overall width covers the whole artwork.
const twoSquares = [
  [[0, 0], [20, 0], [20, 20], [0, 20]],
  [[40, 0], [60, 0], [60, 20], [40, 20]],
];
const twoParts = buildCutterMesh(twoSquares, { width: 80, thickness: 1.2, height: 12 });
assert.equal(twoParts.stats.parts, 2);
assert.equal(twoParts.stats.watertight, true);
assert.equal(twoParts.stats.boundaryEdges, 0);
assert.equal(twoParts.stats.nonManifoldEdges, 0);
assert.ok(Math.abs(twoParts.stats.width - 80) < 1e-9);
assert.ok(Math.abs(twoParts.stats.height - (80 * 20 / 60)) < 1e-9);
const twoPartsRead = inspectBinarySTL(meshToBinarySTL(twoParts));
assert.equal(twoPartsRead.triangles, twoParts.stats.triangles);
assert.ok(Math.abs(twoPartsRead.max[0] - twoPartsRead.min[0] - 80) < 1e-4);

// Overlapping closed shapes are unioned before the wall offset, avoiding intersecting shells.
const overlapping = [
  [[0, 0], [60, 0], [60, 40], [0, 40]],
  [[30, 10], [90, 10], [90, 50], [30, 50]],
];
const merged = buildCutterMesh(overlapping, { width: 80, thickness: 1.4, height: 12 });
assert.equal(merged.stats.parts, 1);
assert.equal(merged.stats.watertight, true);
assert.ok(Math.abs(merged.stats.height - (80 * 50 / 90)) < 1e-9);

// Nested contours are treated as a solid silhouette, so ordinary SVG counters do not become tiny extra rings.
const outerSquare = [[0, 0], [100, 0], [100, 100], [0, 100]];
const innerSquare = [[30, 30], [70, 30], [70, 70], [30, 70]];
const filledSilhouette = buildCutterMesh([outerSquare, innerSquare], { width: 80, thickness: 1.2, height: 12 });
const plainOuter = buildCutterMesh(outerSquare, { width: 80, thickness: 1.2, height: 12 });
assert.equal(filledSilhouette.stats.parts, 1);
assert.ok(Math.abs(filledSilhouette.stats.volumeMm3 - plainOuter.stats.volumeMm3) < 1e-6);
console.log('Multi-contour checks passed: separate shapes -> separate rings in one STL, overlapping shapes union, nested counters fill for the solid silhouette.');
console.log('Geometry checks passed: strict self-intersection, aspect/extreme-number rejection, quantized STL area, free sample STL downloads, range checks and monotonic material use.');
