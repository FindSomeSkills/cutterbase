// Read one closed outline from a plain SVG. Runs only in the browser; nothing is uploaded.
const NS = 'http://www.w3.org/2000/svg';
const GEOMETRY = new Set(['path', 'polygon', 'rect', 'circle', 'ellipse']);
const UNSAFE_CONTAINERS = new Set(['defs', 'clipPath', 'mask', 'symbol', 'pattern', 'marker', 'script', 'style', 'image', 'use', 'foreignObject']);
const ATTRIBUTES = {
  path: ['d', 'transform'],
  polygon: ['points', 'transform'],
  rect: ['x', 'y', 'width', 'height', 'rx', 'ry', 'transform'],
  circle: ['cx', 'cy', 'r', 'transform'],
  ellipse: ['cx', 'cy', 'rx', 'ry', 'transform'],
};

export class OutlineError extends Error {
  constructor(code, message) { super(message); this.name = 'OutlineError'; this.code = code; }
}

function safeCopy(source, target, svg) {
  for (const child of source.children) {
    const tag = child.localName;
    if (UNSAFE_CONTAINERS.has(tag)) continue;
    if (tag === 'g') {
      const g = document.createElementNS(NS, 'g');
      if (child.hasAttribute('transform')) g.setAttribute('transform', child.getAttribute('transform'));
      target.appendChild(g);
      safeCopy(child, g, svg);
    } else if (GEOMETRY.has(tag)) {
      const node = document.createElementNS(NS, tag);
      for (const name of ATTRIBUTES[tag]) if (child.hasAttribute(name)) node.setAttribute(name, child.getAttribute(name));
      target.appendChild(node);
    }
  }
}

function countSubpaths(d) {
  return (String(d).match(/[Mm]/g) || []).length;
}

export function parseSvgOutline(svgText) {
  if (typeof svgText !== 'string' || !svgText.trim()) throw new OutlineError('SVG_EMPTY', 'Choose an SVG file or paste its markup first.');
  if (svgText.length > 500000) throw new OutlineError('SVG_TOO_LARGE', 'That SVG is over 500 KB. Use a simple outline file rather than a full illustration.');
  if (/<!DOCTYPE|<!ENTITY/i.test(svgText)) throw new OutlineError('SVG_UNSUPPORTED', 'Remove the DOCTYPE before uploading this SVG.');
  const doc = new DOMParser().parseFromString(svgText, 'image/svg+xml');
  if (doc.getElementsByTagName('parsererror').length || doc.documentElement.localName !== 'svg') throw new OutlineError('SVG_INVALID', 'That does not look like a valid SVG file.');
  const root = doc.documentElement;
  // Refuse any active or external content rather than trying to clean it after parsing.
  if (root.querySelector('script,foreignObject,iframe,object,embed')) throw new OutlineError('SVG_UNSUPPORTED', 'This SVG contains script or embedded content. Export a plain outline SVG without it.');

  const live = document.createElementNS(NS, 'svg');
  live.setAttribute('aria-hidden', 'true');
  live.setAttribute('width', '100');
  live.setAttribute('height', '100');
  live.setAttribute('viewBox', root.getAttribute('viewBox') || '0 0 100 100');
  live.style.cssText = 'position:absolute;left:-10000px;top:0;width:100px;height:100px;overflow:hidden;visibility:hidden;pointer-events:none';
  safeCopy(root, live, live);
  document.body.appendChild(live);
  try {
    const nodes = [...live.querySelectorAll('path,polygon,rect,circle,ellipse')];
    if (!nodes.length) throw new OutlineError('SVG_NO_OUTLINE', 'No path, circle, ellipse, rectangle or polygon was found.');
    if (nodes.length > 1) throw new OutlineError('SVG_MULTIPLE', 'This SVG contains more than one shape. Cutterbase needs one closed, filled outline. For a line icon, convert its strokes into one filled silhouette before uploading.');
    const node = nodes[0];
    const pathData = node.getAttribute('d') || '';
    if (node.localName === 'path' && countSubpaths(pathData) !== 1) throw new OutlineError('SVG_MULTIPLE', 'This path contains more than one outline. Export one closed outline without holes or inner details.');
    if (node.localName === 'path' && !/z\s*$/i.test(pathData.trim())) throw new OutlineError('SVG_OPEN', 'The path is open. In your design app, join the last point to the first and export the outline as a closed path. If you edit SVG text, make sure the path ends with Z.');
    const total = node.getTotalLength();
    if (!Number.isFinite(total) || total <= 0) throw new OutlineError('SVG_EMPTY_PATH', 'The outline has no measurable length.');
    const matrix = node.getCTM();
    if (!matrix) throw new OutlineError('SVG_UNSUPPORTED', 'The SVG transform could not be read.');
    const count = Math.min(1400, Math.max(64, Math.ceil(total / 0.6)));
    const raw = [];
    for (let i = 0; i < count; i++) {
      const p = node.getPointAtLength(total * i / count);
      const q = new DOMPoint(p.x, p.y).matrixTransform(matrix);
      raw.push([q.x, q.y]);
    }
    // A closed path returns to its first sample. Allow only floating-point noise,
    // never a visible gap that would silently turn an open drawing into a cutter.
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const [x, y] of raw) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); }
    if (!Number.isFinite(minX + minY + maxX + maxY) || maxX - minX <= 0 || maxY - minY <= 0) throw new OutlineError('SVG_EMPTY_PATH', 'The outline has no visible width and height.');
    const first = raw[0];
    const last = node.getPointAtLength(total);
    const end = new DOMPoint(last.x, last.y).matrixTransform(matrix);
    const diagonal = Math.hypot(maxX - minX, maxY - minY);
    if (Math.hypot(end.x - first[0], end.y - first[1]) > Math.max(diagonal * 1e-5, 1e-5)) throw new OutlineError('SVG_OPEN', 'The outline is open. Close the path so it can become a cutter wall.');
    if (raw.length > 1600) throw new OutlineError('SVG_TOO_COMPLEX', 'This outline has too many sampled points. Use a simpler drawing.');
    return raw;
  } finally {
    live.remove();
  }
}
