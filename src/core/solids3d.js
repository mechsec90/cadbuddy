/**
 * solids3d.js - 3D solid model, dimensions, validity, mesh generation and STL data.
 *
 * Solid shape:
 *   { id, type:'box'|'cylinder'|'sphere'|'cone'|'torus'|'plane'|'tube', name,
 *     position: { x, y, z },          // base point of the solid's center axis (mm)
 *     rotation: { x, y, z },          // degrees, applied Z then Y then X (matches three.js 'XYZ')
 *     dims: { ... },                  // type specific dimensions in mm
 *     color: '#rrggbb',               // material colour (monochrome palette)
 *     hidden: false }                 // hidden solids are not drawn, fitted or exported
 *
 * position.y raises the solid above the ground plane Y = 0. Solids grow toward +Y.
 * Units: millimetres (mm).
 */

let idCounter = 0;

export function nextSolidId(type = 'solid') {
  idCounter += 1;
  return `${type}-${Date.now().toString(36)}-${idCounter.toString(36)}`;
}

export const SOLID_SPECS = {
  box: {
    label: 'Box',
    icon: '▣',
    dims: [
      { key: 'width', label: 'Width (X)', min: 1 },
      { key: 'height', label: 'Height (Y)', min: 1 },
      { key: 'depth', label: 'Depth (Z)', min: 1 },
    ],
    defaults: { width: 60, height: 40, depth: 40 },
  },
  cylinder: {
    label: 'Cylinder',
    icon: '⬭',
    dims: [
      { key: 'radius', label: 'Radius', min: 1 },
      { key: 'height', label: 'Height (Y)', min: 1 },
    ],
    defaults: { radius: 25, height: 60 },
  },
  sphere: {
    label: 'Sphere',
    icon: '◉',
    dims: [{ key: 'radius', label: 'Radius', min: 1 }],
    defaults: { radius: 30 },
  },
  cone: {
    label: 'Cone',
    icon: '▲',
    dims: [
      { key: 'radius', label: 'Base radius', min: 1 },
      { key: 'height', label: 'Height (Y)', min: 1 },
    ],
    defaults: { radius: 25, height: 60 },
  },
  torus: {
    label: 'Torus',
    icon: '◎',
    dims: [
      { key: 'majorRadius', label: 'Major radius', min: 1 },
      { key: 'tubeRadius', label: 'Tube radius', min: 0.5 },
    ],
    defaults: { majorRadius: 40, tubeRadius: 12 },
    cross: (d) => (d.tubeRadius < d.majorRadius ? null : 'Tube radius must be smaller than the major radius.'),
  },
  plane: {
    label: 'Plate',
    icon: '▬',
    dims: [
      { key: 'width', label: 'Width (X)', min: 1 },
      { key: 'depth', label: 'Depth (Z)', min: 1 },
      { key: 'thickness', label: 'Thickness (Y)', min: 0.5 },
    ],
    defaults: { width: 100, depth: 60, thickness: 4 },
  },
  tube: {
    label: 'Tube',
    icon: '◍',
    dims: [
      { key: 'outerRadius', label: 'Outer radius', min: 1 },
      { key: 'innerRadius', label: 'Inner radius', min: 0.5 },
      { key: 'height', label: 'Height (Y)', min: 1 },
    ],
    defaults: { outerRadius: 30, innerRadius: 18, height: 60 },
    cross: (d) => (d.innerRadius < d.outerRadius ? null : 'Inner radius must be smaller than the outer radius.'),
  },
};

export const SOLID_TYPES = Object.keys(SOLID_SPECS);

/** Monochrome material presets. */
export const SOLID_PALETTE = [
  { id: 'chalk', label: 'Chalk', color: '#f2f2f2' },
  { id: 'silver', label: 'Silver', color: '#c9cdd2' },
  { id: 'steel', label: 'Steel', color: '#9aa0a6' },
  { id: 'graphite', label: 'Graphite', color: '#6b7075' },
  { id: 'charcoal', label: 'Charcoal', color: '#3d4044' },
];

export const SOLID_COLORS = {
  box: 0xe5e5e5,
  cylinder: 0xcfd3d7,
  sphere: 0xececec,
  cone: 0xb6bac0,
  torus: 0xdadde0,
  plane: 0xc2c6cb,
  tube: 0xa9aeb3,
};

export const DEFAULT_SOLID_COLOR = '#d4d7da';

function finite(n) {
  return typeof n === 'number' && Number.isFinite(n);
}

export function isValidHexColor(value) {
  return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value);
}

export function isValidSolid(s) {
  if (!s || typeof s !== 'object' || typeof s.id !== 'string') return false;
  const spec = SOLID_SPECS[s.type];
  if (!spec) return false;
  if (!s.position || !finite(s.position.x) || !finite(s.position.z)) return false;
  if (s.position.y !== undefined && !finite(s.position.y)) return false;
  if (!s.rotation || !finite(s.rotation.x) || !finite(s.rotation.y) || !finite(s.rotation.z)) return false;
  if (!s.dims) return false;
  for (const d of spec.dims) {
    const value = s.dims[d.key];
    if (!finite(value) || value <= 0) return false;
    if (d.min !== undefined && value < d.min) return false;
  }
  if (spec.cross && spec.cross(s.dims)) return false;
  return true;
}

export function sanitizeSolids(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const out = [];
  for (const s of list) {
    if (!isValidSolid(s) || seen.has(s.id)) continue;
    seen.add(s.id);
    const spec = SOLID_SPECS[s.type];
    const dims = {};
    for (const d of spec.dims) dims[d.key] = s.dims[d.key];
    out.push({
      id: s.id,
      type: s.type,
      name: typeof s.name === 'string' && s.name ? s.name : spec.label,
      position: { x: s.position.x, y: finite(s.position.y) ? s.position.y : 0, z: s.position.z },
      rotation: { x: s.rotation.x, y: s.rotation.y, z: s.rotation.z },
      dims,
      color: isValidHexColor(s.color) ? s.color.toLowerCase() : DEFAULT_SOLID_COLOR,
      hidden: s.hidden === true,
    });
  }
  return out;
}

/** Create a solid of the given type. Does not validate position. */
export function createSolid(type, { x = 0, y = 0, z = 0, name, dims, color } = {}) {
  const spec = SOLID_SPECS[type];
  if (!spec) return null;
  const finalDims = {};
  for (const d of spec.dims) {
    finalDims[d.key] = dims && finite(dims[d.key]) ? dims[d.key] : spec.defaults[d.key];
  }
  if (!finite(x) || !finite(z) || !finite(y)) return null;
  return {
    id: nextSolidId(type),
    type,
    name: name || spec.label,
    position: { x, y, z },
    rotation: { x: 0, y: 0, z: 0 },
    dims: finalDims,
    color: isValidHexColor(color) ? color.toLowerCase() : DEFAULT_SOLID_COLOR,
    hidden: false,
  };
}

/** Next free ground position so new solids do not overlap. */
export function nextSpawnPosition(solids) {
  const n = solids.length;
  const col = n % 3;
  const row = Math.floor(n / 3) % 3;
  const layer = Math.floor(n / 9);
  return { x: (col - 1) * 95 + (layer % 2) * 40, z: (row - 1) * 95 };
}

/**
 * Validate and apply a patch { name, dims, position, rotation, color, hidden }.
 * Cross-dimension rules (tube/plate radii) are enforced after the merge.
 */
export function patchSolid(solid, patch) {
  const next = structuredClone(solid);
  if (!next.position.y) next.position.y = next.position.y ?? 0;
  if (patch.name !== undefined) {
    if (typeof patch.name !== 'string' || !patch.name.trim()) return { ok: false, error: 'Name is required.' };
    next.name = patch.name.trim().slice(0, 40);
  }
  if (patch.color !== undefined) {
    if (!isValidHexColor(patch.color)) return { ok: false, error: 'Colour must be a hex value like #d4d7da.' };
    next.color = patch.color.toLowerCase();
  }
  if (patch.hidden !== undefined) next.hidden = patch.hidden === true;
  for (const group of ['position', 'rotation', 'dims']) {
    if (!patch[group]) continue;
    for (const [key, value] of Object.entries(patch[group])) {
      if (!(key in next[group])) continue;
      if (!finite(value)) return { ok: false, error: 'Value must be a finite number.' };
      next[group][key] = value;
    }
  }
  const spec = SOLID_SPECS[next.type];
  for (const d of spec.dims) {
    if (next.dims[d.key] <= 0) return { ok: false, error: `${d.label} must be greater than 0.` };
    if (d.min !== undefined && next.dims[d.key] < d.min) {
      return { ok: false, error: `${d.label} must be at least ${d.min} mm.` };
    }
  }
  if (spec.cross) {
    const err = spec.cross(next.dims);
    if (err) return { ok: false, error: err };
  }
  if (!isValidSolid(next)) return { ok: false, error: 'Solid is not valid.' };
  return { ok: true, solid: next };
}

/** Center of the solid in world space (also the rotation pivot). */
export function solidCenter(s) {
  const c = { x: s.position.x, y: (s.position.y || 0), z: s.position.z };
  if (s.type === 'box') c.y += s.dims.height / 2;
  else if (s.type === 'cylinder' || s.type === 'cone' || s.type === 'tube') c.y += s.dims.height / 2;
  else if (s.type === 'sphere') c.y += s.dims.radius;
  else if (s.type === 'torus') c.y += s.dims.tubeRadius;
  else if (s.type === 'plane') c.y += s.dims.thickness / 2;
  return c;
}

export function solidVolume(s) {
  const d = s.dims;
  if (s.type === 'box') return d.width * d.height * d.depth;
  if (s.type === 'cylinder') return Math.PI * d.radius * d.radius * d.height;
  if (s.type === 'sphere') return (4 / 3) * Math.PI * Math.pow(d.radius, 3);
  if (s.type === 'cone') return (1 / 3) * Math.PI * d.radius * d.radius * d.height;
  if (s.type === 'torus') return 2 * Math.PI * Math.PI * d.majorRadius * d.tubeRadius * d.tubeRadius;
  if (s.type === 'plane') return d.width * d.depth * d.thickness;
  if (s.type === 'tube') return Math.PI * (d.outerRadius * d.outerRadius - d.innerRadius * d.innerRadius) * d.height;
  return 0;
}

export function solidSurfaceArea(s) {
  const d = s.dims;
  if (s.type === 'box') return 2 * (d.width * d.height + d.width * d.depth + d.height * d.depth);
  if (s.type === 'cylinder') return 2 * Math.PI * d.radius * (d.radius + d.height);
  if (s.type === 'sphere') return 4 * Math.PI * d.radius * d.radius;
  if (s.type === 'cone') {
    const slant = Math.hypot(d.radius, d.height);
    return Math.PI * d.radius * (d.radius + slant);
  }
  if (s.type === 'torus') return 4 * Math.PI * Math.PI * d.majorRadius * d.tubeRadius;
  if (s.type === 'plane') return 2 * (d.width * d.depth + d.width * d.thickness + d.depth * d.thickness);
  if (s.type === 'tube') {
    return 2 * Math.PI * (d.outerRadius + d.innerRadius) * d.height + 2 * Math.PI * (d.outerRadius ** 2 - d.innerRadius ** 2);
  }
  return 0;
}

/** Local half-size box used for an approximate world bounding box. */
function localHalfExtents(s) {
  const d = s.dims;
  if (s.type === 'box') return { x: d.width / 2, y: d.height / 2, z: d.depth / 2 };
  if (s.type === 'cylinder' || s.type === 'cone') return { x: d.radius, y: d.height / 2, z: d.radius };
  if (s.type === 'tube') return { x: d.outerRadius, y: d.height / 2, z: d.outerRadius };
  if (s.type === 'torus') {
    const r = d.majorRadius + d.tubeRadius;
    return { x: r, y: d.tubeRadius, z: r };
  }
  if (s.type === 'plane') return { x: d.width / 2, y: d.thickness / 2, z: d.depth / 2 };
  return { x: d.radius, y: d.radius, z: d.radius };
}

export function degToRad(deg) {
  return (deg * Math.PI) / 180;
}

/** Rotate a local vector by Euler XYZ degrees (Z first, then Y, then X). */
export function rotateVector(v, rot) {
  const rx = degToRad(rot.x || 0);
  const ry = degToRad(rot.y || 0);
  const rz = degToRad(rot.z || 0);
  // Z
  let x = v.x * Math.cos(rz) - v.y * Math.sin(rz);
  let y = v.x * Math.sin(rz) + v.y * Math.cos(rz);
  let z = v.z;
  // Y
  const x1 = x * Math.cos(ry) + z * Math.sin(ry);
  const z1 = -x * Math.sin(ry) + z * Math.cos(ry);
  // X
  const y2 = y * Math.cos(rx) - z1 * Math.sin(rx);
  const z2 = y * Math.sin(rx) + z1 * Math.cos(rx);
  return { x: x1, y: y2, z: z2 };
}

/** Approximate world-space bounding box (exact for unrotated solids). */
export function solidBounds(s) {
  if (s.rotation.x === 0 && s.rotation.y === 0 && s.rotation.z === 0) {
    const h = localHalfExtents(s);
    const c = solidCenter(s);
    return {
      minX: c.x - h.x,
      minY: c.y - h.y,
      maxX: c.x + h.x,
      maxY: c.y + h.y,
      minZ: c.z - h.z,
      maxZ: c.z + h.z,
    };
  }
  const h = localHalfExtents(s);
  const c = solidCenter(s);
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
    const p = rotateVector({ x: sx * h.x, y: sy * h.y, z: sz * h.z }, s.rotation);
    minX = Math.min(minX, c.x + p.x); maxX = Math.max(maxX, c.x + p.x);
    minY = Math.min(minY, c.y + p.y); maxY = Math.max(maxY, c.y + p.y);
    minZ = Math.min(minZ, c.z + p.z); maxZ = Math.max(maxZ, c.z + p.z);
  }
  return { minX, minY, maxX, maxY, minZ, maxZ };
}

/* ------------------------------------------------------------------ */
/* Mesh generation (local coordinates, centered at the origin)         */
/* ------------------------------------------------------------------ */

function quad(tris, a, b, c, d) {
  tris.push([a, b, c], [a, c, d]);
}

function pushLocalBox(hx, hy, hz) {
  const verts = [];
  const tris = [];
  const add = (x, y, z) => verts.push({ x, y, z }) - 1;
  // Each face lists 4 corners counter-clockwise seen from outside.
  const faces = [
    [[hx, -hy, -hz], [hx, hy, -hz], [hx, hy, hz], [hx, -hy, hz]], // +X
    [[-hx, -hy, -hz], [-hx, -hy, hz], [-hx, hy, hz], [-hx, hy, -hz]], // -X
    [[-hx, hy, -hz], [-hx, hy, hz], [hx, hy, hz], [hx, hy, -hz]], // +Y
    [[-hx, -hy, -hz], [hx, -hy, -hz], [hx, -hy, hz], [-hx, -hy, hz]], // -Y
    [[-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz]], // +Z
    [[-hx, -hy, -hz], [-hx, hy, -hz], [hx, hy, -hz], [hx, -hy, -hz]], // -Z
  ];
  for (const f of faces) {
    const idx = f.map((p) => add(p[0], p[1], p[2]));
    quad(tris, idx[0], idx[1], idx[2], idx[3]);
  }
  return { vertices: verts, triangles: tris };
}

function pushLocalCylinder(r, h, segments = 32) {
  const verts = [];
  const tris = [];
  const y0 = -h / 2;
  const y1 = h / 2;
  const bottomCenter = verts.push({ x: 0, y: y0, z: 0 }) - 1;
  const topCenter = verts.push({ x: 0, y: y1, z: 0 }) - 1;
  const ringB = [];
  const ringT = [];
  for (let i = 0; i < segments; i += 1) {
    const t = (2 * Math.PI * i) / segments;
    const x = r * Math.cos(t);
    const z = r * Math.sin(t);
    ringB.push(verts.push({ x, y: y0, z }) - 1);
    ringT.push(verts.push({ x, y: y1, z }) - 1);
  }
  for (let i = 0; i < segments; i += 1) {
    const j = (i + 1) % segments;
    quad(tris, ringB[i], ringT[i], ringT[j], ringB[j]);
    tris.push([topCenter, ringT[j], ringT[i]]);
    tris.push([bottomCenter, ringB[i], ringB[j]]);
  }
  return { vertices: verts, triangles: tris };
}

function pushLocalCone(r, h, segments = 32) {
  const verts = [];
  const tris = [];
  const y0 = -h / 2;
  const apex = verts.push({ x: 0, y: h / 2, z: 0 }) - 1;
  const baseCenter = verts.push({ x: 0, y: y0, z: 0 }) - 1;
  const ring = [];
  for (let i = 0; i < segments; i += 1) {
    const t = (2 * Math.PI * i) / segments;
    ring.push(verts.push({ x: r * Math.cos(t), y: y0, z: r * Math.sin(t) }) - 1);
  }
  for (let i = 0; i < segments; i += 1) {
    const j = (i + 1) % segments;
    tris.push([apex, ring[j], ring[i]]);
    tris.push([baseCenter, ring[i], ring[j]]);
  }
  return { vertices: verts, triangles: tris };
}

function pushLocalSphere(r, stacks = 32, slices = 48) {
  const verts = [];
  const tris = [];
  const point = (phi, theta) => {
    const cp = Math.cos(phi);
    return { x: r * cp * Math.cos(theta), y: r * Math.sin(phi), z: r * cp * Math.sin(theta) };
  };
  for (let i = 0; i <= stacks; i += 1) {
    const phi = -Math.PI / 2 + (Math.PI * i) / stacks;
    for (let j = 0; j < slices; j += 1) {
      const theta = (2 * Math.PI * j) / slices;
      verts.push(point(phi, theta));
    }
  }
  const at = (i, j) => i * slices + (j % slices);
  for (let i = 0; i < stacks; i += 1) {
    for (let j = 0; j < slices; j += 1) {
      const p00 = at(i, j);
      const p10 = at(i + 1, j);
      const p11 = at(i + 1, j + 1);
      const p01 = at(i, j + 1);
      tris.push([p00, p10, p11], [p00, p11, p01]);
    }
  }
  return { vertices: verts, triangles: tris };
}

function pushLocalTube(outerR, innerR, h, segments = 40) {
  const verts = [];
  const tris = [];
  const y0 = -h / 2;
  const y1 = h / 2;
  const outerB = [];
  const outerT = [];
  const innerB = [];
  const innerT = [];
  for (let i = 0; i < segments; i += 1) {
    const t = (2 * Math.PI * i) / segments;
    const cx = Math.cos(t);
    const sz = Math.sin(t);
    outerB.push(verts.push({ x: outerR * cx, y: y0, z: outerR * sz }) - 1);
    outerT.push(verts.push({ x: outerR * cx, y: y1, z: outerR * sz }) - 1);
    innerB.push(verts.push({ x: innerR * cx, y: y0, z: innerR * sz }) - 1);
    innerT.push(verts.push({ x: innerR * cx, y: y1, z: innerR * sz }) - 1);
  }
  for (let i = 0; i < segments; i += 1) {
    const j = (i + 1) % segments;
    // outer wall (outward), inner wall (inward)
    quad(tris, outerB[i], outerT[i], outerT[j], outerB[j]);
    quad(tris, innerB[j], innerT[j], innerT[i], innerB[i]);
    // top and bottom rings
    quad(tris, outerT[i], innerT[i], innerT[j], outerT[j]);
    quad(tris, outerB[j], innerB[j], innerB[i], outerB[i]);
  }
  return { vertices: verts, triangles: tris };
}

function pushLocalTorus(majorR, tubeR, radialSegments = 48, tubularSegments = 24) {
  const verts = [];
  const tris = [];
  for (let i = 0; i <= radialSegments; i += 1) {
    const u = (2 * Math.PI * i) / radialSegments;
    for (let j = 0; j <= tubularSegments; j += 1) {
      const v = (2 * Math.PI * j) / tubularSegments;
      const r = majorR + tubeR * Math.cos(v);
      verts.push({ x: r * Math.cos(u), y: tubeR * Math.sin(v), z: r * Math.sin(u) });
    }
  }
  const at = (i, j) => i * (tubularSegments + 1) + j;
  for (let i = 0; i < radialSegments; i += 1) {
    for (let j = 0; j < tubularSegments; j += 1) {
      const a = at(i, j);
      const b = at(i + 1, j);
      const c = at(i + 1, j + 1);
      const d = at(i, j + 1);
      tris.push([a, c, b], [a, d, c]);
    }
  }
  return { vertices: verts, triangles: tris };
}

/** Local mesh (centered at origin, not rotated/translated). */
export function buildLocalMesh(s) {
  const d = s.dims;
  if (s.type === 'box') return pushLocalBox(d.width / 2, d.height / 2, d.depth / 2);
  if (s.type === 'cylinder') return pushLocalCylinder(d.radius, d.height);
  if (s.type === 'cone') return pushLocalCone(d.radius, d.height);
  if (s.type === 'sphere') return pushLocalSphere(d.radius);
  if (s.type === 'torus') return pushLocalTorus(d.majorRadius, d.tubeRadius);
  if (s.type === 'plane') return pushLocalBox(d.width / 2, d.thickness / 2, d.depth / 2);
  if (s.type === 'tube') return pushLocalTube(d.outerRadius, d.innerRadius, d.height);
  return { vertices: [], triangles: [] };
}

/** World-space mesh: rotation about the solid center, then translation. */
export function buildSolidMesh(s) {
  const local = buildLocalMesh(s);
  const center = solidCenter(s);
  const vertices = local.vertices.map((v) => {
    const r = rotateVector(v, s.rotation);
    return { x: r.x + center.x, y: r.y + center.y, z: r.z + center.z };
  });
  return { vertices, triangles: local.triangles };
}

/** World-space triangle list [{a,b,c}, ...] with zero-area triangles removed. */
export function solidTriangles(s) {
  const { vertices, triangles } = buildSolidMesh(s);
  const out = [];
  for (const [i, j, k] of triangles) {
    const a = vertices[i];
    const b = vertices[j];
    const c = vertices[k];
    if (!a || !b || !c) continue;
    const ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z;
    const vx = c.x - a.x, vy = c.y - a.y, vz = c.z - a.z;
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    if (Math.hypot(nx, ny, nz) < 1e-10) continue;
    out.push({ a, b, c });
  }
  return out;
}
