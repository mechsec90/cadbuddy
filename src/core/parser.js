/**
 * parser.js - coordinate and number input validation.
 *
 * Supported coordinate formats:
 *   Absolute cartesian : 50,30      -50, 12.5
 *   Relative cartesian : @50,30     @-20, 5
 *   Polar (relative)   : @100<45    (radius in units, angle in degrees, CCW from +X)
 *   Polar (absolute)   : 100<45     (from the origin)
 *
 * Relative coordinates are always measured from the supplied reference point.
 */

const NUM_SOURCE = '[+-]?(?:\\d+(?:\\.\\d*)?|\\.\\d+)(?:[eE][+-]?\\d+)?';
const NUM_RE = new RegExp(`^${NUM_SOURCE}$`);

function fail(error) {
  return { ok: false, error };
}

function parseFinite(token, label) {
  const t = token.trim();
  if (t === '') return fail(`Missing ${label} value.`);
  if (!NUM_RE.test(t)) {
    return fail(`Invalid ${label} value "${t}". Use a number like 50, -12.5 or .5.`);
  }
  const n = Number(t);
  if (!Number.isFinite(n)) {
    return fail(`${label} value "${t}" is not a finite number.`);
  }
  return { ok: true, value: n };
}

/** True if the text looks like a single number (used for radius entry). */
export function isNumericText(text) {
  return NUM_RE.test(String(text ?? '').trim());
}

/**
 * Parse a single finite number (for radius, property fields, 3D dimensions).
 * Returns { ok: true, value } or { ok: false, error }.
 */
export function parseNumber(raw, { label = 'Value', min = -Infinity, max = Infinity, exclusiveMin = false } = {}) {
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw)) return fail(`${label} must be a finite number.`);
    if (exclusiveMin ? raw <= min : raw < min) {
      return fail(exclusiveMin ? `${label} must be greater than ${min}.` : `${label} must be at least ${min}.`);
    }
    if (raw > max) return fail(`${label} must not be more than ${max}.`);
    return { ok: true, value: raw };
  }
  if (typeof raw !== 'string') return fail(`${label} must be a number.`);
  const t = raw.trim();
  if (t === '') return fail(`${label} is required.`);
  const parsed = parseFinite(t, label);
  if (!parsed.ok) return parsed;
  const value = parsed.value;
  if (exclusiveMin ? value <= min : value < min) {
    return fail(exclusiveMin ? `${label} must be greater than ${min}.` : `${label} must be at least ${min}.`);
  }
  if (value > max) return fail(`${label} must not be more than ${max}.`);
  return { ok: true, value };
}

function toRadians(deg) {
  return (deg * Math.PI) / 180;
}

/**
 * Parse coordinate text.
 * @param {string} raw
 * @param {{x:number,y:number}|null} reference - point for relative input
 * @returns {{ok:true,x:number,y:number,relative:boolean,mode:'cartesian'|'polar'}
 *          |{ok:false,error:string}}
 */
export function parseCoordinate(raw, reference = null) {
  if (typeof raw !== 'string') return fail('Enter a coordinate, for example 50,30.');
  let text = raw.trim();
  if (text === '') return fail('Enter a coordinate, for example 50,30.');

  let relative = false;
  if (text.startsWith('@')) {
    relative = true;
    text = text.slice(1).trim();
    if (text === '') return fail('Nothing after "@". Use @50,30 or @100<45.');
    if (text.startsWith('@')) return fail('Use only one "@" for a relative coordinate.');
  }

  const hasComma = text.includes(',');
  const hasAngle = text.includes('<');

  if (hasComma && hasAngle) {
    return fail('Mix only one format: x,y or radius<angle.');
  }

  if (hasAngle) {
    const parts = text.split('<');
    if (parts.length !== 2) return fail('Polar coordinate must be radius<angle, for example @100<45.');
    const rRes = parseFinite(parts[0], 'radius');
    if (!rRes.ok) return rRes;
    const aRes = parseFinite(parts[1], 'angle');
    if (!aRes.ok) return aRes;
    if (rRes.value < 0) return fail('Radius must be 0 or more.');
    if (relative && !isPoint(reference)) {
      return fail('Relative coordinate needs an existing point. Pick a point first.');
    }
    const ox = relative ? reference.x : 0;
    const oy = relative ? reference.y : 0;
    const rad = toRadians(aRes.value);
    const x = ox + rRes.value * Math.cos(rad);
    const y = oy + rRes.value * Math.sin(rad);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return fail('Coordinate is out of range.');
    return { ok: true, x, y, relative, mode: 'polar' };
  }

  if (hasComma) {
    const parts = text.split(',');
    if (parts.length !== 2) return fail('Coordinate must have two values, for example 50,30.');
    const xRes = parseFinite(parts[0], 'X');
    if (!xRes.ok) return xRes;
    const yRes = parseFinite(parts[1], 'Y');
    if (!yRes.ok) return yRes;
    if (relative) {
      if (!isPoint(reference)) {
        return fail('Relative coordinate needs an existing point. Pick a point first.');
      }
      const x = reference.x + xRes.value;
      const y = reference.y + yRes.value;
      if (!Number.isFinite(x) || !Number.isFinite(y)) return fail('Coordinate is out of range.');
      return { ok: true, x, y, relative, mode: 'cartesian' };
    }
    return { ok: true, x: xRes.value, y: yRes.value, relative, mode: 'cartesian' };
  }

  return fail('Coordinate not recognised. Use x,y  or  @dx,dy  or  @radius<angle.');
}

function isPoint(p) {
  return !!p && Number.isFinite(p.x) && Number.isFinite(p.y);
}

/** Format a number for display: up to `digits` decimals, no trailing zeros. */
export function formatNumber(n, digits = 3) {
  if (!Number.isFinite(n)) return '—';
  const fixed = n.toFixed(digits);
  const trimmed = fixed.replace(/\.?0+$/, '');
  return trimmed === '-0' ? '0' : trimmed;
}
