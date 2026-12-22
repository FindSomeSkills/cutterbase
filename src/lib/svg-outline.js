// Read closed outlines from a plain SVG. Runs only in the browser; nothing is uploaded.
import { SVGPathData, encodeSVGPath } from 'svg-pathdata';

const NS = 'http://www.w3.org/2000/svg';
const GEOMETRY = new Set(['path', 'polygon', 'polyline', 'rect', 'circle', 'ellipse', 'line']);
const UNSAFE_CONTAINERS = new Set(['defs', 'clipPath', 'mask', 'symbol', 'pattern', 'marker', 'script', 'style', 'image', 'use', 'foreignObject']);
const ATTRIBUTES = {
  path: ['d', 'transform'],
  polygon: ['points', 'transform'],
  polyline: ['points', 'transform'],
  rect: ['x', 'y', 'width', 'height', 'rx', 'ry', 'transform'],
  circle: ['cx', 'cy', 'r', 'transform'],
  ellipse: ['cx', 'cy', 'rx', 'ry', 'transform'],
  line: ['x1', 'y1', 'x2', 'y2', 'transform'],
};
const MAX_TOTAL_POINTS = 4000;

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

function splitPathSubpaths(d) {
  let parsed;
  try { parsed = new SVGPathData(d).toAbs(); }
  catch { throw new OutlineError('SVG_PATH_INVALID', 'The path data could not be read. Export a simpler plain SVG outline and try again.'); }
  const groups = [];
  for (const command of parsed.commands) {
    if (command.type === SVGPathData.MOVE_TO) groups.push([]);
    if (!groups.length) throw new OutlineError('SVG_PATH_INVALID', 'The path data must begin with a move command.');
    groups.at(-1).push(command);
  }
  return groups.map(group => group.map(encodeSVGPath).join(''));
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
    const nodes = [...live.querySelectorAll('path,polygon,polyline,rect,circle,ellipse,line')];
    if (!nodes.length) throw new OutlineError('SVG_NO_OUTLINE', 'No path, polygon, polyline, rectangle, circle or ellipse was found. Text, embedded images and symbols must be converted to plain outlines first.');
    const contours = [];
    function sampleNode(node) {
      if (node.localName === 'line') throw new OutlineError('SVG_NOT_AREA', 'This SVG includes a straight line with no enclosed area. Cutterbase needs closed outlines, not separate line strokes. Convert the artwork into a filled silhouette before uploading.');
      const total = node.getTotalLength();
      if (!Number.isFinite(total) || total <= 0) throw new OutlineError('SVG_EMPTY_PATH', 'An outline has no measurable length. Remove empty shapes or export a closed filled silhouette.');
      const matrix = node.getCTM();
      if (!matrix) throw new OutlineError('SVG_UNSUPPORTED', 'The SVG transform could not be read.');
      const count = Math.min(1400, Math.max(64, Math.ceil(total / 0.6)));
      const raw = [];
      for (let i = 0; i < count; i++) {
        const p = node.getPointAtLength(total * i / count);
        const q = new DOMPoint(p.x, p.y).matrixTransform(matrix);
        raw.push([q.x, q.y]);
      }
      // A closed outline returns to its first point. Accept numeric closure as well as Z,
      // but never a visible gap that would silently turn an open drawing into a cutter.
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (const [x, y] of raw) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); }
      if (!Number.isFinite(minX + minY + maxX + maxY) || maxX - minX <= 0 || maxY - minY <= 0) throw new OutlineError('SVG_EMPTY_PATH', 'An outline has no visible width and height. Remove empty shapes and convert line strokes to filled shapes.');
      const first = raw[0];
      const last = node.getPointAtLength(total);
      const end = new DOMPoint(last.x, last.y).matrixTransform(matrix);
      const diagonal = Math.hypot(maxX - minX, maxY - minY);
      if (Math.hypot(end.x - first[0], end.y - first[1]) > Math.max(diagonal * 1e-5, 1e-5)) throw new OutlineError('SVG_OPEN', 'This outline is open. Cutterbase needs closed, filled outlines: join the last point to the first and export a closed path. For a line icon, first convert its strokes into one filled silhouette or shapes.');
      contours.push(raw);
    }
    for (const node of nodes) {
      if (node.localName === 'path') {
        const original = node.getAttribute('d') || '';
        const subpaths = splitPathSubpaths(original);
        for (const subpath of subpaths) { node.setAttribute('d', subpath); sampleNode(node); }
      } else sampleNode(node);
    }
    if (!contours.length) throw new OutlineError('SVG_EMPTY_PATH', 'No closed outline was found. Remove empty shapes and try again.');
    if (contours.reduce((sum, contour) => sum + contour.length, 0) > MAX_TOTAL_POINTS) throw new OutlineError('SVG_TOO_COMPLEX', 'The SVG contains too many outlines or too much detail. Simplify it or remove tiny shapes and try again.');
    return contours.length === 1 ? contours[0] : contours;
  } finally {
    live.remove();
  }
}
