import { describe, expect, test } from 'bun:test';
import { parseCoordinate, parseNumber, formatNumber, isNumericText } from '../src/core/parser.js';

describe('parseCoordinate - absolute', () => {
  test('parses positive, negative, decimal and spaced values', () => {
    expect(parseCoordinate('50,30')).toMatchObject({ ok: true, x: 50, y: 30, mode: 'cartesian', relative: false });
    expect(parseCoordinate('-50,30')).toMatchObject({ ok: true, x: -50, y: 30 });
    expect(parseCoordinate('-50,-30')).toMatchObject({ ok: true, x: -50, y: -30 });
    expect(parseCoordinate('  50 , 30  ')).toMatchObject({ ok: true, x: 50, y: 30 });
    expect(parseCoordinate('12.5,-0.25')).toMatchObject({ ok: true, x: 12.5, y: -0.25 });
    expect(parseCoordinate('.5,+.25')).toMatchObject({ ok: true, x: 0.5, y: 0.25 });
    expect(parseCoordinate('1e2,3e1')).toMatchObject({ ok: true, x: 100, y: 30 });
  });

  test('does not need a reference point', () => {
    expect(parseCoordinate('100,-50', null).ok).toBe(true);
  });

  test('absolute polar (radius<angle) is measured from the origin', () => {
    const res = parseCoordinate('100<0');
    expect(res.ok).toBe(true);
    expect(res.x).toBeCloseTo(100, 10);
    expect(res.y).toBeCloseTo(0, 10);
    expect(res.mode).toBe('polar');
  });
});

describe('parseCoordinate - relative', () => {
  test('@dx,dy is added to the reference point', () => {
    const res = parseCoordinate('@50,20', { x: 10, y: 10 });
    expect(res).toMatchObject({ ok: true, relative: true, mode: 'cartesian' });
    expect(res.x).toBeCloseTo(60, 10);
    expect(res.y).toBeCloseTo(30, 10);
  });

  test('negative relative deltas work', () => {
    const res = parseCoordinate('@-20, 5.5', { x: 100, y: -50 });
    expect(res.ok).toBe(true);
    expect(res.x).toBeCloseTo(80, 10);
    expect(res.y).toBeCloseTo(-44.5, 10);
  });

  test('relative input without a reference point is rejected', () => {
    const res = parseCoordinate('@50,20', null);
    expect(res.ok).toBe(false);
    expect(res.error.toLowerCase()).toContain('existing point');
  });
});

describe('parseCoordinate - polar', () => {
  test('@100<90 from (0,0) is a vertical line 100 units up', () => {
    const res = parseCoordinate('@100<90', { x: 0, y: 0 });
    expect(res.ok).toBe(true);
    expect(res.mode).toBe('polar');
    expect(Math.abs(res.x)).toBeLessThan(1e-9);
    expect(res.y).toBeCloseTo(100, 9);
  });

  test('@100<45 from (10,10)', () => {
    const res = parseCoordinate('@100<45', { x: 10, y: 10 });
    const d = 100 * Math.SQRT1_2;
    expect(res.x).toBeCloseTo(10 + d, 9);
    expect(res.y).toBeCloseTo(10 + d, 9);
  });

  test('angles use degrees: 0, 180, 270, >360, negative', () => {
    const r0 = parseCoordinate('@25<0', { x: 5, y: 5 });
    expect(r0.x).toBeCloseTo(30, 9);
    expect(r0.y).toBeCloseTo(5, 9);
    const r180 = parseCoordinate('@25<180', { x: 5, y: 5 });
    expect(r180.x).toBeCloseTo(-20, 9);
    expect(r180.y).toBeCloseTo(5, 9);
    const r270 = parseCoordinate('@25<270', { x: 0, y: 0 });
    expect(r270.x).toBeCloseTo(0, 9);
    expect(r270.y).toBeCloseTo(-25, 9);
    const r450 = parseCoordinate('@25<450', { x: 0, y: 0 });
    expect(r450.x).toBeCloseTo(0, 9);
    expect(r450.y).toBeCloseTo(25, 9);
    const rNeg = parseCoordinate('@25<-90', { x: 0, y: 0 });
    expect(rNeg.x).toBeCloseTo(0, 9);
    expect(rNeg.y).toBeCloseTo(-25, 9);
  });

  test('relative polar without a reference point is rejected', () => {
    const res = parseCoordinate('@100<45', null);
    expect(res.ok).toBe(false);
    expect(res.error.toLowerCase()).toContain('existing point');
  });

  test('negative radius is rejected', () => {
    const res = parseCoordinate('@-100<45', { x: 0, y: 0 });
    expect(res.ok).toBe(false);
    expect(res.error.toLowerCase()).toContain('radius');
  });
});

describe('parseCoordinate - invalid input', () => {
  const invalid = [
    '',
    '   ',
    '50',
    '50,',
    ',30',
    '50,30,10',
    '50;30',
    'abc,30',
    '50,abc',
    '50,30x',
    'Infinity,10',
    '-Infinity,10',
    'NaN,0',
    '1e999,0',
    '0,1e999',
    '@',
    ' @ ',
    '@@50,30',
    '@50',
    '100<',
    '<45',
    'abc<45',
    '100<abc',
    '50<45<10',
    '50,30<45',
    '1e999<45',
    '50,Infinity',
  ];
  for (const input of invalid) {
    test(`rejects ${JSON.stringify(input)}`, () => {
      const res = parseCoordinate(input, { x: 0, y: 0 });
      expect(res.ok).toBe(false);
      expect(typeof res.error).toBe('string');
      expect(res.error.length).toBeGreaterThan(3);
      expect(Number.isFinite(res.x)).toBe(false);
    });
  }

  test('rejects non-string input', () => {
    expect(parseCoordinate(null).ok).toBe(false);
    expect(parseCoordinate(undefined).ok).toBe(false);
    expect(parseCoordinate(5030).ok).toBe(false);
  });
});

describe('parseNumber', () => {
  test('accepts finite numbers and numeric text', () => {
    expect(parseNumber('25', { label: 'Radius' })).toEqual({ ok: true, value: 25 });
    expect(parseNumber(' -12.5 ')).toEqual({ ok: true, value: -12.5 });
    expect(parseNumber(7)).toEqual({ ok: true, value: 7 });
    expect(parseNumber('.5', { min: 0, exclusiveMin: true })).toEqual({ ok: true, value: 0.5 });
  });

  test('rejects empty, malformed and non-finite values', () => {
    for (const bad of ['', '  ', 'abc', '12abc', 'NaN', 'Infinity', '-Infinity', '1e999', '--5']) {
      const res = parseNumber(bad);
      expect(res.ok).toBe(false);
      expect(res.error.length).toBeGreaterThan(3);
    }
    expect(parseNumber(NaN).ok).toBe(false);
    expect(parseNumber(Infinity).ok).toBe(false);
    expect(parseNumber(null).ok).toBe(false);
  });

  test('enforces min / exclusiveMin / max', () => {
    expect(parseNumber('0', { label: 'Radius', min: 0, exclusiveMin: true }).ok).toBe(false);
    expect(parseNumber('-1', { label: 'Radius', min: 0, exclusiveMin: true }).ok).toBe(false);
    expect(parseNumber('0.1', { label: 'Radius', min: 0, exclusiveMin: true }).ok).toBe(true);
    expect(parseNumber('-5', { label: 'X', min: -10 }).ok).toBe(true);
    expect(parseNumber('11', { label: 'X', min: -10, max: 10 }).ok).toBe(false);
  });

  test('isNumericText', () => {
    expect(isNumericText('25')).toBe(true);
    expect(isNumericText(' -2.5 ')).toBe(true);
    expect(isNumericText('50,30')).toBe(false);
    expect(isNumericText('@5,5')).toBe(false);
    expect(isNumericText('abc')).toBe(false);
    expect(isNumericText('')).toBe(false);
  });

  test('formatNumber trims zeros and avoids -0', () => {
    expect(formatNumber(100)).toBe('100');
    expect(formatNumber(111.80339887, 3)).toBe('111.803');
    expect(formatNumber(-0.0000001, 3)).toBe('0');
    expect(formatNumber(1.5, 2)).toBe('1.5');
    expect(formatNumber(NaN)).toBe('—');
  });
});
