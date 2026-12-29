import { describe, expect, test } from 'bun:test';
import {
  SOLID_SPECS,
  SOLID_COLORS,
  createSolid,
  isValidSolid,
  sanitizeSolids,
  patchSolid,
  solidCenter,
  solidVolume,
  solidSurfaceArea,
  solidBounds,
  buildSolidMesh,
  buildLocalMesh,
  solidTriangles,
  rotateVector,
  nextSpawnPosition,
} from '../src/core/solids3d.js';
import { meshVolume, solidsToSTL } from '../src/core/export.js';

const TYPES = ['box', 'cylinder', 'sphere', 'cone'];

describe('3D solid model', () => {
  test('createSolid builds valid defaults for every type', () => {
    for (const type of TYPES) {
      const s = createSolid(type, { x: 10, z: -20 });
      expect(s.type).toBe(type);
      expect(s.position).toEqual({ x: 10, y: 0, z: -20 });
      expect(s.rotation).toEqual({ x: 0, y: 0, z: 0 });
      for (const d of SOLID_SPECS[type].dims) {
        expect(s.dims[d.key]).toBe(SOLID_SPECS[type].defaults[d.key]);
        expect(s.dims[d.key]).toBeGreaterThan(0);
      }
      expect(isValidSolid(s)).toBe(true);
    }
    expect(createSolid('pyramid')).toBeNull();
    expect(createSolid('box', { x: NaN, z: 0 })).toBeNull();
  });

  test('default dimensions match the documented values', () => {
    expect(createSolid('box').dims).toEqual({ width: 60, height: 40, depth: 40 });
    expect(createSolid('cylinder').dims).toEqual({ radius: 25, height: 60 });
    expect(createSolid('sphere').dims).toEqual({ radius: 30 });
    expect(createSolid('cone').dims).toEqual({ radius: 25, height: 60 });
  });

  test('solidCenter places solids on the ground plane Y=0', () => {
    const box = createSolid('box', { x: 5, z: 7 });
    expect(solidCenter(box)).toEqual({ x: 5, y: 20, z: 7 });
    const cyl = createSolid('cylinder');
    expect(solidCenter(cyl)).toEqual({ x: 0, y: 30, z: 0 });
    const sphere = createSolid('sphere');
    expect(solidCenter(sphere)).toEqual({ x: 0, y: 30, z: 0 });
    const cone = createSolid('cone');
    expect(solidCenter(cone)).toEqual({ x: 0, y: 30, z: 0 });
  });

  test('volume and surface area formulas', () => {
    expect(solidVolume(createSolid('box'))).toBe(60 * 40 * 40);
    expect(solidVolume(createSolid('cylinder'))).toBeCloseTo(Math.PI * 25 * 25 * 60, 9);
    expect(solidVolume(createSolid('sphere'))).toBeCloseTo((4 / 3) * Math.PI * 30 ** 3, 9);
    expect(solidVolume(createSolid('cone'))).toBeCloseTo((1 / 3) * Math.PI * 25 * 25 * 60, 9);
    expect(solidSurfaceArea(createSolid('box'))).toBe(2 * (60 * 40 + 60 * 40 + 40 * 40));
    expect(solidSurfaceArea(createSolid('cylinder'))).toBeCloseTo(2 * Math.PI * 25 * (25 + 60), 9);
    expect(solidSurfaceArea(createSolid('sphere'))).toBeCloseTo(4 * Math.PI * 900, 9);
    expect(solidSurfaceArea(createSolid('cone'))).toBeCloseTo(Math.PI * 25 * (25 + Math.hypot(25, 60)), 9);
  });

  test('solidBounds sits on the ground for unrotated solids', () => {
    const box = createSolid('box', { x: 10, z: 20 });
    expect(solidBounds(box)).toEqual({ minX: -20, maxX: 40, minY: 0, maxY: 40, minZ: 0, maxZ: 40 });
    const sphere = createSolid('sphere', { x: 0, z: 0 });
    expect(solidBounds(sphere)).toEqual({ minX: -30, maxX: 30, minY: 0, maxY: 60, minZ: -30, maxZ: 30 });
    const cyl = createSolid('cylinder', { x: 0, z: 0 });
    expect(solidBounds(cyl)).toMatchObject({ minX: -25, maxX: 25, minY: 0, maxY: 60, minZ: -25, maxZ: 25 });
  });

  test('solidBounds of a rotated box contains all rotated corners', () => {
    const box = { ...createSolid('box', { x: 0, z: 0 }), rotation: { x: 0, y: 90, z: 0 } };
    const b = solidBounds(box);
    // 90 deg around Y swaps width (60) and depth (40)
    expect(b.maxX - b.minX).toBeCloseTo(40, 9);
    expect(b.maxZ - b.minZ).toBeCloseTo(60, 9);
    expect(b.minY).toBeCloseTo(0, 9);
    expect(b.maxY).toBeCloseTo(40, 9);
  });
});

describe('dimension updates (patchSolid)', () => {
  test('updates dimensions, position and rotation', () => {
    const box = createSolid('box');
    const res = patchSolid(box, { dims: { width: 120, height: 10, depth: 80 } });
    expect(res.ok).toBe(true);
    expect(res.solid.dims).toEqual({ width: 120, height: 10, depth: 80 });
    expect(box.dims.width).toBe(60); // original untouched
    expect(solidVolume(res.solid)).toBe(120 * 10 * 80);

    const res2 = patchSolid(box, { position: { x: 12.5, z: -30 }, rotation: { y: 45 } });
    expect(res2.ok).toBe(true);
    expect(res2.solid.position).toEqual({ x: 12.5, y: 0, z: -30 });
    expect(res2.solid.rotation).toEqual({ x: 0, y: 45, z: 0 });
  });

  test('rejects zero, negative, non-finite and unknown-field values safely', () => {
    const cyl = createSolid('cylinder');
    for (const bad of [0, -10, NaN, Infinity, -Infinity]) {
      const res = patchSolid(cyl, { dims: { radius: bad } });
      expect(res.ok).toBe(false);
      expect(res.error.length).toBeGreaterThan(3);
      expect(patchSolid(cyl, { dims: { height: bad } }).ok).toBe(false);
    }
    expect(patchSolid(cyl, { position: { x: NaN } }).ok).toBe(false);
    expect(patchSolid(cyl, { rotation: { y: Infinity } }).ok).toBe(false);
    expect(patchSolid(cyl, { dims: { nope: 5 } }).ok).toBe(true); // unknown key ignored
    expect(patchSolid(cyl, { name: '   ' }).ok).toBe(false);
    expect(patchSolid(cyl, { name: 'Pillar' }).solid.name).toBe('Pillar');
  });

  test('radius change updates volume and area', () => {
    const s = createSolid('cylinder');
    const r = patchSolid(s, { dims: { radius: 50 } }).solid;
    expect(solidVolume(r)).toBeCloseTo(Math.PI * 2500 * 60, 9);
    expect(solidVolume(r)).toBeGreaterThan(solidVolume(s));
  });
});

describe('mesh generation and STL data', () => {
  test('meshes are closed with outward winding (mesh volume matches formula volume)', () => {
    for (const type of TYPES) {
      const s = createSolid(type, { x: 0, z: 0 });
      const { vertices, triangles } = buildSolidMesh(s);
      expect(triangles.length).toBeGreaterThan(10);
      const vol = meshVolume(vertices, triangles);
      // Curved meshes are inscribed polyhedra, so allow a small relative error.
      const rel = Math.abs(vol - solidVolume(s)) / solidVolume(s);
      expect(rel).toBeLessThan(type === 'box' ? 1e-9 : 0.01);
    }
  });

  test('mesh volume is unchanged by translation and rotation', () => {
    for (const type of TYPES) {
      const base = createSolid(type);
      const moved = patchSolid(base, { position: { x: 40, z: -25 }, rotation: { x: 20, y: 35, z: 10 } }).solid;
      const a = buildSolidMesh(base);
      const b = buildSolidMesh(moved);
      const v0 = meshVolume(a.vertices, a.triangles);
      const v1 = meshVolume(b.vertices, b.triangles);
      expect(Math.abs(v1 - v0) / v0).toBeLessThan(1e-9);
    }
  });

  test('box has 12 triangles and 24 vertices; sphere has no degenerate triangles in solidTriangles', () => {
    const box = buildLocalMesh(createSolid('box'));
    expect(box.triangles.length).toBe(12);
    expect(box.vertices.length).toBe(24);
    const sphereMesh = buildLocalMesh(createSolid('sphere'));
    expect(sphereMesh.triangles.length).toBe(32 * 48 * 2);
    const tris = solidTriangles(createSolid('sphere'));
    expect(tris.length).toBe(32 * 48 * 2 - 48 * 2); // pole degenerates removed
    for (const t of tris) expect(t.a && t.b && t.c).toBeTruthy();
  });

  test('solidTriangles applies position offset to world coordinates', () => {
    const s = createSolid('box', { x: 100, z: -50 });
    const tris = solidTriangles(s);
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const { a, b, c } of tris) {
      for (const p of [a, b, c]) {
        minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
        minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
        minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z);
      }
    }
    expect(minX).toBeCloseTo(70, 9);
    expect(maxX).toBeCloseTo(130, 9);
    expect(minY).toBeCloseTo(0, 9);
    expect(maxY).toBeCloseTo(40, 9);
    expect(minZ).toBeCloseTo(-70, 9);
    expect(maxZ).toBeCloseTo(-30, 9);
  });

  test('rotateVector applies Z, then Y, then X', () => {
    const r = rotateVector({ x: 1, y: 0, z: 0 }, { x: 0, y: 90, z: 0 });
    expect(r.x).toBeCloseTo(0, 9);
    expect(r.z).toBeCloseTo(-1, 9);
    const r2 = rotateVector({ x: 1, y: 0, z: 0 }, { x: 0, y: 0, z: 90 });
    expect(r2.x).toBeCloseTo(0, 9);
    expect(r2.y).toBeCloseTo(1, 9);
  });

  test('STL export is well formed and contains every solid', () => {
    const box = createSolid('box', { x: 0, z: 0 });
    const cyl = createSolid('cylinder', { x: 100, z: 0 });
    const { stl, triangleCount } = solidsToSTL([box, cyl]);
    expect(stl.startsWith('solid cadbuddy')).toBe(true);
    expect(stl.trimEnd().endsWith('endsolid cadbuddy')).toBe(true);
    const facets = stl.match(/facet normal/g) || [];
    expect(facets.length).toBe(triangleCount);
    expect(triangleCount).toBe(solidTriangles(box).length + solidTriangles(cyl).length);
    expect((stl.match(/vertex /g) || []).length).toBe(triangleCount * 3);
    expect(stl).not.toContain('NaN');
    expect(solidsToSTL([box]).stl).not.toContain('undefined');

    // Parse STL back and check the volume of each closed shell.
    const facetBlocks = stl.split('facet normal').slice(1);
    const parseSolid = (text) => {
      const nums = [];
      for (const line of text.split('\n')) {
        const m = line.trim().match(/^vertex\s+(\S+)\s+(\S+)\s+(\S+)$/);
        if (m) nums.push({ x: Number(m[1]), y: Number(m[2]), z: Number(m[3]) });
      }
      const vs = [];
      const ts = [];
      for (let i = 0; i < nums.length; i += 3) {
        const a = vs.push(nums[i]) - 1;
        const b = vs.push(nums[i + 1]) - 1;
        const c = vs.push(nums[i + 2]) - 1;
        ts.push([a, b, c]);
      }
      return meshVolume(vs, ts);
    };
    expect(parseSolid(facetBlocks.slice(0, solidTriangles(box).length).map((b) => 'facet normal' + b).join('\n'))).toBeCloseTo(solidVolume(box), 2);
  });

  test('empty STL input throws', () => {
    expect(() => solidsToSTL([])).toThrow();
    expect(() => solidsToSTL(null)).toThrow();
  });

  test('colors exist for each type', () => {
    for (const type of TYPES) expect(typeof SOLID_COLORS[type]).toBe('number');
  });
});

describe('new primitives: torus, plate, tube', () => {
  test('defaults, volumes and surface areas', () => {
    const t = createSolid('torus');
    expect(t.dims).toEqual({ majorRadius: 40, tubeRadius: 12 });
    expect(solidVolume(t)).toBeCloseTo(2 * Math.PI * Math.PI * 40 * 12 * 12, 9);
    expect(solidSurfaceArea(t)).toBeCloseTo(4 * Math.PI * Math.PI * 40 * 12, 9);

    const p = createSolid('plane');
    expect(p.dims).toEqual({ width: 100, depth: 60, thickness: 4 });
    expect(solidVolume(p)).toBe(100 * 60 * 4);
    expect(solidSurfaceArea(p)).toBe(2 * (100 * 60 + 100 * 4 + 60 * 4));

    const u = createSolid('tube');
    expect(u.dims).toEqual({ outerRadius: 30, innerRadius: 18, height: 60 });
    expect(solidVolume(u)).toBeCloseTo(Math.PI * (900 - 324) * 60, 9);
    expect(solidSurfaceArea(u)).toBeCloseTo(2 * Math.PI * 48 * 60 + 2 * Math.PI * (900 - 324), 9);
    for (const s of [t, p, u]) expect(isValidSolid(s)).toBe(true);
  });

  test('meshes are closed and match formula volume', () => {
    for (const type of ['torus', 'plane', 'tube']) {
      const s = createSolid(type);
      const { vertices, triangles } = buildSolidMesh(s);
      const rel = Math.abs(meshVolume(vertices, triangles) - solidVolume(s)) / solidVolume(s);
      expect(rel).toBeLessThan(0.02);
    }
  });

  test('cross-dimension rules are enforced', () => {
    expect(createSolid('torus')).not.toBeNull();
    const t = createSolid('torus');
    expect(patchSolid(t, { dims: { tubeRadius: 50 } }).ok).toBe(false);
    expect(patchSolid(t, { dims: { tubeRadius: 10 } }).ok).toBe(true);
    const u = createSolid('tube');
    expect(patchSolid(u, { dims: { innerRadius: 40 } }).ok).toBe(false);
    expect(patchSolid(u, { dims: { innerRadius: 10 } }).ok).toBe(true);
    expect(patchSolid(createSolid('plane'), { dims: { thickness: 0 } }).ok).toBe(false);
    expect(sanitizeSolids([{ ...createSolid('torus'), dims: { majorRadius: 10, tubeRadius: 20 } }])).toEqual([]);
  });

  test('position.y raises a solid and color/hidden survive sanitize', () => {
    const raised = createSolid('box', { x: 0, y: 25, z: 0 });
    expect(solidBounds(raised).minY).toBe(25);
    const colored = patchSolid(raised, { color: '#3D4044', hidden: true }).solid;
    expect(colored.color).toBe('#3d4044');
    const clean = sanitizeSolids([colored]);
    expect(clean).toHaveLength(1);
    expect(clean[0].hidden).toBe(true);
    expect(clean[0].color).toBe('#3d4044');
    expect(sanitizeSolids([{ ...colored, color: 'red' }])[0].color).toBe('#d4d7da');
    expect(patchSolid(raised, { color: 'red' }).ok).toBe(false);
    expect(patchSolid(raised, { position: { y: Infinity } }).ok).toBe(false);
  });

  test('STL export skips hidden solids', () => {
    const visible = createSolid('box');
    const hidden = { ...createSolid('box'), hidden: true };
    const all = solidsToSTL([visible, hidden]);
    expect(all.triangleCount).toBe(solidTriangles(visible).length);
    expect(() => solidsToSTL([hidden])).toThrow();
  });
});

describe('sanitize and placement', () => {
  test('drops invalid solids and duplicates', () => {
    const good = createSolid('box');
    const dup = { ...good };
    const bad = { ...good, id: 'bad', dims: { width: -1, height: 10, depth: 10 } };
    const bad2 = { ...good, id: 'bad2', position: { x: NaN, z: 0 } };
    const out = sanitizeSolids([good, dup, bad, bad2, null, 'x']);
    expect(out).toHaveLength(1);
    expect(out[0].id).toBe(good.id);
    expect(sanitizeSolids('nope')).toEqual([]);
  });

  test('nextSpawnPosition gives different spots', () => {
    const solids = [];
    const spots = new Set();
    for (let i = 0; i < 6; i += 1) {
      const p = nextSpawnPosition(solids);
      spots.add(`${p.x},${p.z}`);
      solids.push(createSolid('box', p));
    }
    expect(spots.size).toBe(6);
    expect(nextSpawnPosition([])).toEqual({ x: -95, z: -95 });
  });
});
