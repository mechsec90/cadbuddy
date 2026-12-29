/**
 * geometry.js - 2D drawing objects (pure functions, no DOM).
 *
 * Object shapes:
 *   line   : { id, type:'line',   x1, y1, x2, y2 }
 *   circle : { id, type:'circle', cx, cy, r }
 *   rect   : { id, type:'rect',   x, y, width, height }   (x,y = lower-left corner, +Y up)
 */

import { formatNumber } from './parser.js';

let idCounter = 0;

export function nextId(prefix = 'obj') {
  idCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${idCounter.toString(36)}`;
}

export function isFiniteNumber(n) {
  return typeof n === 'number' && Number.isFinite(n);
}

function finiteAll(values) {
  return values.every(isFiniteNumber);
}

export function createLine(x1, y1, x2, y2, id) {
  if (!finiteAll([x1, y1, x2, y2])) return null;
  return { id: id || nextId('line'), type: 'line', x1, y1, x2, y2 };
}

export function createCircle(cx, cy, r, id) {
  if (!finiteAll([cx, cy, r]) || r <= 0) return null;
  return { id: id || nextId('circle'), type: 'circle', cx, cy, r };
}

export function createRect(x, y, width, height, id) {
  if (!finiteAll([x, y, width, height]) || width <= 0 || height <= 0) return null;
  return { id: id || nextId('rect'), type: 'rect', x, y, width, height };
}

/** Build a normalized rectangle from two opposite corners. */
export function normalizeRect(x1, y1, x2, y2) {
  return {
    x: Math.min(x1, x2),
    y: Math.min(y1, y2),
    width: Math.abs(x2 - x1),
    height: Math.abs(y2 - y1),
  };
}

/** Check that a stored object has valid fields. Used when loading from storage. */
export function isValidObject(o) {
  if (!o || typeof o !== 'object' || typeof o.id !== 'string') return false;
  if (o.type === 'line') return finiteAll([o.x1, o.y1, o.x2, o.y2]);
  if (o.type === 'circle') return finiteAll([o.cx, o.cy, o.r]) && o.r > 0;
  if (o.type === 'rect') return finiteAll([o.x, o.y, o.width, o.height]) && o.width > 0 && o.height > 0;
  return false;
}

export function sanitizeObjects(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const out = [];
  for (const o of list) {
    if (!isValidObject(o) || seen.has(o.id)) continue;
    seen.add(o.id);
    out.push({ ...o });
  }
  return out;
}

export function lineLength(o) {
  return Math.hypot(o.x2 - o.x1, o.y2 - o.y1);
}

/** Direction of a line in degrees, 0 = +X, counter-clockwise, range (-180, 180]. */
export function lineAngleDeg(o) {
  const a = (Math.atan2(o.y2 - o.y1, o.x2 - o.x1) * 180) / Math.PI;
  return Object.is(a, -0) ? 0 : a;
}

export function objectBounds(o) {
  if (o.type === 'line') {
    return {
      minX: Math.min(o.x1, o.x2),
      minY: Math.min(o.y1, o.y2),
      maxX: Math.max(o.x1, o.x2),
      maxY: Math.max(o.y1, o.y2),
    };
  }
  if (o.type === 'circle') {
    return { minX: o.cx - o.r, minY: o.cy - o.r, maxX: o.cx + o.r, maxY: o.cy + o.r };
  }
  return { minX: o.x, minY: o.y, maxX: o.x + o.width, maxY: o.y + o.height };
}

/** Combined bounds of many objects, or null when empty. */
export function boundsOf(objects, pad = 0) {
  if (!objects || objects.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const o of objects) {
    const b = objectBounds(o);
    minX = Math.min(minX, b.minX);
    minY = Math.min(minY, b.minY);
    maxX = Math.max(maxX, b.maxX);
    maxY = Math.max(maxY, b.maxY);
  }
  if (!Number.isFinite(minX)) return null;
  return { minX: minX - pad, minY: minY - pad, maxX: maxX + pad, maxY: maxY + pad };
}

export function cloneObject(o) {
  return { ...o };
}

/** Move an object by (dx, dy) world units. Returns a new object. */
export function translateObject(o, dx, dy) {
  if (o.type === 'line') return { ...o, x1: o.x1 + dx, y1: o.y1 + dy, x2: o.x2 + dx, y2: o.y2 + dy };
  if (o.type === 'circle') return { ...o, cx: o.cx + dx, cy: o.cy + dy };
  return { ...o, x: o.x + dx, y: o.y + dy };
}

/** The anchor used for grid snapping during a move drag. */
export function objectAnchor(o) {
  if (o.type === 'line') return { x: o.x1, y: o.y1 };
  if (o.type === 'circle') return { x: o.cx, y: o.cy };
  return { x: o.x, y: o.y };
}

export function distancePointToSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - ax, py - ay);
  let t = ((px - ax) * dx + (py - ay) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function distancePointToRectEdge(px, py, o) {
  const corners = [
    [o.x, o.y, o.x + o.width, o.y],
    [o.x + o.width, o.y, o.x + o.width, o.y + o.height],
    [o.x + o.width, o.y + o.height, o.x, o.y + o.height],
    [o.x, o.y + o.height, o.x, o.y],
  ];
  let best = Infinity;
  for (const [ax, ay, bx, by] of corners) {
    best = Math.min(best, distancePointToSegment(px, py, ax, ay, bx, by));
  }
  return best;
}

/** Distance from a world point to the outline of an object (world units). */
export function distanceToObject(o, wx, wy) {
  if (o.type === 'line') return distancePointToSegment(wx, wy, o.x1, o.y1, o.x2, o.y2);
  if (o.type === 'circle') return Math.abs(Math.hypot(wx - o.cx, wy - o.cy) - o.r);
  return distancePointToRectEdge(wx, wy, o);
}

/** Top-most object within tolerance (world units), or null. */
export function hitTest(objects, wx, wy, tolerance) {
  for (let i = objects.length - 1; i >= 0; i -= 1) {
    if (distanceToObject(objects[i], wx, wy) <= tolerance) return objects[i];
  }
  return null;
}

/** Short human description with measurements. */
export function describeObject(o) {
  if (o.type === 'line') {
    return {
      kind: 'Line',
      fields: [
        ['Start', `(${formatNumber(o.x1)}, ${formatNumber(o.y1)})`],
        ['End', `(${formatNumber(o.x2)}, ${formatNumber(o.y2)})`],
        ['Length', formatNumber(lineLength(o))],
        ['Angle', `${formatNumber(lineAngleDeg(o))}°`],
      ],
    };
  }
  if (o.type === 'circle') {
    return {
      kind: 'Circle',
      fields: [
        ['Center', `(${formatNumber(o.cx)}, ${formatNumber(o.cy)})`],
        ['Radius', formatNumber(o.r)],
        ['Diameter', formatNumber(o.r * 2)],
        ['Area', formatNumber(Math.PI * o.r * o.r)],
      ],
    };
  }
  return {
    kind: 'Rectangle',
    fields: [
      ['Corner', `(${formatNumber(o.x)}, ${formatNumber(o.y)})`],
      ['Width', formatNumber(o.width)],
      ['Height', formatNumber(o.height)],
      ['Area', formatNumber(o.width * o.height)],
    ],
  };
}

/**
 * Apply a numeric patch to one object with validation.
 * Returns { ok:true, object } or { ok:false, error }.
 */
export function patchObject(o, patch) {
  const next = { ...o };
  for (const [key, value] of Object.entries(patch)) {
    if (!isFiniteNumber(value)) return { ok: false, error: 'Value must be a finite number.' };
    next[key] = value;
  }
  if (next.type === 'circle' && next.r <= 0) return { ok: false, error: 'Radius must be greater than 0.' };
  if (next.type === 'rect' && (next.width <= 0 || next.height <= 0)) {
    return { ok: false, error: 'Width and height must be greater than 0.' };
  }
  if (!isValidObject(next)) return { ok: false, error: 'Object is not valid.' };
  return { ok: true, object: next };
}

/** Approximate total drawing length (lines + perimeters) for the dashboard. */
export function totalLength(objects) {
  let sum = 0;
  for (const o of objects) {
    if (o.type === 'line') sum += lineLength(o);
    else if (o.type === 'circle') sum += 2 * Math.PI * o.r;
    else sum += 2 * (o.width + o.height);
  }
  return sum;
}
