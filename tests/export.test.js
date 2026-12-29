import { describe, expect, test } from 'bun:test';
import { toSVG, renderDrawingToCanvas, solidsToSTL, meshVolume } from '../src/core/export.js';
import { createLine, createCircle, createRect } from '../src/core/geometry.js';
import { buildLocalMesh, createSolid, solidVolume } from '../src/core/solids3d.js';

describe('SVG export', () => {
  test('throws for an empty drawing', () => {
    expect(() => toSVG([])).toThrow();
    expect(() => toSVG(null)).toThrow();
  });

  test('produces a valid standalone SVG with flipped Y axis', () => {
    const svg = toSVG([createLine(0, 0, 100, 50)]);
    expect(svg.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
    expect(svg).toContain('<svg xmlns="http://www.w3.org/2000/svg"');
    expect(svg.trimEnd().endsWith('</svg>')).toBe(true);
    // bounds padded by 12: x -12..112 (124), y -12..62 -> viewBox y -62..12 (74)
    expect(svg).toContain('viewBox="-12 -62 124 74"');
    expect(svg).toContain('<line x1="0" y1="0" x2="100" y2="50"');
    expect(svg).toContain('transform="scale(1,-1)"');
    expect(svg).not.toContain('NaN');
    expect(svg).not.toContain('undefined');
  });

  test('exports lines, circles and rectangles with exact dimensions', () => {
    const objects = [
      createLine(-100, -100, 100, -50),
      createCircle(50, 50, 25),
      createRect(-60, -30, 120, 60),
    ];
    const svg = toSVG(objects);
    expect(svg).toContain('<circle cx="50" cy="50" r="25"');
    expect(svg).toContain('<rect x="-60" y="-30" width="120" height="60"');
    expect(svg).toContain('x1="-100" y1="-100" x2="100" y2="-50"');
    // bounds: x -100..100, y -100..75, padded by 12 -> x -112..112 (224), y -112..87 (199)
    expect(svg).toContain('viewBox="-112 -87 224 199"');
    expect((svg.match(/<svg /g) || []).length).toBe(1);
    expect(svg).toContain('</svg>');
  });

  test('viewBox is never zero-sized for degenerate bounds', () => {
    const svg = toSVG([createLine(0, 0, 0, 100)]);
    expect(svg).not.toContain('viewBox="0 0 0 0"');
    expect(svg).toContain('width="1400"');
  });
});

describe('PNG canvas export helper', () => {
  test('throws in a non-browser environment instead of crashing', () => {
    expect(() => renderDrawingToCanvas([createLine(0, 0, 10, 10)])).toThrow();
  });
});

describe('mesh volume helper', () => {
  test('unit cube volume is 1', () => {
    const s = createSolid('box', { x: 0, z: 0 });
    s.dims = { width: 2, height: 2, depth: 2 };
    const { vertices, triangles } = buildLocalMesh(s);
    expect(meshVolume(vertices, triangles)).toBeCloseTo(8, 9);
  });

  test('STL export covers all solids', () => {
    const s1 = createSolid('box');
    const s2 = createSolid('sphere');
    const { stl, triangleCount } = solidsToSTL([s1, s2]);
    expect(triangleCount).toBe(12 + (32 * 48 * 2 - 96));
    expect(stl.split('facet normal').length - 1).toBe(triangleCount);
    expect(solidVolume(s2)).toBeGreaterThan(0);
  });
});
