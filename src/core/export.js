/**
 * export.js - SVG, PNG and STL export helpers.
 * SVG and STL are pure string builders (tested). PNG uses the browser canvas.
 */

import { boundsOf } from './geometry.js';
import { solidTriangles } from './solids3d.js';

function f(n) {
  if (!Number.isFinite(n)) return '0';
  const s = n.toFixed(3).replace(/\.?0+$/, '');
  return s === '-0' ? '0' : s;
}

function niceStep(raw) {
  const exp = Math.floor(Math.log10(Math.max(raw, 1e-9)));
  const base = Math.pow(10, exp);
  for (const m of [1, 2, 5]) if (m * base >= raw) return m * base;
  return 10 * base;
}

/**
 * Build a standalone SVG string of the 2D drawing (world +Y up -> SVG +Y down
 * via a flip group, so geometry keeps its exact dimensions and orientation).
 */
export function toSVG(objects) {
  if (!Array.isArray(objects) || objects.length === 0) {
    throw new Error('There is nothing to export. Draw an object first.');
  }
  const pad = 12;
  const b = boundsOf(objects, pad);
  const w = Math.max(b.maxX - b.minX, 1);
  const h = Math.max(b.maxY - b.minY, 1);
  const widthPx = 1400;
  const heightPx = Math.round((widthPx * h) / w);
  const sw = Math.max(w, h) / 300;

  const lines = [];
  lines.push('<?xml version="1.0" encoding="UTF-8"?>');
  lines.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${widthPx}" height="${heightPx}" viewBox="${f(b.minX)} ${f(-b.maxY)} ${f(w)} ${f(h)}">`
  );
  lines.push('  <title>CADBuddy 2D Drawing</title>');
  lines.push(`  <rect x="${f(b.minX)}" y="${f(-b.maxY)}" width="${f(w)}" height="${f(h)}" fill="#0b0b0b"/>`);

  // grid
  const step = niceStep(Math.max(w, h) / 14);
  lines.push('  <g id="grid" stroke="#1e1e1e" stroke-width="' + f(sw * 0.5) + '">');
  for (let x = Math.ceil(b.minX / step) * step; x <= b.maxX; x += step) {
    lines.push(`    <line x1="${f(x)}" y1="${f(-b.maxY)}" x2="${f(x)}" y2="${f(-b.minY)}"/>`);
  }
  for (let y = Math.ceil(b.minY / step) * step; y <= b.maxY; y += step) {
    lines.push(`    <line x1="${f(b.minX)}" y1="${f(-y)}" x2="${f(b.maxX)}" y2="${f(-y)}"/>`);
  }
  lines.push('  </g>');

  // axes
  lines.push(
    `  <g id="axes" stroke-width="${f(sw)}" opacity="0.85">` +
      `<line x1="${f(b.minX)}" y1="0" x2="${f(b.maxX)}" y2="0" stroke="#f87171"/>` +
      `<line x1="0" y1="${f(-b.maxY)}" x2="0" y2="${f(-b.minY)}" stroke="#4ade80"/>` +
      '</g>'
  );

  const colors = { line: '#e5e5e5', circle: '#d4d4d4', rect: '#b8b8b8' };
  lines.push(`  <g id="objects" transform="scale(1,-1)" fill="none" stroke-width="${f(sw * 1.6)}" stroke-linecap="round" stroke-linejoin="round">`);
  for (const o of objects) {
    const stroke = colors[o.type] || '#e5e5e5';
    if (o.type === 'line') {
      lines.push(`    <line x1="${f(o.x1)}" y1="${f(o.y1)}" x2="${f(o.x2)}" y2="${f(o.y2)}" stroke="${stroke}"/>`);
    } else if (o.type === 'circle') {
      lines.push(`    <circle cx="${f(o.cx)}" cy="${f(o.cy)}" r="${f(o.r)}" stroke="${stroke}"/>`);
    } else if (o.type === 'rect') {
      lines.push(`    <rect x="${f(o.x)}" y="${f(o.y)}" width="${f(o.width)}" height="${f(o.height)}" stroke="${stroke}"/>`);
    }
  }
  lines.push('  </g>');
  lines.push('</svg>');
  return lines.join('\n') + '\n';
}

/**
 * Render the 2D drawing to a canvas (browser only). Used for PNG export.
 * Returns { canvas, width, height }. Drawing keeps its exact proportions.
 */
export function renderDrawingToCanvas(objects, { maxSize = 2000, background = '#0b0b0b' } = {}) {
  if (typeof document === 'undefined') throw new Error('PNG export needs a browser.');
  if (!Array.isArray(objects) || objects.length === 0) {
    throw new Error('There is nothing to export. Draw an object first.');
  }
  const pad = 28;
  const b = boundsOf(objects, pad);
  const w = Math.max(b.maxX - b.minX, 1);
  const h = Math.max(b.maxY - b.minY, 1);
  const k = Math.min(maxSize / w, maxSize / h, 14);
  const cw = Math.max(1, Math.round(w * k));
  const ch = Math.max(1, Math.round(h * k));
  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, cw, ch);

  const sx = (x) => (x - b.minX) * k;
  const sy = (y) => (b.maxY - y) * k;

  // grid
  const step = niceStep(Math.max(w, h) / 14);
  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(110, 140, 200, 0.16)';
  ctx.beginPath();
  for (let x = Math.ceil(b.minX / step) * step; x <= b.maxX; x += step) {
    ctx.moveTo(sx(x), 0);
    ctx.lineTo(sx(x), ch);
  }
  for (let y = Math.ceil(b.minY / step) * step; y <= b.maxY; y += step) {
    ctx.moveTo(0, sy(y));
    ctx.lineTo(cw, sy(y));
  }
  ctx.stroke();

  // axes
  ctx.lineWidth = Math.max(1, k * 0.35);
  ctx.strokeStyle = 'rgba(248, 113, 113, 0.75)';
  ctx.beginPath();
  ctx.moveTo(0, sy(0));
  ctx.lineTo(cw, sy(0));
  ctx.stroke();
  ctx.strokeStyle = 'rgba(94, 234, 212, 0.75)';
  ctx.beginPath();
  ctx.moveTo(sx(0), 0);
  ctx.lineTo(sx(0), ch);
  ctx.stroke();

  // objects
  const colors = { line: '#e5e5e5', circle: '#d4d4d4', rect: '#b8b8b8' };
  ctx.lineWidth = Math.max(1.5, k * 0.7);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const o of objects) {
    ctx.strokeStyle = colors[o.type] || '#e5e5e5';
    ctx.beginPath();
    if (o.type === 'line') {
      ctx.moveTo(sx(o.x1), sy(o.y1));
      ctx.lineTo(sx(o.x2), sy(o.y2));
    } else if (o.type === 'circle') {
      ctx.arc(sx(o.cx), sy(o.cy), o.r * k, 0, Math.PI * 2);
    } else if (o.type === 'rect') {
      ctx.rect(sx(o.x), sy(o.y + o.height), o.width * k, o.height * k);
    }
    ctx.stroke();
  }
  return { canvas, width: cw, height: ch };
}

/** Signed volume of a closed triangle mesh (divergence theorem). */
export function meshVolume(vertices, triangles) {
  let v = 0;
  for (const [i, j, k] of triangles) {
    const a = vertices[i];
    const b = vertices[j];
    const c = vertices[k];
    v += a.x * (b.y * c.z - b.z * c.y) + a.y * (b.z * c.x - b.x * c.z) + a.z * (b.x * c.y - b.y * c.x);
  }
  return v / 6;
}

/** Build an ASCII STL string from all visible 3D solids (world coordinates, mm). */
export function solidsToSTL(solids, name = 'cadbuddy') {
  if (!Array.isArray(solids) || solids.length === 0) {
    throw new Error('There is no 3D model to export. Add a solid first.');
  }
  const visible = solids.filter((s) => !s.hidden);
  if (visible.length === 0) {
    throw new Error('Every solid is hidden. Show at least one solid to export.');
  }
  const out = [`solid ${name}`];
  let count = 0;
  for (const s of visible) {
    for (const { a, b, c } of solidTriangles(s)) {
      const ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z;
      const vx = c.x - a.x, vy = c.y - a.y, vz = c.z - a.z;
      let nx = uy * vz - uz * vy;
      let ny = uz * vx - ux * vz;
      let nz = ux * vy - uy * vx;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len;
      ny /= len;
      nz /= len;
      out.push(`  facet normal ${nx.toExponential(6)} ${ny.toExponential(6)} ${nz.toExponential(6)}`);
      out.push('    outer loop');
      out.push(`      vertex ${a.x.toExponential(6)} ${a.y.toExponential(6)} ${a.z.toExponential(6)}`);
      out.push(`      vertex ${b.x.toExponential(6)} ${b.y.toExponential(6)} ${b.z.toExponential(6)}`);
      out.push(`      vertex ${c.x.toExponential(6)} ${c.y.toExponential(6)} ${c.z.toExponential(6)}`);
      out.push('    endloop');
      out.push('  endfacet');
      count += 1;
    }
  }
  out.push(`endsolid ${name}`);
  return { stl: out.join('\n') + '\n', triangleCount: count };
}
