// Deterministic geometry checks: closed manifold, exact dimensions, binary STL round-trip and useful errors.
import assert from 'node:assert/strict';
import { buildCutterMesh, meshToBinarySTL, inspectBinarySTL, sampleOutline, GeometryError } from '../src/lib/geometry.js';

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
rejects(sampleOutline('round'), {width:19}, 'OUT_OF_RANGE');
rejects(sampleOutline('round'), {width:80,thickness:0.2}, 'OUT_OF_RANGE');
rejects(sampleOutline('round'), {width:80,height:4}, 'OUT_OF_RANGE');
rejects([[0,0],[1,0]], {width:80}, 'OUTLINE_SIZE');
rejects([[0,0],[1,0],[1,1]], {width:NaN}, 'BAD_NUMBER');
console.log('Geometry checks passed: thin-wall/self-crossing rejection, range checks and monotonic material use.');
