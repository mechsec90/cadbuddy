import { describe, expect, test } from 'bun:test';
import { CHALLENGES, getChallenge, validateChallenge, TOTAL_CHALLENGE_XP, TOL } from '../src/core/challenges.js';
import { createLine, createCircle, createRect } from '../src/core/geometry.js';

function checkLabels(res) {
  return res.checks.map((c) => `${c.ok ? 'PASS' : 'FAIL'} ${c.label}`);
}

describe('challenge definitions', () => {
  test('ids are unique, XP is positive and hints exist', () => {
    const ids = CHALLENGES.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const c of CHALLENGES) {
      expect(c.xp).toBeGreaterThan(0);
      expect(c.hint.length).toBeGreaterThan(5);
      expect(typeof c.validate).toBe('function');
    }
    expect(TOTAL_CHALLENGE_XP).toBe(CHALLENGES.reduce((s, c) => s + c.xp, 0));
  });

  test('unknown challenge id fails safely', () => {
    expect(validateChallenge('nope', []).passed).toBe(false);
  });
});

describe('challenge validation - correct drawings pass', () => {
  test('first-line', () => {
    const res = validateChallenge('first-line', [createLine(0, 0, 100, 50)]);
    expect(res.passed).toBe(true);
    expect(res.checks.every((c) => c.ok)).toBe(true);
  });

  test('first-line passes when drawn in reverse', () => {
    expect(validateChallenge('first-line', [createLine(100, 50, 0, 0)]).passed).toBe(true);
  });

  test('relative-line', () => {
    expect(validateChallenge('relative-line', [createLine(10, 10, 60, 30)]).passed).toBe(true);
  });

  test('polar-line (with floating point cos(90deg) noise)', () => {
    const r = 100;
    const a = (90 * Math.PI) / 180;
    const line = createLine(0, 0, r * Math.cos(a), r * Math.sin(a));
    expect(Math.abs(line.x2)).toBeLessThan(1e-14);
    expect(validateChallenge('polar-line', [line]).passed).toBe(true);
  });

  test('precision-circle', () => {
    expect(validateChallenge('precision-circle', [createCircle(50, 50, 25)]).passed).toBe(true);
  });

  test('rect-frame', () => {
    expect(validateChallenge('rect-frame', [createRect(-60, -30, 120, 60)]).passed).toBe(true);
  });

  test('negative-quadrant', () => {
    expect(validateChallenge('negative-quadrant', [createLine(100, -50, -100, -100)]).passed).toBe(true);
  });

  test('title-block with all three shapes plus extra objects', () => {
    const objects = [
      createLine(-50, 30, -50, -30),
      createCircle(50, 30, 30),
      createRect(-100, -100, 60, 40),
      createLine(200, 200, 210, 210), // extra object is fine
    ];
    const res = validateChallenge('title-block', objects);
    expect(res.passed).toBe(true);
  });

  test('values inside the tolerance pass, values outside fail', () => {
    expect(validateChallenge('precision-circle', [createCircle(50 + TOL - 0.01, 50, 25)]).passed).toBe(true);
    expect(validateChallenge('precision-circle', [createCircle(50 + TOL + 0.05, 50, 25)]).passed).toBe(false);
    expect(validateChallenge('precision-circle', [createCircle(50, 50, 25 + TOL - 0.01)]).passed).toBe(true);
    expect(validateChallenge('precision-circle', [createCircle(50, 50, 25 + TOL + 0.05)]).passed).toBe(false);
    expect(validateChallenge('first-line', [createLine(0, 0, 100, 50 + TOL + 0.1)]).passed).toBe(false);
  });
});

describe('challenge validation - incorrect drawings are rejected', () => {
  test('empty drawing fails every challenge', () => {
    for (const c of CHALLENGES) {
      const res = validateChallenge(c.id, []);
      expect(res.passed).toBe(false);
      expect(res.checks.length).toBeGreaterThan(0);
      expect(res.checks.some((x) => !x.ok)).toBe(true);
    }
  });

  test('wrong line endpoint fails', () => {
    const res = validateChallenge('first-line', [createLine(0, 0, 100, 40)]);
    expect(res.passed).toBe(false);
    expect(checkLabels(res).some((s) => s.startsWith('FAIL'))).toBe(true);
  });

  test('right line in the wrong place fails', () => {
    expect(validateChallenge('relative-line', [createLine(0, 0, 50, 20)]).passed).toBe(false);
    expect(validateChallenge('relative-line', [createLine(10, 10, 40, 20)]).passed).toBe(false);
  });

  test('horizontal line is not the vertical polar line', () => {
    expect(validateChallenge('polar-line', [createLine(0, 0, 100, 0)]).passed).toBe(false);
    expect(validateChallenge('polar-line', [createLine(0, 0, 0, -100)]).passed).toBe(false);
  });

  test('circle with wrong radius or wrong type fails', () => {
    expect(validateChallenge('precision-circle', [createCircle(50, 50, 24)]).passed).toBe(false);
    expect(validateChallenge('precision-circle', [createCircle(0, 0, 25)]).passed).toBe(false);
    expect(validateChallenge('precision-circle', [createLine(0, 0, 100, 100)]).passed).toBe(false);
  });

  test('rectangle with wrong dimensions or corner fails', () => {
    expect(validateChallenge('rect-frame', [createRect(-60, -30, 100, 60)]).passed).toBe(false);
    expect(validateChallenge('rect-frame', [createRect(-60, -30, 120, 80)]).passed).toBe(false);
    expect(validateChallenge('rect-frame', [createRect(60, 30, 120, 60)]).passed).toBe(false);
    expect(validateChallenge('rect-frame', [createLine(-60, -30, 60, 30)]).passed).toBe(false);
  });

  test('negative-quadrant rejects sign errors', () => {
    expect(validateChallenge('negative-quadrant', [createLine(100, 50, -100, -100)]).passed).toBe(false);
    expect(validateChallenge('negative-quadrant', [createLine(100, -50, 100, -100)]).passed).toBe(false);
  });

  test('title-block requires all three shapes with right dimensions', () => {
    const line = createLine(-50, 30, -50, -30);
    const circle = createCircle(50, 30, 30);
    const rect = createRect(-100, -100, 60, 40);
    expect(validateChallenge('title-block', [line, circle]).passed).toBe(false);
    expect(validateChallenge('title-block', [line, rect]).passed).toBe(false);
    expect(validateChallenge('title-block', [circle, rect]).passed).toBe(false);
    expect(validateChallenge('title-block', [line, createCircle(50, 30, 20), rect]).passed).toBe(false);
    expect(validateChallenge('title-block', [line, circle, createRect(-100, -100, 60, 30)]).passed).toBe(false);
    expect(validateChallenge('title-block', [line, circle, rect]).passed).toBe(true);
  });

  test('non-array input is handled safely', () => {
    expect(validateChallenge('first-line', null).passed).toBe(false);
    expect(getChallenge('first-line').validate(undefined).passed).toBe(false);
  });
});
