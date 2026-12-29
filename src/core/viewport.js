/**
 * viewport.js - Cartesian world <-> screen transforms for the 2D sketch.
 *
 * World rules (CADBuddy coordinate system):
 *   - +X points right, +Y points up.
 *   - 1 world unit = 1 drawing unit. Screen pixels are separate.
 *   - viewport = { width, height, scale, camX, camY }
 *       width/height : canvas size in CSS pixels
 *       scale        : pixels per world unit (zoom)
 *       camX/camY    : world point shown at the canvas center (pan)
 */

export const MIN_SCALE = 0.05;
export const MAX_SCALE = 5000;

export function createViewport({ width = 800, height = 600, scale = 3, camX = 0, camY = 0 } = {}) {
  return { width, height, scale, camX, camY };
}

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

/** World point -> CSS pixel position on the canvas. */
export function worldToScreen(vp, x, y) {
  return {
    x: vp.width / 2 + (x - vp.camX) * vp.scale,
    y: vp.height / 2 - (y - vp.camY) * vp.scale,
  };
}

/** CSS pixel position on the canvas -> world point. Exact inverse of worldToScreen. */
export function screenToWorld(vp, sx, sy) {
  return {
    x: vp.camX + (sx - vp.width / 2) / vp.scale,
    y: vp.camY - (sy - vp.height / 2) / vp.scale,
  };
}

/** Zoom by factor around a fixed screen point (that world point stays put). */
export function zoomAt(vp, sx, sy, factor) {
  if (!Number.isFinite(factor) || factor <= 0) return { ...vp };
  const nextScale = clamp(vp.scale * factor, MIN_SCALE, MAX_SCALE);
  if (nextScale === vp.scale) return { ...vp };
  const before = screenToWorld(vp, sx, sy);
  const next = { ...vp, scale: nextScale };
  const after = screenToWorld(next, sx, sy);
  next.camX += before.x - after.x;
  next.camY += before.y - after.y;
  return next;
}

/** Move the view by a screen-pixel delta (drag). Positive dx moves content right. */
export function panByScreen(vp, dx, dy) {
  return {
    ...vp,
    camX: vp.camX - dx / vp.scale,
    camY: vp.camY + dy / vp.scale,
  };
}

/** Resize only changes the canvas size. Camera and stored geometry stay the same. */
export function resizeViewport(vp, width, height) {
  return { ...vp, width: Math.max(1, width), height: Math.max(1, height) };
}

/**
 * Pick a "nice" grid step (1, 2, 5 x 10^n) in WORLD units so lines are at
 * least minPx pixels apart on screen. Snapping uses this world step.
 */
export function gridStepForScale(scale, minPx = 18) {
  if (!Number.isFinite(scale) || scale <= 0) return 1;
  const raw = minPx / scale;
  const exp = Math.floor(Math.log10(raw));
  const base = Math.pow(10, exp);
  for (const m of [1, 2, 5]) {
    if (m * base >= raw - 1e-12) return m * base;
  }
  return 10 * base;
}

/** Round a world value to the nearest multiple of step. Never returns -0. */
export function snapToStep(value, step) {
  if (!Number.isFinite(value) || !Number.isFinite(step) || step <= 0) return value;
  const r = Math.round(value / step) * step;
  const decimals = Math.max(0, Math.min(10, -Math.floor(Math.log10(step)) + 2));
  const rounded = Number(r.toFixed(decimals));
  return rounded === 0 ? 0 : rounded;
}

export function snapPoint(point, step) {
  return { x: snapToStep(point.x, step), y: snapToStep(point.y, step) };
}

/** Fit world bounds {minX, minY, maxX, maxY} inside the viewport with padding. */
export function fitBounds(vp, bounds, padding = 56) {
  const w = Math.max(1, vp.width);
  const h = Math.max(1, vp.height);
  const pad = Math.min(padding, w / 4, h / 4);
  if (!bounds) {
    return { ...vp, camX: 0, camY: 0, scale: clamp(Math.min(w, h) / 220, MIN_SCALE, MAX_SCALE) };
  }
  const bw = Math.max(bounds.maxX - bounds.minX, 1e-6);
  const bh = Math.max(bounds.maxY - bounds.minY, 1e-6);
  const scale = clamp(Math.min((w - 2 * pad) / bw, (h - 2 * pad) / bh), MIN_SCALE, MAX_SCALE);
  return {
    ...vp,
    scale,
    camX: (bounds.minX + bounds.maxX) / 2,
    camY: (bounds.minY + bounds.maxY) / 2,
  };
}
