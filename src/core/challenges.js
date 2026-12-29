/**
 * challenges.js - drawing challenges with real geometry validation.
 *
 * Every challenge checks the ACTUAL object geometry (types, positions,
 * dimensions) with a small numeric tolerance. Extra objects are allowed.
 */

import { formatNumber } from './parser.js';
import { lineLength } from './geometry.js';

export const TOL = 0.5;

function near(a, b, tol) {
  return Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= tol;
}

function matchLine(objects, ax, ay, bx, by, tol) {
  for (const o of Array.isArray(objects) ? objects : []) {
    if (o.type !== 'line') continue;
    const forward = near(o.x1, ax, tol) && near(o.y1, ay, tol) && near(o.x2, bx, tol) && near(o.y2, by, tol);
    const backward = near(o.x1, bx, tol) && near(o.y1, by, tol) && near(o.x2, ax, tol) && near(o.y2, ay, tol);
    if (forward || backward) return o;
  }
  return null;
}

function matchCircle(objects, cx, cy, r, tol) {
  for (const o of Array.isArray(objects) ? objects : []) {
    if (o.type !== 'circle') continue;
    if (near(o.cx, cx, tol) && near(o.cy, cy, tol) && near(o.r, r, tol)) return o;
  }
  return null;
}

function matchRect(objects, x, y, width, height, tol) {
  for (const o of Array.isArray(objects) ? objects : []) {
    if (o.type !== 'rect') continue;
    if (near(o.x, x, tol) && near(o.y, y, tol) && near(o.width, width, tol) && near(o.height, height, tol)) {
      return o;
    }
  }
  return null;
}

function lineCheck(label, objects, ax, ay, bx, by) {
  return { label, ok: !!matchLine(objects, ax, ay, bx, by, TOL) };
}

function result(checks) {
  return { passed: checks.every((c) => c.ok), checks };
}

function pt(x, y) {
  return `(${formatNumber(x)}, ${formatNumber(y)})`;
}

export const CHALLENGES = [
  {
    id: 'first-line',
    title: 'Your First Line',
    brief: 'Draw a line from (0, 0) to (100, 50).',
    xp: 20,
    tool: 'line',
    steps: ['Pick the Line tool (or type LINE).', 'Enter 0,0 for the first point.', 'Enter 100,50 for the next point, then press Enter to finish.'],
    hint: 'In the console: LINE → 0,0 → 100,50 → Enter.',
    validate(objects) {
      return result([
        lineCheck('Line starts at (0, 0)', objects, 0, 0, 100, 50),
        lineCheck('Line ends at (100, 50)', objects, 0, 0, 100, 50),
      ]);
    },
  },
  {
    id: 'relative-line',
    title: 'Relative Move',
    brief: 'Draw a line from (10, 10) to (60, 30). Use a relative coordinate for the second point.',
    xp: 25,
    tool: 'line',
    steps: ['Pick the Line tool.', 'Enter 10,10 for the first point.', 'Enter @50,20 for the second point.'],
    hint: '@50,20 means 50 units in +X and 20 units in +Y from the previous point.',
    validate(objects) {
      return result([lineCheck('Line from (10, 10) to (60, 30)', objects, 10, 10, 60, 30)]);
    },
  },
  {
    id: 'polar-line',
    title: 'Polar Vertical',
    brief: 'Draw a vertical line from (0, 0) to (0, 100). Try polar input: @100<90.',
    xp: 25,
    tool: 'line',
    steps: ['Pick the Line tool.', 'Enter 0,0 for the first point.', 'Enter @100<90 for the second point.'],
    hint: 'Polar input is @radius<angle. Angles are in degrees, measured counter-clockwise from +X.',
    validate(objects) {
      return result([lineCheck('Vertical line from (0, 0) to (0, 100)', objects, 0, 0, 0, 100)]);
    },
  },
  {
    id: 'precision-circle',
    title: 'Precision Circle',
    brief: 'Draw a circle with center (50, 50) and radius 25.',
    xp: 30,
    tool: 'circle',
    steps: ['Pick the Circle tool (or type CIRCLE).', 'Enter 50,50 for the center.', 'Enter 25 for the radius.'],
    hint: 'Zoom in first if you want to click the radius with grid snap. Typing 25 is exact.',
    validate(objects) {
      const hit = matchCircle(objects, 50, 50, 25, TOL);
      return result([
        { label: 'Circle center at (50, 50)', ok: !!hit },
        { label: 'Radius is 25', ok: !!hit },
      ]);
    },
  },
  {
    id: 'rect-frame',
    title: 'Rectangle Frame',
    brief: 'Draw a rectangle 120 wide and 60 high. Its lower-left corner must be at (-60, -30).',
    xp: 30,
    tool: 'rect',
    steps: ['Pick the Rectangle tool (or type RECT).', 'Enter -60,-30 for the first corner.', 'Enter 60,30 for the opposite corner.'],
    hint: 'Rectangle corners are stored as the lower-left corner plus width and height.',
    validate(objects) {
      const hit = matchRect(objects, -60, -30, 120, 60, TOL);
      return result([
        { label: 'Lower-left corner at (-60, -30)', ok: !!hit },
        { label: 'Width is 120 and height is 60', ok: !!hit },
      ]);
    },
  },
  {
    id: 'negative-quadrant',
    title: 'Negative Quadrant',
    brief: 'Draw a line from (100, -50) to (-100, -100).',
    xp: 30,
    tool: 'line',
    steps: ['Pick the Line tool.', 'Enter 100,-50 for the first point.', 'Enter -100,-100 for the second point.'],
    hint: 'Negative values move left (-X) and down (-Y) from the origin.',
    validate(objects) {
      return result([lineCheck('Line from (100, -50) to (-100, -100)', objects, 100, -50, -100, -100)]);
    },
  },
  {
    id: 'title-block',
    title: 'Final Drawing',
    brief: `Combine three shapes: a line ${pt(-50, 30)}-${pt(-50, -30)}, a circle at (50, 30) with radius 30, and a rectangle with lower-left corner (-100, -100), 60 wide and 40 high.`,
    xp: 50,
    tool: 'line',
    steps: ['LINE: -50,30 → -50,-30 → Enter.', 'CIRCLE: 50,30 → 30.', 'RECT: -100,-100 → -40,-60.'],
    hint: 'Switch between LINE, CIRCLE and RECT. Line length must be 60 units.',
    validate(objects) {
      const l = matchLine(objects, -50, 30, -50, -30, TOL);
      const c = matchCircle(objects, 50, 30, 30, TOL);
      const r = matchRect(objects, -100, -100, 60, 40, TOL);
      return result([
        { label: 'Line from (-50, 30) to (-50, -30)', ok: !!l && near(lineLength(l), 60, TOL) },
        { label: 'Circle at (50, 30) with radius 30', ok: !!c },
        { label: 'Rectangle at (-100, -100), 60 × 40', ok: !!r },
      ]);
    },
  },
];

export function getChallenge(id) {
  return CHALLENGES.find((c) => c.id === id) || null;
}

export function validateChallenge(id, objects) {
  const challenge = getChallenge(id);
  if (!challenge) return { passed: false, checks: [{ label: 'Unknown challenge', ok: false }] };
  if (!Array.isArray(objects)) return { passed: false, checks: challenge.validate([]).checks };
  return challenge.validate(objects);
}

export const TOTAL_CHALLENGE_XP = CHALLENGES.reduce((sum, c) => sum + c.xp, 0);
