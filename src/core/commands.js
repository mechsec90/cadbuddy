/**
 * commands.js - the CAD command engine (pure logic, shared by console and canvas).
 *
 * Commands: LINE (L), CIRCLE (C), RECT (REC, RECTANGLE).
 * Coordinate entry at any prompt: x,y | @dx,dy | @radius<angle
 * CIRCLE also accepts a plain number (radius) at the radius prompt.
 */

import { parseCoordinate, parseNumber, isNumericText, formatNumber } from './parser.js';
import { normalizeRect } from './geometry.js';

const ALIASES = {
  L: 'line', LINE: 'line',
  C: 'circle', CIRCLE: 'circle',
  REC: 'rect', RECT: 'rect', RECTANGLE: 'rect',
};

export const COMMAND_HELP =
  'Commands: LINE (L), CIRCLE (C), RECT (REC) · Coordinates: 50,30  @50,20  @100<45 · UNDO, REDO, FIT, GRID, DELETE, CLEAR, HELP';

function fmt(n) {
  return formatNumber(n, 3);
}

function dist(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function createCommandEngine(handlers = {}) {
  const h = {
    onCreate: handlers.onCreate || (() => null),
    onLog: handlers.onLog || (() => {}),
    onPrompt: handlers.onPrompt || (() => {}),
    onChange: handlers.onChange || (() => {}),
    onCommandStart: handlers.onCommandStart || (() => {}),
    onMeta: handlers.onMeta || (() => false),
  };

  let cmd = null; // { type, step, first, last, center }
  let hover = null; // world point under the cursor

  function promptText() {
    if (!cmd) return 'Ready. Type LINE, CIRCLE or RECT, or pick a tool.';
    if (cmd.type === 'line') {
      return cmd.step === 1
        ? 'LINE · Specify first point'
        : 'LINE · Specify next point (Enter to finish)';
    }
    if (cmd.type === 'circle') {
      return cmd.step === 1
        ? 'CIRCLE · Specify center point'
        : 'CIRCLE · Specify radius or a point on the circle';
    }
    return cmd.step === 1 ? 'RECT · Specify first corner' : 'RECT · Specify opposite corner';
  }

  function emit() {
    h.onPrompt(promptText());
    h.onChange();
  }

  function referencePoint() {
    if (!cmd) return null;
    if (cmd.type === 'line') return cmd.step >= 2 ? cmd.last : null;
    if (cmd.type === 'circle') return cmd.step >= 2 ? cmd.center : null;
    return cmd.step >= 2 ? cmd.first : null;
  }

  function startCommand(type) {
    if (!['line', 'circle', 'rect'].includes(type)) return false;
    cmd = { type, step: 1, first: null, last: null, center: null };
    hover = null;
    h.onCommandStart(type);
    emit();
    return true;
  }

  function acceptRadius(r) {
    if (!cmd || cmd.type !== 'circle' || cmd.step !== 2) return false;
    if (!Number.isFinite(r)) {
      h.onLog('Radius must be a finite number.', 'error');
      return false;
    }
    if (r <= 0) {
      h.onLog('Radius must be greater than 0.', 'error');
      return false;
    }
    const draft = { type: 'circle', cx: cmd.center.x, cy: cmd.center.y, r };
    const created = h.onCreate(draft);
    if (!created) return false;
    h.onLog(`Circle created: center (${fmt(draft.cx)}, ${fmt(draft.cy)}), radius ${fmt(r)}`, 'success');
    cmd = null;
    hover = null;
    emit();
    return true;
  }

  function acceptPoint(pt) {
    if (!cmd) return false;
    if (!pt || !Number.isFinite(pt.x) || !Number.isFinite(pt.y)) {
      h.onLog('Point is not valid. Use finite numbers like 50,30 or @50,20.', 'error');
      return false;
    }
    if (cmd.type === 'line') {
      if (cmd.step === 1) {
        cmd.first = { x: pt.x, y: pt.y };
        cmd.last = { x: pt.x, y: pt.y };
        cmd.step = 2;
        h.onLog(`First point: (${fmt(pt.x)}, ${fmt(pt.y)})`, 'info');
        emit();
        return true;
      }
      if (dist(cmd.last, pt) < 1e-9) {
        h.onLog('That point is the same as the previous point. Pick a different point.', 'warn');
        return false;
      }
      const draft = { type: 'line', x1: cmd.last.x, y1: cmd.last.y, x2: pt.x, y2: pt.y };
      const created = h.onCreate(draft);
      if (!created) return false;
      const len = dist(cmd.last, pt);
      h.onLog(
        `Line created: (${fmt(draft.x1)}, ${fmt(draft.y1)}) → (${fmt(draft.x2)}, ${fmt(draft.y2)})  length ${fmt(len)}`,
        'success'
      );
      cmd.last = { x: pt.x, y: pt.y };
      hover = null;
      emit();
      return true;
    }
    if (cmd.type === 'circle') {
      if (cmd.step === 1) {
        cmd.center = { x: pt.x, y: pt.y };
        cmd.step = 2;
        h.onLog(`Center: (${fmt(pt.x)}, ${fmt(pt.y)})`, 'info');
        emit();
        return true;
      }
      return acceptRadius(dist(cmd.center, pt));
    }
    // rect
    if (cmd.step === 1) {
      cmd.first = { x: pt.x, y: pt.y };
      cmd.step = 2;
      h.onLog(`First corner: (${fmt(pt.x)}, ${fmt(pt.y)})`, 'info');
      emit();
      return true;
    }
    const r = normalizeRect(cmd.first.x, cmd.first.y, pt.x, pt.y);
    if (r.width < 1e-9 || r.height < 1e-9) {
      h.onLog('Rectangle needs a width and a height greater than 0.', 'warn');
      return false;
    }
    const draft = { type: 'rect', ...r };
    const created = h.onCreate(draft);
    if (!created) return false;
    h.onLog(`Rectangle created: corner (${fmt(r.x)}, ${fmt(r.y)}), ${fmt(r.width)} × ${fmt(r.height)}`, 'success');
    cmd = null;
    hover = null;
    emit();
    return true;
  }

  function finish() {
    if (!cmd) return;
    if (cmd.type === 'line' && cmd.step >= 2) {
      h.onLog('LINE finished.', 'info');
      cmd = null;
      hover = null;
      emit();
    } else {
      cancel();
    }
  }

  function cancel(silent = false) {
    if (!cmd) return false;
    cmd = null;
    hover = null;
    if (!silent) h.onLog('Command cancelled.', 'info');
    emit();
    return true;
  }

  function execute(rawText) {
    const raw = String(rawText ?? '').trim();
    if (raw === '') {
      if (cmd) finish();
      return true;
    }
    const upper = raw.toUpperCase();
    // A command name always switches to that command, even mid-command.
    if (ALIASES[upper]) {
      startCommand(ALIASES[upper]);
      return true;
    }
    if (!cmd) {
      if (h.onMeta(upper, raw, { active: false })) return true;
      if (/^[0-9@+\-.<]/.test(raw)) {
        h.onLog('No active command. Type LINE, CIRCLE or RECT first (or pick a tool).', 'warn');
      } else {
        h.onLog(`Unknown command "${raw}". Type HELP for the command list.`, 'error');
      }
      return false;
    }
    if (cmd.type === 'circle' && cmd.step === 2 && isNumericText(raw)) {
      const res = parseNumber(raw, { label: 'Radius', min: 0, exclusiveMin: true });
      if (!res.ok) {
        h.onLog(res.error, 'error');
        return false;
      }
      return acceptRadius(res.value);
    }
    if (cmd.type === 'line' && cmd.step === 2 && isNumericText(raw)) {
      h.onLog('For the next point use x,y or @dx,dy or @radius<angle. A single number is not a point.', 'error');
      return false;
    }
    const res = parseCoordinate(raw, referencePoint());
    if (!res.ok) {
      h.onLog(res.error, 'error');
      return false;
    }
    return acceptPoint({ x: res.x, y: res.y });
  }

  function feedPoint(pt) {
    return acceptPoint(pt);
  }

  function updateCursor(pt) {
    if (pt && Number.isFinite(pt.x) && Number.isFinite(pt.y)) hover = { x: pt.x, y: pt.y };
    else hover = null;
    h.onChange();
  }

  function getPreview() {
    if (!cmd || !hover || cmd.step !== 2) return null;
    if (cmd.type === 'line') {
      if (dist(cmd.last, hover) < 1e-9) return null;
      return { type: 'line', x1: cmd.last.x, y1: cmd.last.y, x2: hover.x, y2: hover.y };
    }
    if (cmd.type === 'circle') {
      const r = dist(cmd.center, hover);
      if (r <= 1e-9) return null;
      return { type: 'circle', cx: cmd.center.x, cy: cmd.center.y, r };
    }
    const r = normalizeRect(cmd.first.x, cmd.first.y, hover.x, hover.y);
    if (r.width <= 1e-9 || r.height <= 1e-9) return null;
    return { type: 'rect', ...r };
  }

  return {
    execute,
    feedPoint,
    updateCursor,
    startCommand,
    cancel,
    finish,
    getPreview,
    getPrompt: promptText,
    isActive: () => !!cmd,
    getState: () => (cmd ? { active: true, type: cmd.type, step: cmd.step, last: cmd.last && { ...cmd.last }, first: cmd.first && { ...cmd.first }, center: cmd.center && { ...cmd.center } } : { active: false }),
  };
}
