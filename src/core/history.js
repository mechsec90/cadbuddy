/**
 * history.js - snapshot based undo/redo stack.
 *
 * commit(next)  : new action. Clears the redo stack.
 * commitFrom(base, next) : coalesced edit (live property edits) that records
 *                `base` as the previous state instead of the live state.
 * replace(next) : live update without creating a history entry.
 */

function clone(value) {
  return structuredClone(value);
}

export function createHistory(initialState, limit = 100) {
  let present = clone(initialState);
  let past = [];
  let future = [];

  function commit(next) {
    past.push(clone(present));
    if (past.length > limit) past.shift();
    present = clone(next);
    future = [];
    return present;
  }

  function commitFrom(base, next) {
    if (JSON.stringify(base) === JSON.stringify(next)) return present;
    past.push(clone(base));
    if (past.length > limit) past.shift();
    present = clone(next);
    future = [];
    return present;
  }

  function replace(next) {
    present = clone(next);
    return present;
  }

  function undo() {
    if (past.length === 0) return null;
    future.push(clone(present));
    present = past.pop();
    return present;
  }

  function redo() {
    if (future.length === 0) return null;
    past.push(clone(present));
    present = future.pop();
    return present;
  }

  function reset(next) {
    present = clone(next);
    past = [];
    future = [];
    return present;
  }

  return {
    get state() {
      return present;
    },
    get canUndo() {
      return past.length > 0;
    },
    get canRedo() {
      return future.length > 0;
    },
    get depth() {
      return past.length;
    },
    commit,
    commitFrom,
    replace,
    undo,
    redo,
    reset,
  };
}
