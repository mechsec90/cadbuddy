/**
 * sketch2d.js - 2D sketch workspace: canvas renderer, pointer/touch input,
 * zoom/pan/pinch, drag-to-move, live drawing previews.
 *
 * All geometry lives in world units. The viewport (camera + scale) only
 * changes how world points map to screen pixels.
 */

import {
  createViewport,
  worldToScreen,
  screenToWorld,
  zoomAt,
  panByScreen,
  resizeViewport,
  gridStepForScale,
  snapPoint,
  fitBounds,
  clamp,
} from '../core/viewport.js';
import { hitTest, translateObject, objectAnchor, boundsOf, lineLength, lineAngleDeg } from '../core/geometry.js';
import { formatNumber } from '../core/parser.js';

export const SNAP_STEP = 5; // grid snap step in WORLD units (mm)

const FONT_MONO = "'Cascadia Code', 'JetBrains Mono', Consolas, monospace";
const DRAW_TOOLS = ['line', 'circle', 'rect'];

const PALETTE = {
  dark: {
    gridMinor: 'rgba(163, 163, 163, 0.06)',
    gridMajor: 'rgba(163, 163, 163, 0.15)',
    axisX: 'rgba(248, 113, 113, 0.8)',
    axisY: 'rgba(74, 222, 128, 0.8)',
    label: 'rgba(163, 163, 163, 0.75)',
    line: '#e5e5e5',
    circle: '#d4d4d4',
    rect: '#b8b8b8',
    selected: '#ffffff',
    glow: 'rgba(255, 255, 255, 0.85)',
    preview: '#e5e5e5',
    previewText: '#f5f5f5',
    handleFill: '#080808',
    snap: '#ffffff',
    pillBg: 'rgba(20, 20, 20, 0.9)',
    pillBorder: 'rgba(163, 163, 163, 0.26)',
  },
  light: {
    gridMinor: 'rgba(23, 23, 23, 0.05)',
    gridMajor: 'rgba(23, 23, 23, 0.13)',
    axisX: 'rgba(185, 28, 28, 0.75)',
    axisY: 'rgba(21, 128, 61, 0.75)',
    label: 'rgba(82, 82, 82, 0.9)',
    line: '#171717',
    circle: '#404040',
    rect: '#525252',
    selected: '#000000',
    glow: 'rgba(0, 0, 0, 0.55)',
    preview: '#404040',
    previewText: '#262626',
    handleFill: '#ffffff',
    snap: '#000000',
    pillBg: 'rgba(255, 255, 255, 0.92)',
    pillBorder: 'rgba(23, 23, 23, 0.16)',
  },
};

function easeOutCubic(k) {
  return 1 - Math.pow(1 - k, 3);
}

export function createSketch2D({ canvas, wrap, engine, callbacks }) {
  const ctx = canvas.getContext('2d');
  const cb = callbacks;
  let vp = createViewport({ width: 800, height: 600, scale: 2.5 });
  let dpr = 1;
  let initialized = false;
  let rafId = 0;
  const pointers = new Map();
  let gesture = null;
  let hoverId = null;
  let dragPreview = null;
  const pointer = { sx: 0, sy: 0, inside: false };
  const cursorWorld = { x: 0, y: 0, has: false };
  let pulse = null; // { object, t0 } brief highlight of a newly created object

  /* ---------------------------------------------------------------- */
  /* View helpers                                                      */
  /* ---------------------------------------------------------------- */

  function baseScale() {
    return Math.round(clamp(Math.min(vp.width, vp.height) / 240, 0.4, 8) * 100) / 100;
  }

  function notifyView() {
    cb.onView({ ...vp, gridStep: gridStepForScale(vp.scale, 16) });
  }

  function resetView() {
    vp = { ...vp, camX: 0, camY: 0, scale: baseScale() };
    notifyView();
  }

  function fit() {
    const b = boundsOf(cb.getObjects(), 4);
    if (b) vp = fitBounds(vp, b, 68);
    else vp = { ...vp, camX: 0, camY: 0, scale: baseScale() };
    notifyView();
    requestRender();
  }

  function zoomBy(factor) {
    vp = zoomAt(vp, vp.width / 2, vp.height / 2, factor);
    notifyView();
    requestRender();
  }

  function resize() {
    const rect = wrap.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width));
    const h = Math.max(1, Math.round(rect.height));
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    const first = !initialized && rect.width > 0 && rect.height > 0;
    initialized = initialized || first;
    vp = resizeViewport(vp, w, h);
    if (first) resetView();
    notifyView();
    requestRender();
  }

  function requestRender() {
    if (rafId) return;
    rafId = requestAnimationFrame(() => {
      rafId = 0;
      draw();
    });
  }

  /* ---------------------------------------------------------------- */
  /* Coordinate helpers                                                */
  /* ---------------------------------------------------------------- */

  function localPoint(e) {
    const rect = canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  function toWorld(p) {
    return screenToWorld(vp, p.x, p.y);
  }

  function isDrawTool() {
    return DRAW_TOOLS.includes(cb.getTool());
  }

  /** Snap to the world grid for drawing tools (world units, never pixels). */
  function displayPoint(world) {
    if (cb.isSnapOn() && isDrawTool()) return snapPoint(world, SNAP_STEP);
    return world;
  }

  function setCursor() {
    const tool = cb.getTool();
    let c = 'default';
    if (gesture) {
      if (gesture.kind === 'pan' || gesture.kind === 'pinch') c = 'grabbing';
      else if (gesture.kind === 'drag') c = 'move';
      else if (gesture.kind === 'draw') c = 'crosshair';
    } else if (tool === 'pan') c = 'grab';
    else if (DRAW_TOOLS.includes(tool)) c = 'crosshair';
    else if (tool === 'select' && hoverId) c = 'move';
    canvas.style.cursor = c;
  }

  /* ---------------------------------------------------------------- */
  /* Pointer input                                                     */
  /* ---------------------------------------------------------------- */

  function onPointerDown(e) {
    if (e.button === 2) return;
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    const p = localPoint(e);
    pointers.set(e.pointerId, p);

    if (pointers.size === 2) {
      startPinch();
      return;
    }
    if (pointers.size > 2) return;

    const tool = cb.getTool();
    if (e.button === 1 || tool === 'pan') {
      gesture = { kind: 'pan', last: p };
      setCursor();
      return;
    }

    if (tool === 'select') {
      const world = toWorld(p);
      const tol = 12 / vp.scale;
      const hit = hitTest(cb.getObjects(), world.x, world.y, tol);
      if (hit) {
        cb.onSelect(hit.id);
        gesture = {
          kind: 'drag',
          id: hit.id,
          origin: { ...hit },
          current: { ...hit },
          startWorld: world,
          startScreen: p,
          moved: false,
        };
      } else {
        cb.onSelect(null);
        gesture = { kind: 'pan', last: p };
      }
      setCursor();
      return;
    }

    // Drawing tool: make sure the matching command is active.
    if (!engine.isActive()) engine.startCommand(tool);
    const downWorld = displayPoint(toWorld(p));
    gesture = { kind: 'draw', downWorld, downScreen: p, moved: false };
    cursorWorld.x = downWorld.x;
    cursorWorld.y = downWorld.y;
    cursorWorld.has = true;
    engine.updateCursor(downWorld);
    cb.onCursor(downWorld);
    setCursor();
    requestRender();
  }

  function onPointerMove(e) {
    const p = localPoint(e);
    pointer.sx = p.x;
    pointer.sy = p.y;
    pointer.inside = true;
    if (pointers.has(e.pointerId)) pointers.set(e.pointerId, p);

    if (gesture && gesture.kind === 'pinch') {
      if (pointers.size >= 2) updatePinch();
      return;
    }

    if (gesture && gesture.kind === 'pan') {
      const dx = p.x - gesture.last.x;
      const dy = p.y - gesture.last.y;
      gesture.last = p;
      vp = panByScreen(vp, dx, dy);
      notifyView();
      requestRender();
      return;
    }

    const world = toWorld(p);

    if (gesture && gesture.kind === 'drag') {
      let dx = world.x - gesture.startWorld.x;
      let dy = world.y - gesture.startWorld.y;
      if (cb.isSnapOn()) {
        const anchor = objectAnchor(gesture.origin);
        const target = snapPoint({ x: anchor.x + dx, y: anchor.y + dy }, SNAP_STEP);
        dx = target.x - anchor.x;
        dy = target.y - anchor.y;
      }
      gesture.current = translateObject(gesture.origin, dx, dy);
      if (!gesture.moved && Math.hypot(p.x - gesture.startScreen.x, p.y - gesture.startScreen.y) > 3) {
        gesture.moved = true;
      }
      dragPreview = gesture.current;
      cursorWorld.x = world.x;
      cursorWorld.y = world.y;
      cursorWorld.has = true;
      cb.onCursor(world);
      requestRender();
      return;
    }

    if (gesture && gesture.kind === 'draw') {
      if (Math.hypot(p.x - gesture.downScreen.x, p.y - gesture.downScreen.y) > 6) gesture.moved = true;
      const d = displayPoint(world);
      cursorWorld.x = d.x;
      cursorWorld.y = d.y;
      cursorWorld.has = true;
      engine.updateCursor(d);
      cb.onCursor(d);
      requestRender();
      return;
    }

    // No active gesture: hover feedback
    const tool = cb.getTool();
    if (tool === 'select') {
      const tol = 12 / vp.scale;
      const hit = hitTest(cb.getObjects(), world.x, world.y, tol);
      const id = hit ? hit.id : null;
      if (id !== hoverId) {
        hoverId = id;
        setCursor();
      }
      cursorWorld.x = world.x;
      cursorWorld.y = world.y;
      cursorWorld.has = true;
      cb.onCursor(world);
    } else if (DRAW_TOOLS.includes(tool)) {
      const d = displayPoint(world);
      cursorWorld.x = d.x;
      cursorWorld.y = d.y;
      cursorWorld.has = true;
      engine.updateCursor(d);
      cb.onCursor(d);
    } else {
      cursorWorld.x = world.x;
      cursorWorld.y = world.y;
      cursorWorld.has = true;
      cb.onCursor(world);
    }
    requestRender();
  }

  function onPointerUp(e) {
    const p = localPoint(e);
    pointers.delete(e.pointerId);

    if (gesture && gesture.kind === 'pinch') {
      if (pointers.size < 2) {
        gesture = null;
        setCursor();
        requestRender();
      }
      return;
    }

    const g = gesture;
    gesture = null;
    if (!g) {
      setCursor();
      return;
    }

    if (g.kind === 'drag') {
      dragPreview = null;
      if (g.moved) cb.onMove(g.id, g.current);
      else requestRender();
      setCursor();
      return;
    }

    if (g.kind === 'draw') {
      if (!engine.isActive()) {
        setCursor();
        return;
      }
      const world = displayPoint(toWorld(p));
      const st = engine.getState();
      const dragged = g.moved && st.step === 1;
      if (dragged) engine.feedPoint(g.downWorld);
      if (engine.isActive()) engine.feedPoint(world);
      if (engine.isActive()) engine.updateCursor(world);
      cursorWorld.x = world.x;
      cursorWorld.y = world.y;
      cursorWorld.has = true;
      cb.onCursor(world);
      setCursor();
      requestRender();
      return;
    }

    setCursor();
    requestRender();
  }

  function onPointerCancel(e) {
    pointers.delete(e.pointerId);
    if (gesture && gesture.kind === 'drag') {
      dragPreview = null;
      gesture = null;
      requestRender();
    } else if (gesture && gesture.kind === 'draw') {
      engine.updateCursor(null);
      gesture = null;
    } else if (gesture && gesture.kind === 'pinch') {
      gesture = null;
    } else if (gesture && gesture.kind === 'pan') {
      gesture = null;
    }
    setCursor();
  }

  function onPointerLeave() {
    pointer.inside = false;
    hoverId = null;
    if (!gesture) engine.updateCursor(null);
    setCursor();
    requestRender();
  }

  function onWheel(e) {
    e.preventDefault();
    const p = localPoint(e);
    const unit = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? 320 : 1;
    const factor = clamp(Math.exp(-e.deltaY * unit * 0.0015), 0.4, 2.5);
    vp = zoomAt(vp, p.x, p.y, factor);
    notifyView();
    requestRender();
  }

  function onContextMenu(e) {
    e.preventDefault();
    if (engine.isActive()) engine.finish(); // right click = Enter (finish)
  }

  /* ---------------------------------------------------------------- */
  /* Pinch zoom (two pointers)                                         */
  /* ---------------------------------------------------------------- */

  function startPinch() {
    if (gesture && gesture.kind === 'drag') dragPreview = null;
    if (gesture && gesture.kind === 'draw') engine.updateCursor(null);
    const pts = [...pointers.values()];
    const mid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
    const dist = Math.max(1, Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y));
    gesture = { kind: 'pinch', startVp: { ...vp }, startDist: dist, startMid: mid };
    setCursor();
  }

  function updatePinch() {
    const pts = [...pointers.values()].slice(0, 2);
    const mid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
    const dist = Math.max(1, Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y));
    const factor = clamp(dist / gesture.startDist, 0.1, 10);
    let next = zoomAt(gesture.startVp, gesture.startMid.x, gesture.startMid.y, factor);
    next = panByScreen(next, mid.x - gesture.startMid.x, mid.y - gesture.startMid.y);
    vp = next;
    notifyView();
    requestRender();
  }

  function cancelGesture() {
    if (!gesture) return;
    const g = gesture;
    gesture = null;
    dragPreview = null;
    if (g.kind === 'draw') engine.updateCursor(null);
    pointers.clear();
    setCursor();
    requestRender();
  }

  /* ---------------------------------------------------------------- */
  /* Rendering                                                         */
  /* ---------------------------------------------------------------- */

  function pathObject(o) {
    ctx.beginPath();
    if (o.type === 'line') {
      const a = worldToScreen(vp, o.x1, o.y1);
      const b = worldToScreen(vp, o.x2, o.y2);
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
    } else if (o.type === 'circle') {
      const c = worldToScreen(vp, o.cx, o.cy);
      ctx.arc(c.x, c.y, Math.max(0.5, o.r * vp.scale), 0, Math.PI * 2);
    } else {
      const a = worldToScreen(vp, o.x, o.y + o.height);
      ctx.rect(a.x, a.y, o.width * vp.scale, o.height * vp.scale);
    }
  }

  function typeColor(o, pal) {
    return o.type === 'line' ? pal.line : o.type === 'circle' ? pal.circle : pal.rect;
  }

  function drawObject(o, pal, { selected = false, hover = false, alpha = 1 } = {}) {
    pathObject(o);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = selected ? 3 : hover ? 2.6 : 2;
    ctx.strokeStyle = selected ? pal.selected : typeColor(o, pal);
    ctx.shadowColor = selected ? pal.glow : 'transparent';
    ctx.shadowBlur = selected ? 14 : 0;
    ctx.stroke();
    ctx.restore();
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function drawPill(text, x, y, pal, color, anchor = 'center') {
    ctx.save();
    ctx.font = `600 11px ${FONT_MONO}`;
    const tw = ctx.measureText(text).width;
    const padX = 8;
    const hgt = 22;
    let bx = anchor === 'left' ? x : x - tw / 2 - padX;
    let by = y - hgt / 2;
    bx = clamp(bx, 6, Math.max(6, vp.width - tw - padX * 2 - 6));
    by = clamp(by, 6, Math.max(6, vp.height - hgt - 6));
    roundRect(bx, by, tw + padX * 2, hgt, 8);
    ctx.fillStyle = pal.pillBg;
    ctx.fill();
    ctx.strokeStyle = pal.pillBorder;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, bx + padX, by + hgt / 2 + 0.5);
    ctx.restore();
  }

  function drawGrid(pal) {
    const minorStep = gridStepForScale(vp.scale, 16);
    const majorStep = gridStepForScale(vp.scale, 80);
    const halfW = vp.width / 2 / vp.scale;
    const halfH = vp.height / 2 / vp.scale;
    const wMinX = vp.camX - halfW;
    const wMaxX = vp.camX + halfW;
    const wMinY = vp.camY - halfH;
    const wMaxY = vp.camY + halfH;
    const isMajor = (v) => Math.abs(v / majorStep - Math.round(v / majorStep)) < 1e-6;
    const origin = worldToScreen(vp, 0, 0);

    // minor lines
    ctx.lineWidth = 1;
    ctx.strokeStyle = pal.gridMinor;
    ctx.beginPath();
    for (let x = Math.ceil(wMinX / minorStep) * minorStep; x <= wMaxX; x += minorStep) {
      if (isMajor(x)) continue;
      const sx = Math.round(worldToScreen(vp, x, 0).x) + 0.5;
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, vp.height);
    }
    for (let y = Math.ceil(wMinY / minorStep) * minorStep; y <= wMaxY; y += minorStep) {
      if (isMajor(y)) continue;
      const sy = Math.round(worldToScreen(vp, 0, y).y) + 0.5;
      ctx.moveTo(0, sy);
      ctx.lineTo(vp.width, sy);
    }
    ctx.stroke();

    // major lines
    const majorXs = [];
    const majorYs = [];
    ctx.strokeStyle = pal.gridMajor;
    ctx.beginPath();
    for (let x = Math.ceil(wMinX / majorStep) * majorStep; x <= wMaxX; x += majorStep) {
      majorXs.push(x);
      if (Math.abs(x) < 1e-9) continue;
      const sx = Math.round(worldToScreen(vp, x, 0).x) + 0.5;
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, vp.height);
    }
    for (let y = Math.ceil(wMinY / majorStep) * majorStep; y <= wMaxY; y += majorStep) {
      majorYs.push(y);
      if (Math.abs(y) < 1e-9) continue;
      const sy = Math.round(worldToScreen(vp, 0, y).y) + 0.5;
      ctx.moveTo(0, sy);
      ctx.lineTo(vp.width, sy);
    }
    ctx.stroke();

    // axes through the origin
    ctx.lineWidth = 1.6;
    const ay = Math.round(origin.y) + 0.5;
    if (ay > -2 && ay < vp.height + 2) {
      ctx.strokeStyle = pal.axisX;
      ctx.beginPath();
      ctx.moveTo(0, ay);
      ctx.lineTo(vp.width, ay);
      ctx.stroke();
    }
    const ax = Math.round(origin.x) + 0.5;
    if (ax > -2 && ax < vp.width + 2) {
      ctx.strokeStyle = pal.axisY;
      ctx.beginPath();
      ctx.moveTo(ax, 0);
      ctx.lineTo(ax, vp.height);
      ctx.stroke();
    }

    // world coordinate labels at major lines
    ctx.font = `600 10.5px ${FONT_MONO}`;
    ctx.fillStyle = pal.label;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    const labelY = clamp(origin.y + 6, 4, vp.height - 16);
    for (const x of majorXs) {
      if (Math.abs(x) < 1e-9) continue;
      const sx = worldToScreen(vp, x, 0).x;
      if (sx < 22 || sx > vp.width - 22) continue;
      ctx.fillText(formatNumber(x, 2), sx, labelY);
    }
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    const labelX = clamp(origin.x - 6, 40, vp.width - 4);
    for (const y of majorYs) {
      if (Math.abs(y) < 1e-9) continue;
      const sy = worldToScreen(vp, 0, y).y;
      if (sy < 12 || sy > vp.height - 12) continue;
      ctx.fillText(formatNumber(y, 2), labelX, sy);
    }

    // origin dot
    if (origin.x > -12 && origin.x < vp.width + 12 && origin.y > -12 && origin.y < vp.height + 12) {
      ctx.fillStyle = pal.axisX;
      ctx.beginPath();
      ctx.arc(origin.x, origin.y, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = pal.axisY;
      ctx.beginPath();
      ctx.arc(origin.x - 1, origin.y - 1, 1.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawSelection(o, pal) {
    const pts = [];
    if (o.type === 'line') {
      pts.push(worldToScreen(vp, o.x1, o.y1), worldToScreen(vp, o.x2, o.y2));
    } else if (o.type === 'circle') {
      const c = worldToScreen(vp, o.cx, o.cy);
      const r = o.r * vp.scale;
      pts.push(c, { x: c.x + r, y: c.y }, { x: c.x - r, y: c.y }, { x: c.x, y: c.y - r }, { x: c.x, y: c.y + r });
    } else {
      pts.push(
        worldToScreen(vp, o.x, o.y),
        worldToScreen(vp, o.x + o.width, o.y),
        worldToScreen(vp, o.x + o.width, o.y + o.height),
        worldToScreen(vp, o.x, o.y + o.height)
      );
    }
    ctx.save();
    ctx.lineWidth = 1.5;
    for (const p of pts) {
      ctx.fillStyle = pal.handleFill;
      ctx.strokeStyle = pal.selected;
      ctx.beginPath();
      ctx.rect(p.x - 4, p.y - 4, 8, 8);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();

    let text = '';
    let ax = 0;
    let ay = 0;
    if (o.type === 'line') {
      const a = worldToScreen(vp, o.x1, o.y1);
      const b = worldToScreen(vp, o.x2, o.y2);
      text = `L ${formatNumber(lineLength(o))}  ∠ ${formatNumber(lineAngleDeg(o))}°`;
      ax = (a.x + b.x) / 2;
      ay = (a.y + b.y) / 2 - 20;
    } else if (o.type === 'circle') {
      const top = worldToScreen(vp, o.cx, o.cy + o.r);
      text = `R ${formatNumber(o.r)}  Ø ${formatNumber(o.r * 2)}`;
      ax = top.x;
      ay = top.y - 20;
    } else {
      const top = worldToScreen(vp, o.x + o.width / 2, o.y + o.height);
      text = `${formatNumber(o.width)} × ${formatNumber(o.height)}`;
      ax = top.x;
      ay = top.y - 20;
    }
    drawPill(text, ax, ay, pal, pal.selected);
  }

  function drawPreview(pal) {
    const draft = engine.getPreview();
    if (!draft) return;
    ctx.save();
    pathObject(draft);
    ctx.setLineDash([7, 5]);
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = pal.preview;
    ctx.stroke();
    ctx.restore();

    let text = '';
    if (draft.type === 'line') {
      text = `L ${formatNumber(lineLength(draft))}  ∠ ${formatNumber(lineAngleDeg(draft))}°`;
    } else if (draft.type === 'circle') {
      text = `R ${formatNumber(draft.r)}`;
    } else {
      text = `${formatNumber(draft.width)} × ${formatNumber(draft.height)}`;
    }
    const sp = worldToScreen(vp, cursorWorld.x, cursorWorld.y);
    drawPill(text, sp.x + 18, sp.y - 20, pal, pal.previewText, 'left');
  }

  function drawCursor(pal) {
    if (!pointer.inside || !cursorWorld.has) return;
    if (!(isDrawTool() || (gesture && gesture.kind === 'draw'))) return;
    const sp = worldToScreen(vp, cursorWorld.x, cursorWorld.y);
    ctx.save();
    ctx.strokeStyle = pal.snap;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(sp.x - 10, sp.y);
    ctx.lineTo(sp.x - 4, sp.y);
    ctx.moveTo(sp.x + 4, sp.y);
    ctx.lineTo(sp.x + 10, sp.y);
    ctx.moveTo(sp.x, sp.y - 10);
    ctx.lineTo(sp.x, sp.y - 4);
    ctx.moveTo(sp.x, sp.y + 4);
    ctx.lineTo(sp.x, sp.y + 10);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(sp.x, sp.y, 4, 0, Math.PI * 2);
    ctx.stroke();
    if (cb.isSnapOn()) {
      ctx.fillStyle = pal.snap;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, 1.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function draw() {
    const w = vp.width;
    const h = vp.height;
    if (w <= 1 || h <= 1) return;
    const pal = PALETTE[cb.getTheme() === 'light' ? 'light' : 'dark'];
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    drawGrid(pal);

    const objects = cb.getObjects();
    const selId = cb.getSelectedId();

    // brief highlight of a freshly created object
    if (pulse) {
      const k = (performance.now() - pulse.t0) / 420;
      if (k >= 1) pulse = null;
      else {
        const obj = objects.find((o) => o.id === pulse.object.id);
        if (obj) drawObject(obj, pal, { alpha: 1, selected: true });
      }
    }

    for (const o of objects) {
      if (pulse && o.id === pulse.object.id) continue;
      if (dragPreview && o.id === dragPreview.id) continue;
      const selected = o.id === selId;
      const hover = !selected && !gesture && o.id === hoverId;
      drawObject(o, pal, { selected, hover });
    }

    const active = dragPreview || objects.find((o) => o.id === selId);
    if (active) {
      drawObject(active, pal, { selected: true });
      drawSelection(active, pal);
    }

    drawPreview(pal);
    drawCursor(pal);

    if (pulse) requestRender();
  }

  /** Highlight an object right after it was created or changed. */
  function flash(obj) {
    if (!obj) return;
    pulse = { object: obj, t0: performance.now() };
    requestRender();
  }

  /* ---------------------------------------------------------------- */
  /* Wiring                                                            */
  /* ---------------------------------------------------------------- */

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerCancel);
  canvas.addEventListener('pointerleave', onPointerLeave);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  canvas.addEventListener('contextmenu', onContextMenu);

  const ro = new ResizeObserver(() => resize());
  ro.observe(wrap);

  return {
    requestRender,
    resize,
    fit,
    resetView,
    zoomBy,
    cancelGesture,
    flash,
    refresh() {
      setCursor();
      requestRender();
    },
    getViewport: () => ({ ...vp }),
    hasGesture: () => !!gesture,
    isPinching: () => !!(gesture && gesture.kind === 'pinch'),
    dispose() {
      ro.disconnect();
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerCancel);
      canvas.removeEventListener('pointerleave', onPointerLeave);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('contextmenu', onContextMenu);
    },
  };
}
