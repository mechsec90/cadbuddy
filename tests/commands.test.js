import { describe, expect, test } from 'bun:test';
import { createCommandEngine } from '../src/core/commands.js';

function makeEngine(extra = {}) {
  const created = [];
  const logs = [];
  const prompts = [];
  let started = null;
  const engine = createCommandEngine({
    onCreate(draft) {
      const obj = { ...draft, id: `o${created.length + 1}` };
      created.push(obj);
      return obj;
    },
    onLog(text, kind) {
      logs.push({ text, kind });
    },
    onPrompt(text) {
      prompts.push(text);
    },
    onCommandStart(type) {
      started = type;
    },
    ...extra,
  });
  return { engine, created, logs, prompts, getStarted: () => started };
}

function run(engine, lines) {
  for (const line of lines) engine.execute(line);
}

describe('command engine - LINE', () => {
  test('LINE 0,0 / 100,50 creates a line from (0,0) to (100,50)', () => {
    const { engine, created, getStarted } = makeEngine();
    engine.execute('LINE');
    expect(getStarted()).toBe('line');
    expect(engine.isActive()).toBe(true);
    engine.execute('0,0');
    expect(engine.getState()).toMatchObject({ active: true, type: 'line', step: 2 });
    engine.execute('100,50');
    expect(created).toHaveLength(1);
    expect(created[0]).toMatchObject({ type: 'line', x1: 0, y1: 0, x2: 100, y2: 50 });
    // line keeps chaining until Enter
    expect(engine.isActive()).toBe(true);
    engine.execute('');
    expect(engine.isActive()).toBe(false);
  });

  test('LINE 10,10 / @50,20 creates a line from (10,10) to (60,30)', () => {
    const { engine, created } = makeEngine();
    run(engine, ['LINE', '10,10', '@50,20']);
    expect(created).toHaveLength(1);
    expect(created[0].x1).toBeCloseTo(10, 10);
    expect(created[0].y1).toBeCloseTo(10, 10);
    expect(created[0].x2).toBeCloseTo(60, 10);
    expect(created[0].y2).toBeCloseTo(30, 10);
  });

  test('LINE 0,0 / @100<90 creates a vertical line about 100 units up', () => {
    const { engine, created } = makeEngine();
    run(engine, ['LINE', '0,0', '@100<90']);
    expect(created).toHaveLength(1);
    const l = created[0];
    expect(Math.abs(l.x2 - l.x1)).toBeLessThan(1e-9);
    expect(l.y2 - l.y1).toBeCloseTo(100, 9);
    expect(Math.hypot(l.x2 - l.x1, l.y2 - l.y1)).toBeCloseTo(100, 9);
  });

  test('chained relative points are measured from the previous point', () => {
    const { engine, created } = makeEngine();
    run(engine, ['L', '0,0', '100,0', '@0,50', '@-50,0', '']);
    expect(created).toHaveLength(3);
    expect(created[1]).toMatchObject({ x1: 100, y1: 0, x2: 100, y2: 50 });
    expect(created[2]).toMatchObject({ x1: 100, y1: 50, x2: 50, y2: 50 });
    expect(engine.isActive()).toBe(false);
  });

  test('zero-length line is rejected', () => {
    const { engine, created, logs } = makeEngine();
    run(engine, ['LINE', '10,10', '10,10']);
    expect(created).toHaveLength(0);
    expect(logs.at(-1).kind).toBe('warn');
    expect(engine.getState().step).toBe(2);
  });

  test('a single number is not accepted as a line point', () => {
    const { engine, created, logs } = makeEngine();
    run(engine, ['LINE', '0,0', '100']);
    expect(created).toHaveLength(0);
    expect(logs.at(-1).kind).toBe('error');
    expect(engine.getState().step).toBe(2);
    engine.execute('100,0');
    expect(created).toHaveLength(1);
  });
});

describe('command engine - CIRCLE', () => {
  test('CIRCLE 50,50 / 25', () => {
    const { engine, created } = makeEngine();
    run(engine, ['CIRCLE', '50,50', '25']);
    expect(created).toEqual([{ type: 'circle', cx: 50, cy: 50, r: 25, id: 'o1' }]);
    expect(engine.isActive()).toBe(false);
  });

  test('CIRCLE center + point on circle sets the radius from the distance', () => {
    const { engine, created } = makeEngine();
    run(engine, ['C', '0,0', '30,40']);
    expect(created[0]).toMatchObject({ type: 'circle', cx: 0, cy: 0 });
    expect(created[0].r).toBeCloseTo(50, 10);
  });

  test('relative input at the radius prompt is relative to the center', () => {
    const { engine, created } = makeEngine();
    run(engine, ['C', '10,10', '@25,0']);
    expect(created[0].r).toBeCloseTo(25, 10);
  });

  test('zero or negative radius is rejected without creating an object', () => {
    const { engine, created, logs } = makeEngine();
    run(engine, ['CIRCLE', '0,0', '0']);
    expect(created).toHaveLength(0);
    expect(logs.at(-1).text.toLowerCase()).toContain('radius');
    engine.execute('-5');
    expect(created).toHaveLength(0);
    expect(engine.getState()).toMatchObject({ active: true, type: 'circle', step: 2 });
    engine.execute('10');
    expect(created).toHaveLength(1);
    expect(created[0].r).toBe(10);
  });
});

describe('command engine - RECT', () => {
  test('RECT -60,-30 / 60,30 gives x=-60 y=-30 width=120 height=60', () => {
    const { engine, created } = makeEngine();
    run(engine, ['RECT', '-60,-30', '60,30']);
    expect(created[0]).toMatchObject({ type: 'rect', x: -60, y: -30, width: 120, height: 60 });
    expect(engine.isActive()).toBe(false);
  });

  test('corners in any order are normalized', () => {
    const { engine, created } = makeEngine();
    run(engine, ['REC', '60,30', '-60,-30']);
    expect(created[0]).toMatchObject({ x: -60, y: -30, width: 120, height: 60 });
  });

  test('relative second corner works', () => {
    const { engine, created } = makeEngine();
    run(engine, ['RECTANGLE', '10,10', '@50,20']);
    expect(created[0]).toMatchObject({ x: 10, y: 10, width: 50, height: 20 });
  });

  test('zero-width rectangle is rejected', () => {
    const { engine, created, logs } = makeEngine();
    run(engine, ['RECT', '0,0', '50,0']);
    expect(created).toHaveLength(0);
    expect(logs.at(-1).kind).toBe('warn');
    engine.execute('50,20');
    expect(created[0]).toMatchObject({ width: 50, height: 20 });
  });
});

describe('command engine - validation and flow', () => {
  test('invalid coordinate keeps the command active and creates nothing', () => {
    const { engine, created, logs } = makeEngine();
    run(engine, ['LINE', 'abc,10']);
    expect(created).toHaveLength(0);
    expect(logs.at(-1).kind).toBe('error');
    expect(engine.getState()).toMatchObject({ active: true, type: 'line', step: 1 });
  });

  test('relative coordinate at the first point is rejected (no reference)', () => {
    const { engine, created, logs } = makeEngine();
    run(engine, ['LINE', '@50,20']);
    expect(created).toHaveLength(0);
    expect(logs.at(-1).text.toLowerCase()).toContain('existing point');
    expect(engine.getState()).toMatchObject({ active: true, step: 1 });
    // absolute still works afterwards
    engine.execute('0,0');
    engine.execute('@50,20');
    expect(created[0]).toMatchObject({ x1: 0, y1: 0, x2: 50, y2: 20 });
  });

  test('non-finite input is rejected', () => {
    const { engine, created, logs } = makeEngine();
    run(engine, ['LINE', '0,0', '1e999,0', 'Infinity,5']);
    expect(created).toHaveLength(0);
    expect(logs.at(-1).kind).toBe('error');
  });

  test('coordinate without an active command does not create geometry', () => {
    const { engine, created, logs } = makeEngine();
    engine.execute('50,30');
    expect(created).toHaveLength(0);
    expect(logs.at(-1).kind).toBe('warn');
  });

  test('unknown command logs an error', () => {
    const { engine, logs } = makeEngine();
    engine.execute('EXPLODE');
    expect(logs.at(-1).kind).toBe('error');
  });

  test('typing a command name while another command is active switches to it', () => {
    const { engine, created, getStarted } = makeEngine();
    run(engine, ['LINE', '0,0']);
    expect(engine.getState()).toMatchObject({ type: 'line', step: 2 });
    expect(engine.execute('CIRCLE')).toBe(true);
    expect(getStarted()).toBe('circle');
    expect(engine.getState()).toMatchObject({ type: 'circle', step: 1 });
    run(engine, ['10,10', '5']);
    expect(created).toHaveLength(1);
    expect(created[0]).toMatchObject({ type: 'circle', cx: 10, cy: 10, r: 5 });
  });

  test('escape/cancel clears pending points', () => {
    const { engine, created } = makeEngine();
    run(engine, ['LINE', '0,0']);
    expect(engine.cancel()).toBe(true);
    expect(engine.isActive()).toBe(false);
    expect(engine.getPreview()).toBeNull();
    engine.execute('50,50');
    expect(created).toHaveLength(0);
    expect(engine.cancel()).toBe(false);
  });

  test('empty input on step 1 cancels the command', () => {
    const { engine, logs } = makeEngine();
    engine.execute('CIRCLE');
    engine.execute('');
    expect(engine.isActive()).toBe(false);
    expect(logs.some((l) => l.text.includes('cancelled'))).toBe(true);
  });

  test('meta commands are routed to onMeta when idle', () => {
    const calls = [];
    const { engine } = makeEngine({ onMeta: (upper) => { calls.push(upper); return upper === 'UNDO'; } });
    expect(engine.execute('UNDO')).toBe(true);
    expect(engine.execute('WHATEVER')).toBe(false);
    expect(calls).toEqual(['UNDO', 'WHATEVER']);
  });

  test('onCreate returning null stops the command from advancing', () => {
    const { engine } = makeEngine({ onCreate: () => null });
    run(engine, ['LINE', '0,0', '100,0']);
    expect(engine.getState()).toMatchObject({ step: 2, last: { x: 0, y: 0 } });
  });
});

describe('command engine - live preview', () => {
  test('line preview follows the cursor from the last point', () => {
    const { engine } = makeEngine();
    run(engine, ['LINE', '0,0']);
    engine.updateCursor({ x: 100, y: 50 });
    expect(engine.getPreview()).toEqual({ type: 'line', x1: 0, y1: 0, x2: 100, y2: 50 });
    engine.execute('100,50');
    expect(engine.getPreview()).toBeNull();
    engine.updateCursor({ x: 100, y: 100 });
    expect(engine.getPreview()).toEqual({ type: 'line', x1: 100, y1: 50, x2: 100, y2: 100 });
  });

  test('circle preview uses the distance from the center', () => {
    const { engine } = makeEngine();
    run(engine, ['CIRCLE', '50,50']);
    engine.updateCursor({ x: 80, y: 90 });
    expect(engine.getPreview()).toEqual({ type: 'circle', cx: 50, cy: 50, r: 50 });
  });

  test('rect preview is normalized', () => {
    const { engine } = makeEngine();
    run(engine, ['RECT', '10,10']);
    engine.updateCursor({ x: -40, y: 70 });
    expect(engine.getPreview()).toEqual({ type: 'rect', x: -40, y: 10, width: 50, height: 60 });
  });

  test('no preview before the first point', () => {
    const { engine } = makeEngine();
    engine.execute('LINE');
    engine.updateCursor({ x: 100, y: 50 });
    expect(engine.getPreview()).toBeNull();
  });
});
