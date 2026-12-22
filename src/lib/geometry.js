// Closed-outline cookie cutter mesh. All public dimensions are millimetres.
import ClipperLib from 'clipper-lib';
import earcut from 'earcut';

export const SCALE = 1000;
export const LIMITS = {
  width: [20, 300], thickness: [0.8, 3], height: [5, 30], points: [3, 1600],
  maxAspect: 12, totalPoints: 4000, contours: 48,
};

export class GeometryError extends Error {
  constructor(code, message) { super(message); this.name = 'GeometryError'; this.code = code; }
}

export function signedArea(points) {
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length];
    sum += a[0] * b[1] - b[0] * a[1];
  }
  return sum / 2;
}

function bounds(points) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [x, y] of points) { minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y); }
  return { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY };
}

function cleanRing(points) {
  const out = [];
  for (const p of points) {
    const last = out[out.length - 1];
    if (!last || last[0] !== p[0] || last[1] !== p[1]) out.push([p[0], p[1]]);
  }
  if (out.length > 1 && out[0][0] === out.at(-1)[0] && out[0][1] === out.at(-1)[1]) out.pop();
  return out;
}

function numeric(value, name) {
  const n = Number(value);
  if (!Number.isFinite(n)) throw new GeometryError('BAD_NUMBER', `${name} must be a number.`);
  return n;
}

function validateOption(value, name, [min, max]) {
  const n = numeric(value, name);
  if (n < min || n > max) throw new GeometryError('OUT_OF_RANGE', `${name} must be between ${min} and ${max} mm.`);
  return n;
}

function toIntegerPath(points) {
  return points.map(([x, y]) => ({ X: Math.round(x * SCALE), Y: Math.round(y * SCALE) }));
}

function fromIntegerPath(path) {
  return path.map(p => [p.X / SCALE, p.Y / SCALE]);
}

function asClosedContour(input) {
  if (!Array.isArray(input) || input.length < LIMITS.points[0] || input.length > LIMITS.points[1]) {
    throw new GeometryError('OUTLINE_SIZE', `The outline must contain between ${LIMITS.points[0]} and ${LIMITS.points[1]} points.`);
  }
  const points = input.map((p, index) => {
    if (!Array.isArray(p) || p.length !== 2) throw new GeometryError('OUTLINE_SHAPE', 'The outline contains an invalid point.');
    return [numeric(p[0], `Point ${index + 1} x`), numeric(p[1], `Point ${index + 1} y`)];
  });
  const clean = cleanRing(points);
  if (clean.length < 3) throw new GeometryError('OUTLINE_SIZE', 'The outline needs at least three distinct corners.');
  const b = bounds(clean);
  if (b.width <= 0 || b.height <= 0) throw new GeometryError('DEGENERATE', 'The outline has no measurable area.');
  return clean;
}

function normalizeToMillimetres(contour, finishedWidth) {
  const b = bounds(contour);
  const scale = finishedWidth / b.width;
  if (!Number.isFinite(scale) || scale <= 0) throw new GeometryError('OUTLINE_RANGE', 'The outline coordinates are too far apart to scale reliably. Use ordinary drawing units.');
  const cx = (b.minX + b.maxX) / 2, cy = (b.minY + b.maxY) / 2;
  const scaled = contour.map(([x, y]) => [(x - cx) * scale, (y - cy) * scale]);
  const s = bounds(scaled);
  if (![s.minX, s.minY, s.maxX, s.maxY, s.width, s.height].every(Number.isFinite)) throw new GeometryError('OUTLINE_RANGE', 'The outline could not be scaled to a finite cutter shape.');
  if (s.height < 0.05) throw new GeometryError('TOO_SMALL', 'The outline is too flat at this finished width. Increase its height or redraw the shape.');
  if (s.height / s.width > LIMITS.maxAspect) throw new GeometryError('OUTLINE_ASPECT', `The cutter would be too long and narrow. At ${finishedWidth} mm wide, its height must be under ${finishedWidth * LIMITS.maxAspect} mm.`);
  return scaled;
}

function orientation(a, b, c) {
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
}

function onSegment(a, b, p) {
  return Math.min(a[0], b[0]) <= p[0] && p[0] <= Math.max(a[0], b[0]) && Math.min(a[1], b[1]) <= p[1] && p[1] <= Math.max(a[1], b[1]);
}

function segmentsTouch(a, b, c, d) {
  const abC = orientation(a, b, c), abD = orientation(a, b, d), cdA = orientation(c, d, a), cdB = orientation(c, d, b);
  if (((abC > 0 && abD < 0) || (abC < 0 && abD > 0)) && ((cdA > 0 && cdB < 0) || (cdA < 0 && cdB > 0))) return true;
  if (abC === 0 && onSegment(a, b, c)) return true;
  if (abD === 0 && onSegment(a, b, d)) return true;
  if (cdA === 0 && onSegment(c, d, a)) return true;
  if (cdB === 0 && onSegment(c, d, b)) return true;
  return false;
}

// Clipper's SimplifyPolygon repairs self-crossings into a union. A cutter made from a
// silently repaired font is not the shape the user supplied, so test the original ring.
function assertSimplePolygon(points) {
  const n = points.length;
  for (let i = 0; i < n; i++) {
    const prev = points[(i - 1 + n) % n], cur = points[i], next = points[(i + 1) % n];
    const ax = cur[0] - prev[0], ay = cur[1] - prev[1], bx = next[0] - cur[0], by = next[1] - cur[1];
    if (orientation(prev, cur, next) === 0 && ax * bx + ay * by < 0) throw new GeometryError('SELF_INTERSECTION', 'The outline folds back on itself. Remove the overlapping segment and try again.');
  }
  for (let i = 0; i < n; i++) {
    const a = points[i], b = points[(i + 1) % n];
    for (let j = i + 1; j < n; j++) {
      if (j === i + 1 || (i === 0 && j === n - 1)) continue;
      const c = points[j], d = points[(j + 1) % n];
      if (segmentsTouch(a, b, c, d)) throw new GeometryError('SELF_INTERSECTION', 'The outline crosses or touches itself. Simplify it to one closed, non-crossing outline.');
    }
  }
}

function inwardOffset(contour, thickness) {
  assertSimplePolygon(contour);
  const original = toIntegerPath(contour);
  // A non-simple (self-crossing) outline is a rejection, not something to silently repair.
  const simplified = ClipperLib.Clipper.SimplifyPolygon(original, ClipperLib.PolyFillType.pftNonZero);
  if (!simplified || simplified.length !== 1) throw new GeometryError('SELF_INTERSECTION', 'The outline crosses itself or contains more than one loop. Simplify it to one closed, non-crossing outline.');
  const integerArea = ClipperLib.Clipper.Area(simplified[0]);
  if (Math.abs(integerArea) < SCALE * SCALE) throw new GeometryError('TOO_SMALL', 'The outline is too small.');
  let path = ClipperLib.Clipper.CleanPolygon(simplified[0], 3);
  if (!path || path.length < 3) throw new GeometryError('OUTLINE_SIZE', 'The outline became empty after removing duplicate points.');
  if (ClipperLib.Clipper.Area(path) < 0) path.reverse();

  const offset = new ClipperLib.ClipperOffset(2, 60);
  offset.AddPath(path, ClipperLib.JoinType.jtRound, ClipperLib.EndType.etClosedPolygon);
  const solution = [];
  const delta = -thickness * SCALE;
  offset.Execute(solution, delta);
  const inner = [];
  for (let ring of solution || []) {
    ring = ClipperLib.Clipper.CleanPolygon(ring, 2);
    if (!ring || ring.length < 3) continue;
    if (Math.abs(ClipperLib.Clipper.Area(ring)) < 120 * 120) continue; // ignore sub-0.12 mm specks
    const points = fromIntegerPath(ring);
    // The earcut convention here: outer CCW, each inner void clockwise.
    if (signedArea(points) > 0) points.reverse();
    inner.push(points);
  }
  if (!inner.length) throw new GeometryError('WALL_TOO_THICK', 'The wall thickness collapses this outline. Reduce the wall thickness or increase the finished width.');
  return { outer: fromIntegerPath(path), holes: inner };
}

function readContours(inputOutline) {
  if (!Array.isArray(inputOutline) || !inputOutline.length) throw new GeometryError('OUTLINE_MISSING', 'Choose an SVG outline or a sample shape first.');
  const nested = Array.isArray(inputOutline[0]) && Array.isArray(inputOutline[0][0]);
  const input = nested ? inputOutline : [inputOutline];
  if (input.length > LIMITS.contours || !input.every(Array.isArray)) throw new GeometryError('OUTLINE_SHAPE', 'The design contains an invalid outline.');
  const contours = input.map(asClosedContour);
  const total = contours.reduce((sum, contour) => sum + contour.length, 0);
  if (total > LIMITS.totalPoints) throw new GeometryError('OUTLINE_TOO_COMPLEX', `The design has more than ${LIMITS.totalPoints} points. Simplify the artwork or use fewer shapes.`);
  return contours;
}

function normalizeContoursToMillimetres(contours, finishedWidth) {
  if (contours.length === 1) return [normalizeToMillimetres(contours[0], finishedWidth)];
  const b = bounds(contours.flat());
  const scale = finishedWidth / b.width;
  if (!Number.isFinite(scale) || scale <= 0) throw new GeometryError('OUTLINE_RANGE', 'The outline coordinates are too far apart to scale reliably. Use ordinary drawing units.');
  const cx = (b.minX + b.maxX) / 2, cy = (b.minY + b.maxY) / 2;
  const scaled = contours.map(contour => contour.map(([x, y]) => [(x - cx) * scale, (y - cy) * scale]));
  const s = bounds(scaled.flat());
  if (![s.minX, s.minY, s.maxX, s.maxY, s.width, s.height].every(Number.isFinite)) throw new GeometryError('OUTLINE_RANGE', 'The outline could not be scaled to a finite cutter shape.');
  if (s.height < 0.05) throw new GeometryError('TOO_SMALL', 'The outline is too flat at this finished width. Increase its height or redraw the shape.');
  if (s.height / s.width > LIMITS.maxAspect) throw new GeometryError('OUTLINE_ASPECT', `The cutter would be too long and narrow. At ${finishedWidth} mm wide, its height must be under ${finishedWidth * LIMITS.maxAspect} mm.`);
  return scaled;
}

function unionSolidContours(contours) {
  const paths = contours.map(contour => {
    assertSimplePolygon(contour);
    const integerPath = toIntegerPath(contour);
    if (ClipperLib.Clipper.Area(integerPath) < 0) integerPath.reverse();
    return integerPath;
  });
  const clipper = new ClipperLib.Clipper();
  clipper.AddPaths(paths, ClipperLib.PolyType.ptSubject, true);
  const solution = [];
  let ok = false;
  try { ok = clipper.Execute(ClipperLib.ClipType.ctUnion, solution, ClipperLib.PolyFillType.pftNonZero, ClipperLib.PolyFillType.pftNonZero); }
  catch (error) { console.error('Cutter contour union failed', { message: error?.message }); }
  if (!ok) throw new GeometryError('GEOMETRY_FAILED', 'The separate shapes could not be combined into reliable cutters. Simplify the artwork and try again.');
  const polygons = [];
  for (let ring of solution || []) {
    ring = ClipperLib.Clipper.CleanPolygon(ring, 2);
    if (!ring || ring.length < 3) continue;
    const area = ClipperLib.Clipper.Area(ring);
    if (Math.abs(area) < 1) continue;
    if (area < 0) throw new GeometryError('OUTLINE_HOLE', 'The shapes enclose a hole. This version fills shape counters only when they are separate outlines; remove shapes arranged in a closed loop or combine them before uploading.');
    polygons.push(fromIntegerPath(ring));
  }
  if (!polygons.length) throw new GeometryError('TOO_SMALL', 'The artwork became empty after combining its shapes.');
  return polygons;
}

function buildCutterPart(scaled, height, thickness) {
  // Validate the outer contour before offsetting.
  let outerClean, holes;
  try { ({ outer: outerClean, holes } = inwardOffset(scaled, thickness)); }
  catch (error) {
    if (error instanceof GeometryError) throw error;
    console.error('Cutter geometry library failed', { message: error?.message });
    throw new GeometryError('GEOMETRY_FAILED', 'That outline could not be turned into a reliable cutter. Try a simpler shape or different dimensions.');
  }
  const outer = signedArea(outerClean) < 0 ? [...outerClean].reverse() : outerClean;
  const rings = [outer, ...holes];
  const coords = [];
  const holeIndices = [];
  let offset = 0;
  for (let r = 0; r < rings.length; r++) {
    if (r > 0) holeIndices.push(offset);
    for (const [x, y] of rings[r]) coords.push(x, y);
    offset += rings[r].length;
  }
  const n = offset;
  const vertices = [];
  for (const [x, y] of rings.flat()) vertices.push([x, y, 0]);
  for (const [x, y] of rings.flat()) vertices.push([x, y, height]);

  const cap = earcut(coords, holeIndices, 2);
  if (!cap || cap.length < 3) throw new GeometryError('TRIANGULATION_FAILED', 'Could not triangulate this outline. Try a smoother single outline.');
  const faces = [];
  for (let i = 0; i < cap.length; i += 3) {
    let a = cap[i], b = cap[i + 1], c = cap[i + 2];
    const p = vertices[a], q = vertices[b], r = vertices[c];
    const z = (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
    if (Math.abs(z) < 1e-9) continue;
    if (z < 0) [b, c] = [c, b];
    faces.push([a + n, b + n, c + n]);
    faces.push([a, c, b]);
  }

  let start = 0;
  for (const ring of rings) {
    const len = ring.length;
    for (let i = 0; i < len; i++) {
      const a = start + i, b = start + ((i + 1) % len);
      faces.push([a, b, b + n]);
      faces.push([a, b + n, a + n]);
    }
    start += len;
  }

  const volume6 = faces.reduce((sum, [a, b, c]) => {
    const p = vertices[a], q = vertices[b], r = vertices[c];
    return sum + p[0] * (q[1] * r[2] - q[2] * r[1]) - p[1] * (q[0] * r[2] - q[2] * r[0]) + p[2] * (q[0] * r[1] - q[1] * r[0]);
  }, 0);
  if (volume6 < 0) for (const face of faces) face.reverse();

  const b = bounds(scaled);
  const report = validateMesh(vertices, faces);
  validateQuantizedTriangles(vertices, faces);
  return {
    vertices, faces, rings,
    stats: {
      width: b.width, height: b.height, depth: height, thickness, volumeMm3: Math.abs(volume6) / 6,
      triangles: faces.length, vertices: vertices.length, edges: report.edges, boundaryEdges: report.boundaries,
      nonManifoldEdges: report.nonManifold, watertight: report.watertight, inwardRings: holes.length,
      parts: 1,
    },
  };
}

export function buildCutterMesh(inputOutline, options = {}) {
  const width = validateOption(options.width ?? 80, 'Finished width', LIMITS.width);
  const thickness = validateOption(options.thickness ?? 1.2, 'Wall thickness', LIMITS.thickness);
  const height = validateOption(options.height ?? 12, 'Height', LIMITS.height);
  const rawContours = readContours(inputOutline);
  const scaledContours = normalizeContoursToMillimetres(rawContours, width);
  if (scaledContours.length === 1) return buildCutterPart(scaledContours[0], height, thickness);

  const solidContours = unionSolidContours(scaledContours);
  const parts = solidContours.map(contour => {
    try { return buildCutterPart(contour, height, thickness); }
    catch (error) {
      if (error instanceof GeometryError) throw new GeometryError(error.code, `${error.message} One of the ${solidContours.length} separate shapes could not be cut with these settings. Increase the finished width, reduce the wall thickness, or remove tiny shapes.`);
      throw error;
    }
  });
  const vertices = [], faces = [], rings = [];
  let vertexOffset = 0;
  for (const part of parts) {
    rings.push(...part.rings);
    for (const face of part.faces) faces.push(face.map(index => index + vertexOffset));
    vertices.push(...part.vertices);
    vertexOffset += part.vertices.length;
  }
  const report = validateMesh(vertices, faces);
  const b = bounds(scaledContours.flat());
  return {
    vertices, faces, rings,
    stats: {
      width: b.width, height: b.height, depth: height, thickness,
      volumeMm3: parts.reduce((sum, part) => sum + part.stats.volumeMm3, 0),
      triangles: faces.length, vertices: vertices.length, edges: report.edges, boundaryEdges: report.boundaries,
      nonManifoldEdges: report.nonManifold, watertight: report.watertight,
      inwardRings: parts.reduce((sum, part) => sum + part.stats.inwardRings, 0), parts: parts.length,
    },
  };
}

export function validateMesh(vertices, faces) {
  const edges = new Map();
  for (const face of faces) {
    if (face.length !== 3 || new Set(face).size !== 3) throw new GeometryError('BAD_TRIANGLE', 'The mesh contains a degenerate triangle.');
    for (let i = 0; i < 3; i++) {
      const a = face[i], b = face[(i + 1) % 3];
      const key = a < b ? `${a}:${b}` : `${b}:${a}`;
      const record = edges.get(key) || [];
      record.push(a < b ? 1 : -1);
      edges.set(key, record);
    }
  }
  let boundaries = 0, nonManifold = 0;
  for (const dirs of edges.values()) {
    if (dirs.length !== 2) boundaries += Math.abs(2 - dirs.length);
    if (dirs.length !== 2 || dirs[0] + dirs[1] !== 0) nonManifold++;
  }
  const watertight = boundaries === 0 && nonManifold === 0;
  if (!watertight) throw new GeometryError('MESH_OPEN', `The generated mesh is not watertight (${boundaries} boundary edges, ${nonManifold} non-manifold edges).`);
  return { edges: edges.size, boundaries, nonManifold, watertight };
}

// Binary STL stores coordinates as float32. Validate what is actually written, not
// only the higher-precision preview vertices.
export function validateQuantizedTriangles(vertices, faces) {
  const q = vertices.map(v => v.map(Math.fround));
  for (const [ia, ib, ic] of faces) {
    const a = q[ia], b = q[ib], c = q[ic];
    if (![a, b, c].every(v => v.every(Number.isFinite))) throw new GeometryError('QUANTIZED_INVALID', 'The cutter is too large to write precise STL coordinates. Reduce its size.');
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const area2 = Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]);
    if (!Number.isFinite(area2) || area2 <= 1e-12) throw new GeometryError('QUANTIZED_DEGENERATE', 'The cutter is too large or detailed for reliable STL precision. Reduce its size or simplify the outline.');
  }
  return q;
}

export function meshToBinarySTL(mesh) {
  const { vertices, faces } = mesh;
  const q = validateQuantizedTriangles(vertices, faces);
  const out = new Uint8Array(84 + faces.length * 50);
  const view = new DataView(out.buffer);
  const header = 'Cutterbase binary STL | units: mm | outline maker';
  for (let i = 0; i < Math.min(80, header.length); i++) out[i] = header.charCodeAt(i);
  view.setUint32(80, faces.length, true);
  let pos = 84;
  for (const [ia, ib, ic] of faces) {
    const a = q[ia], b = q[ib], c = q[ic];
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    for (const n of [nx / len, ny / len, nz / len]) { view.setFloat32(pos, n, true); pos += 4; }
    for (const v of [a, b, c]) for (const number of v) { view.setFloat32(pos, number, true); pos += 4; }
    view.setUint16(pos, 0, true); pos += 2;
  }
  return out;
}

// Parse the count and bounds from a binary STL back out; used by automated checks.
export function inspectBinarySTL(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length < 84) throw new Error('Not a binary STL.');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const count = view.getUint32(80, true);
  if (bytes.length !== 84 + count * 50) throw new Error('Binary STL length does not match triangle count.');
  let min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let t = 0; t < count; t++) {
    const base = 84 + t * 50 + 12;
    for (let v = 0; v < 3; v++) for (let k = 0; k < 3; k++) {
      const n = view.getFloat32(base + (v * 3 + k) * 4, true);
      if (!Number.isFinite(n)) throw new Error('Non-finite STL coordinate.');
      min[k] = Math.min(min[k], n); max[k] = Math.max(max[k], n);
    }
  }
  return { triangles: count, bytes: bytes.length, min, max };
}

// Original sample outlines in arbitrary units. Each is a single closed contour.
export function sampleOutline(kind) {
  const points = [];
  if (kind === 'star') {
    for (let i = 0; i < 10; i++) { const r = i % 2 === 0 ? 50 : 22, a = -Math.PI / 2 + i * Math.PI / 5; points.push([Math.cos(a) * r, Math.sin(a) * r]); }
  } else if (kind === 'heart') {
    for (let i = 0; i < 96; i++) { const t = i / 96 * Math.PI * 2; points.push([16 * Math.sin(t) ** 3, 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)]); }
  } else if (kind === 'round') {
    for (let i = 0; i < 72; i++) { const t = i / 72 * Math.PI * 2; points.push([Math.cos(t) * 45, Math.sin(t) * 45]); }
  } else throw new Error('Unknown sample outline.');
  return points;
}
