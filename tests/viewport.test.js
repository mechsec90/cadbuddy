import { describe, expect, test } from 'bun:test';
import {
  createViewport,
  worldToScreen,
  screenToWorld,
  zoomAt,
  panByScreen,
  resizeViewport,
  gridStepForScale,
  snapToStep,
  snapPoint,
  fitBounds,
} from '../src/core/viewport.js';

const TEST_POINTS = [
  [0, 0],
  [50, 30],
  [-50, 30],
  [100, -50],
  [-100, -100],
];

describe('viewport transforms', () => {
  test('worldToScreen and screenToWorld are inverse within floating point precision', () => {
    const vps = [
      createViewport(),
      createViewport({ width: 1024, height: 768, scale: 2.7, camX: 13.5, camY: -7.25 }),
      createViewport({ width: 360, height: 640, scale: 0.4, camX: -200, camY: 330 }),
      createViewport({ width: 1280, height: 720, scale: 40, camX: 500, camY: 500 }),
    ];
    for (const vp of vps) {
      for (const [x, y] of TEST_POINTS) {
        const s = worldToScreen(vp, x, y);
        const w = screenToWorld(vp, s.x, s.y);
        expect(Math.abs(w.x - x)).toBeLessThan(1e-9);
        expect(Math.abs(w.y - y)).toBeLessThan(1e-9);
        const s2 = worldToScreen(vp, w.x, w.y);
        expect(Math.abs(s2.x - s.x)).toBeLessThan(1e-9);
        expect(Math.abs(s2.y - s.y)).toBeLessThan(1e-9);
      }
    }
  });

  test('positive X is right and positive Y is up', () => {
    const vp = createViewport({ width: 800, height: 600, scale: 3 });
    const origin = worldToScreen(vp, 0, 0);
    const right = worldToScreen(vp, 50, 0);
    const up = worldToScreen(vp, 0, 50);
    expect(origin.x).toBe(400);
    expect(origin.y).toBe(300);
    expect(right.x).toBeGreaterThan(origin.x);
    expect(right.y).toBeCloseTo(origin.y, 10);
    expect(up.x).toBeCloseTo(origin.x, 10);
    expect(up.y).toBeLessThan(origin.y);
  });

  test('one world unit always maps to `scale` pixels', () => {
    const vp = createViewport({ width: 500, height: 400, scale: 4, camX: 17, camY: -9 });
    const a = worldToScreen(vp, 10, 20);
    const b = worldToScreen(vp, 11, 20);
    const c = worldToScreen(vp, 10, 21);
    expect(Math.abs(b.x - a.x)).toBeCloseTo(4, 10);
    expect(Math.abs(c.y - a.y)).toBeCloseTo(4, 10);
  });

  test('zooming around a point keeps that world point under the cursor', () => {
    let vp = createViewport({ width: 900, height: 600, scale: 3, camX: 12, camY: -8 });
    const cursor = { x: 250, y: 420 };
    const before = screenToWorld(vp, cursor.x, cursor.y);
    vp = zoomAt(vp, cursor.x, cursor.y, 2.5);
    const after = screenToWorld(vp, cursor.x, cursor.y);
    expect(after.x).toBeCloseTo(before.x, 9);
    expect(after.y).toBeCloseTo(before.y, 9);
    // screen distance between two fixed world points scales with zoom
    const s1a = worldToScreen(vp, 0, 0);
    const s1b = worldToScreen(vp, 10, 0);
    expect(s1b.x - s1a.x).toBeCloseTo(10 * 7.5, 9);
    // stored world geometry is untouched (pure function)
    expect(before).not.toBe(after);
  });

  test('zoom is clamped and invalid factors do nothing', () => {
    const vp = createViewport({ scale: 3 });
    expect(zoomAt(vp, 100, 100, 0).scale).toBe(3);
    expect(zoomAt(vp, 100, 100, -2).scale).toBe(3);
    expect(zoomAt(vp, 100, 100, NaN).scale).toBe(3);
    expect(zoomAt(createViewport({ scale: 5000 }), 0, 0, 10).scale).toBe(5000);
    expect(zoomAt(createViewport({ scale: 0.05 }), 0, 0, 0.01).scale).toBe(0.05);
  });

  test('panning moves the view but not world coordinates', () => {
    const vp = createViewport({ width: 800, height: 600, scale: 4, camX: 5, camY: 10 });
    const panned = panByScreen(vp, 40, -20);
    expect(panned.scale).toBe(vp.scale);
    expect(panned.camX).toBeCloseTo(5 - 10, 10);
    expect(panned.camY).toBeCloseTo(10 - 5, 10);
    const s0 = worldToScreen(vp, 50, 30);
    const s1 = worldToScreen(panned, 50, 30);
    expect(s1.x - s0.x).toBeCloseTo(40, 9);
    expect(s1.y - s0.y).toBeCloseTo(-20, 9);
    // a world point still maps to the same world point after the screen shift
    const w = screenToWorld(panned, s1.x, s1.y);
    expect(w.x).toBeCloseTo(50, 9);
    expect(w.y).toBeCloseTo(30, 9);
  });

  test('resize changes only the canvas size', () => {
    const vp = createViewport({ width: 800, height: 600, scale: 3.5, camX: 20, camY: -15 });
    const resized = resizeViewport(vp, 1200, 400);
    expect(resized.width).toBe(1200);
    expect(resized.height).toBe(400);
    expect(resized.scale).toBe(vp.scale);
    expect(resized.camX).toBe(vp.camX);
    expect(resized.camY).toBe(vp.camY);
    // the world point at the center stays the same
    const center = screenToWorld(resized, 600, 200);
    expect(center.x).toBeCloseTo(20, 10);
    expect(center.y).toBeCloseTo(-15, 10);
  });

  test('grid steps are nice world units (1, 2, 5 x 10^n) and at least minPx on screen', () => {
    const seen = new Set();
    for (const scale of [0.05, 0.2, 0.9, 1.7, 3, 4.9, 8, 15, 42, 130, 700, 5000]) {
      const step = gridStepForScale(scale, 18);
      const mantissa = step / Math.pow(10, Math.floor(Math.log10(step) + 1e-12));
      expect([1, 2, 5].some((m) => Math.abs(mantissa - m) < 1e-9)).toBe(true);
      expect(step * scale).toBeGreaterThanOrEqual(18 - 1e-9);
      seen.add(step);
    }
    expect(seen.size).toBeGreaterThan(5);
    expect(gridStepForScale(0, 18)).toBe(1);
    expect(gridStepForScale(NaN, 18)).toBe(1);
  });

  test('snapToStep snaps in world units and never returns -0', () => {
    expect(snapToStep(13, 10)).toBe(10);
    expect(snapToStep(16, 10)).toBe(20);
    expect(snapToStep(-13, 10)).toBe(-10);
    expect(snapToStep(-16, 10)).toBe(-20);
    expect(snapToStep(25, 5)).toBe(25);
    expect(snapToStep(2.6, 0.5)).toBe(2.5);
    expect(snapToStep(-0.2, 1)).toBe(0);
    expect(Object.is(snapToStep(-0.2, 1), 0)).toBe(true);
    expect(snapToStep(5, 0)).toBe(5);
    expect(snapPoint({ x: 12, y: -8 }, 5)).toEqual({ x: 10, y: -10 });
  });

  test('fitBounds centers and fits the geometry', () => {
    const vp = createViewport({ width: 800, height: 600 });
    const bounds = { minX: -100, minY: -100, maxX: 100, maxY: 50 };
    const fitted = fitBounds(vp, bounds, 50);
    expect(fitted.camX).toBe(0);
    expect(fitted.camY).toBe(-25);
    // all four corners of the bounds map inside the canvas
    for (const [x, y] of [[-100, -100], [100, 50], [100, -100], [-100, 50]]) {
      const s = worldToScreen(fitted, x, y);
      expect(s.x).toBeGreaterThanOrEqual(49);
      expect(s.x).toBeLessThanOrEqual(751);
      expect(s.y).toBeGreaterThanOrEqual(49);
      expect(s.y).toBeLessThanOrEqual(551);
    }
    const empty = fitBounds(vp, null);
    expect(empty.camX).toBe(0);
    expect(empty.camY).toBe(0);
  });
});
