import { describe, expect, test } from 'bun:test';
import { createHistory } from '../src/core/history.js';

describe('history (snapshot undo/redo)', () => {
  test('create -> undo -> redo', () => {
    const h = createHistory([]);
    expect(h.canUndo).toBe(false);
    expect(h.canRedo).toBe(false);
    h.commit([{ id: 1 }]);
    expect(h.state).toEqual([{ id: 1 }]);
    expect(h.canUndo).toBe(true);
    expect(h.canRedo).toBe(false);

    const undone = h.undo();
    expect(undone).toEqual([]);
    expect(h.state).toEqual([]);
    expect(h.canUndo).toBe(false);
    expect(h.canRedo).toBe(true);

    const redone = h.redo();
    expect(redone).toEqual([{ id: 1 }]);
    expect(h.canUndo).toBe(true);
    expect(h.canRedo).toBe(false);
  });

  test('undo/redo when empty returns null and does nothing', () => {
    const h = createHistory([1]);
    expect(h.undo()).toBeNull();
    expect(h.redo()).toBeNull();
    expect(h.state).toEqual([1]);
  });

  test('move -> undo -> redo', () => {
    const h = createHistory([{ id: 'a', x: 0 }]);
    h.commit([{ id: 'a', x: 50 }]);
    expect(h.state[0].x).toBe(50);
    h.undo();
    expect(h.state[0].x).toBe(0);
    h.redo();
    expect(h.state[0].x).toBe(50);
  });

  test('delete -> undo -> redo', () => {
    const h = createHistory([{ id: 'a' }, { id: 'b' }]);
    h.commit([{ id: 'a' }]);
    expect(h.state).toHaveLength(1);
    h.undo();
    expect(h.state).toHaveLength(2);
    h.redo();
    expect(h.state).toHaveLength(1);
    expect(h.state[0].id).toBe('a');
  });

  test('new action after undo clears obsolete redo history', () => {
    const h = createHistory([]);
    h.commit(['a']);
    h.commit(['a', 'b']);
    h.undo();
    expect(h.canRedo).toBe(true);
    h.commit(['a', 'c']);
    expect(h.canRedo).toBe(false);
    expect(h.redo()).toBeNull();
    expect(h.state).toEqual(['a', 'c']);
    h.undo();
    expect(h.state).toEqual(['a']);
  });

  test('multi-step undo/redo stays consistent', () => {
    const h = createHistory([]);
    h.commit(['1']);
    h.commit(['1', '2']);
    h.commit(['1', '2', '3']);
    expect(h.undo()).toEqual(['1', '2']);
    expect(h.undo()).toEqual(['1']);
    expect(h.undo()).toEqual([]);
    expect(h.undo()).toBeNull();
    expect(h.redo()).toEqual(['1']);
    expect(h.redo()).toEqual(['1', '2']);
    expect(h.redo()).toEqual(['1', '2', '3']);
    expect(h.redo()).toBeNull();
  });

  test('states are cloned: external mutation cannot corrupt history', () => {
    const initial = [{ id: 'a', x: 0 }];
    const h = createHistory(initial);
    initial[0].x = 999;
    expect(h.state[0].x).toBe(0);
    const next = [{ id: 'a', x: 10 }];
    h.commit(next);
    next[0].x = 123;
    expect(h.state[0].x).toBe(10);
    const snapshot = h.state;
    snapshot[0].x = 42;
    // present is returned as-is; undo still restores the untouched past clone
    h.undo();
    expect(h.state[0].x).toBe(0);
  });

  test('commitFrom records the base state for coalesced edits', () => {
    const h = createHistory([{ id: 'a', x: 0 }]);
    const base = h.state;
    h.replace([{ id: 'a', x: 5 }]);
    h.replace([{ id: 'a', x: 9 }]);
    expect(h.canUndo).toBe(false);
    h.commitFrom(base, h.state);
    expect(h.canUndo).toBe(true);
    expect(h.state).toEqual([{ id: 'a', x: 9 }]);
    h.undo();
    expect(h.state).toEqual([{ id: 'a', x: 0 }]);
    h.redo();
    expect(h.state).toEqual([{ id: 'a', x: 9 }]);
  });

  test('commitFrom with equal states adds no history entry', () => {
    const h = createHistory([{ id: 'a', x: 0 }]);
    const base = h.state;
    h.commitFrom(base, [{ id: 'a', x: 0 }]);
    expect(h.canUndo).toBe(false);
  });

  test('history limit drops the oldest entries', () => {
    const h = createHistory([0], 3);
    h.commit([1]);
    h.commit([2]);
    h.commit([3]);
    h.commit([4]);
    expect(h.depth).toBe(3);
    expect(h.undo()).toEqual([3]);
    expect(h.undo()).toEqual([2]);
    expect(h.undo()).toEqual([1]);
    expect(h.undo()).toBeNull();
  });

  test('reset clears past and future', () => {
    const h = createHistory([1]);
    h.commit([2]);
    h.undo();
    h.reset([9]);
    expect(h.state).toEqual([9]);
    expect(h.canUndo).toBe(false);
    expect(h.canRedo).toBe(false);
  });
});
