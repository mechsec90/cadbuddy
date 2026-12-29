/**
 * main.js - CADBuddy application controller.
 * Wires the 2D sketch, 3D viewer, command console, dashboard, inspector,
 * exports, persistence and learning progress together.
 */

import {
  createLine,
  createCircle,
  createRect,
  sanitizeObjects,
  patchObject,
  describeObject,
  totalLength,
} from './core/geometry.js';
import { gridStepForScale } from './core/viewport.js';
import { parseNumber, formatNumber } from './core/parser.js';
import { createHistory } from './core/history.js';
import { createCommandEngine, COMMAND_HELP } from './core/commands.js';
import { CHALLENGES, getChallenge, validateChallenge } from './core/challenges.js';
import {
  createProgress,
  sanitizeProgress,
  levelInfo,
  awardChallenge,
  unlockAchievement,
  ACHIEVEMENTS,
} from './core/progress.js';
import { toSVG, renderDrawingToCanvas, solidsToSTL } from './core/export.js';
import {
  createSolid,
  sanitizeSolids,
  patchSolid,
  nextSpawnPosition,
  solidVolume,
  solidSurfaceArea,
  SOLID_SPECS,
  SOLID_PALETTE,
  DEFAULT_SOLID_COLOR,
} from './core/solids3d.js';
import { createSketch2D, SNAP_STEP } from './ui/sketch2d.js';
import { createViewer3D } from './ui/viewer3d.js';

const STORAGE_KEY = 'cadbuddy.state.v1';
const DRAW_TOOLS = ['line', 'circle', 'rect'];

const ICONS = {
  select: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3l14 8-6 1.6L10 20z"/></svg>',
  line: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 19L19 5"/><circle cx="5" cy="19" r="1.8"/><circle cx="19" cy="5" r="1.8"/></svg>',
  circle:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/></svg>',
  rect: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="6" width="16" height="12" rx="1"/></svg>',
  box: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M12 12l8-4.5M12 12v9M12 12L4 7.5"/></svg>',
  cylinder:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><ellipse cx="12" cy="6" rx="7" ry="3"/><path d="M5 6v12c0 1.7 3.1 3 7 3s7-1.3 7-3V6"/></svg>',
  sphere:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><ellipse cx="12" cy="12" rx="8.5" ry="3.4"/><path d="M12 3.5c-2.8 2.4-2.8 14.6 0 17"/></svg>',
  cone: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l7.5 14.5h-15z"/><ellipse cx="12" cy="17.5" rx="7.5" ry="3"/></svg>',
  torus:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><ellipse cx="12" cy="12" rx="9" ry="6"/><ellipse cx="12" cy="12" rx="4" ry="2.2"/></svg>',
  plane: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9l9-5 9 5-9 5z"/><path d="M3 9v6l9 5 9-5V9"/></svg>',
  tube:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><ellipse cx="12" cy="6" rx="7" ry="3"/><ellipse cx="12" cy="6" rx="3.4" ry="1.4"/><path d="M5 6v12c0 1.7 3.1 3 7 3s7-1.3 7-3V6"/></svg>',
};

const FIELDS_2D = {
  line: [
    { key: 'x1', label: 'Start X' },
    { key: 'y1', label: 'Start Y' },
    { key: 'x2', label: 'End X' },
    { key: 'y2', label: 'End Y' },
  ],
  circle: [
    { key: 'cx', label: 'Center X' },
    { key: 'cy', label: 'Center Y' },
    { key: 'r', label: 'Radius', positive: true },
  ],
  rect: [
    { key: 'x', label: 'Left X' },
    { key: 'y', label: 'Bottom Y' },
    { key: 'width', label: 'Width', positive: true },
    { key: 'height', label: 'Height', positive: true },
  ],
};

/* ------------------------------------------------------------------ */
/* DOM references                                                      */
/* ------------------------------------------------------------------ */

const $ = (id) => document.getElementById(id);

const els = {
  boot: $('boot'),
  modeSwitch: $('modeSwitch'),
  mode2d: $('mode2d'),
  mode3d: $('mode3d'),
  xpChip: $('xpChip'),
  xpLevel: $('xpLevel'),
  xpValue: $('xpValue'),
  xpBar: $('xpBar'),
  xpBurst: $('xpBurst'),
  themeToggle: $('themeToggle'),
  panelLearnBtn: $('panelLearnBtn'),
  panelInspectBtn: $('panelInspectBtn'),
  panelLearn: $('panelLearn'),
  panelInspect: $('panelInspect'),
  drawerBackdrop: $('drawerBackdrop'),
  heroRing: $('heroRing'),
  heroLevel: $('heroLevel'),
  heroSubtitle: $('heroSubtitle'),
  heroBar: $('heroBar'),
  heroXp: $('heroXp'),
  heroNext: $('heroNext'),
  statObjects: $('statObjects'),
  statChallenges: $('statChallenges'),
  statSolids: $('statSolids'),
  statLength: $('statLength'),
  challengeList: $('challengeList'),
  challengeBadge: $('challengeBadge'),
  achievementGrid: $('achievementGrid'),
  achievementBadge: $('achievementBadge'),
  workspace2d: $('workspace2d'),
  workspace3d: $('workspace3d'),
  canvas2d: $('canvas2d'),
  canvasWrap: $('canvasWrap'),
  viewerWrap: $('viewerWrap'),
  viewer3d: $('viewer3d'),
  promptChip: $('promptChip'),
  promptChipText: $('promptChipText'),
  hudCoords: $('hudCoords'),
  hudZoom: $('hudZoom'),
  hudGrid: $('hudGrid'),
  consolePanel: $('consolePanel'),
  consoleToggle: $('consoleToggle'),
  consoleLog: $('consoleLog'),
  consoleForm: $('consoleForm'),
  consoleInput: $('consoleInput'),
  exportMenu2d: $('exportMenu2d'),
  btnUndo: $('btnUndo'),
  btnRedo: $('btnRedo'),
  btnSnap: $('btnSnap'),
  btnZoomIn: $('btnZoomIn'),
  btnZoomOut: $('btnZoomOut'),
  btnFit: $('btnFit'),
  btnDelete: $('btnDelete'),
  btnClear: $('btnClear'),
  btnExport2d: $('btnExport2d'),
  btnUndo3d: $('btnUndo3d'),
  btnRedo3d: $('btnRedo3d'),
  btnExport3d: $('btnExport3d'),
  inspectorBody: $('inspectorBody'),
  inspectorBadge: $('inspectorBadge'),
  toasts: $('toasts'),
  viewMenu3d: $('viewMenu3d'),
  btnViews3d: $('btnViews3d'),
  btnFit3d: $('btnFit3d'),
  btnFitSel3d: $('btnFitSel3d'),
  btnReset3d: $('btnReset3d'),
  btnOrtho: $('btnOrtho'),
  btnGrid3d: $('btnGrid3d'),
  btnAxes3d: $('btnAxes3d'),
  btnWire3d: $('btnWire3d'),
  btnEdges3d: $('btnEdges3d'),
};

/* ------------------------------------------------------------------ */
/* Application state                                                   */
/* ------------------------------------------------------------------ */

const app = {
  mode: '2d',
  tool: 'select',
  snap: true,
  theme: 'dark',
  activeChallenge: null,
  openHints: new Set(),
  progress: createProgress(),
  history2d: createHistory([]),
  history3d: createHistory([]),
  selected2d: null,
  selected3d: null,
  editBase: null,
  quality: 'balanced',
  view3d: { grid: true, axes: true, wireframe: false, edges: true, projection: 'persp', gizmo: 'off' },
};

let engine = null;
let sketch = null;
let viewer = null;
let saveTimer = 0;

const objectsNow = () => app.history2d.state;
const solidsNow = () => app.history3d.state;
const isMobileLayout = () => window.innerWidth <= 1080;

/* ------------------------------------------------------------------ */
/* Small DOM helpers                                                   */
/* ------------------------------------------------------------------ */

function el(tag, className = '', text = '') {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== '') node.textContent = text;
  return node;
}

function readoutRow(label, value) {
  const row = el('div', 'readout');
  row.append(el('span', '', label), el('b', '', value));
  return row;
}

/* ------------------------------------------------------------------ */
/* Persistence                                                         */
/* ------------------------------------------------------------------ */

function loadState() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (!raw || typeof raw !== 'object') return;
    app.history2d.reset(sanitizeObjects(raw.objects));
    app.history3d.reset(sanitizeSolids(raw.solids));
    app.progress = sanitizeProgress(raw.progress, CHALLENGES.map((c) => c.id));
    app.theme = raw.theme === 'light' ? 'light' : 'dark';
    app.snap = raw.snap !== false;
    app.activeChallenge = raw.activeChallenge && getChallenge(raw.activeChallenge) ? raw.activeChallenge : null;
    app.mode = raw.mode === '3d' ? '3d' : '2d';
    app.quality = ['high', 'balanced', 'low'].includes(raw.quality) ? raw.quality : 'balanced';
    const v = raw.view3d && typeof raw.view3d === 'object' ? raw.view3d : {};
    app.view3d = {
      grid: v.grid !== false,
      axes: v.axes !== false,
      wireframe: v.wireframe === true,
      edges: v.edges !== false,
      projection: v.projection === 'ortho' ? 'ortho' : 'persp',
      gizmo: ['translate', 'rotate', 'scale'].includes(v.gizmo) ? v.gizmo : 'off',
    };
  } catch (err) {
    console.warn('CADBuddy: saved state could not be loaded.', err);
  }
}

function saveNow() {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = 0;
  }
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        version: 1,
        objects: objectsNow(),
        solids: solidsNow(),
        progress: app.progress,
        theme: app.theme,
        snap: app.snap,
        activeChallenge: app.activeChallenge,
        mode: app.mode,
        quality: app.quality,
        view3d: app.view3d,
      })
    );
  } catch (err) {
    /* storage may be blocked or full; the app keeps working in memory */
  }
}

function scheduleSave() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, 250);
}

/* ------------------------------------------------------------------ */
/* Toasts, XP, achievements                                            */
/* ------------------------------------------------------------------ */

const TOAST_ICONS = { info: 'i', success: '✓', error: '!', achievement: '★' };

function toast(message, type = 'info', title = '') {
  const node = el('div', `toast toast-${type}`);
  node.setAttribute('role', type === 'error' ? 'alert' : 'status');
  const icon = el('span', 'toast-icon', TOAST_ICONS[type] || 'i');
  icon.setAttribute('aria-hidden', 'true');
  const body = el('div', 'toast-body');
  if (title) body.appendChild(el('strong', '', title));
  body.appendChild(el('span', '', message));
  const close = el('button', 'toast-close', '×');
  close.type = 'button';
  close.setAttribute('aria-label', 'Dismiss notification');
  node.append(icon, body, close);
  els.toasts.appendChild(node);
  while (els.toasts.children.length > 4) els.toasts.firstElementChild.remove();
  let removed = false;
  const remove = () => {
    if (removed) return;
    removed = true;
    node.classList.add('is-leaving');
    setTimeout(() => node.remove(), 260);
  };
  close.addEventListener('click', remove);
  setTimeout(remove, type === 'error' ? 5200 : 3600);
}

function updateXP(delta = 0, leveledUp = false) {
  const li = levelInfo(app.progress.xp);
  els.xpLevel.textContent = `Lv ${li.level}`;
  els.xpValue.textContent = `${li.xp} XP`;
  els.xpBar.style.width = `${(li.progress * 100).toFixed(1)}%`;
  els.xpChip.title = `${li.xp} XP · Level ${li.level} · ${Math.max(0, li.nextAt - li.xp)} XP to the next level`;
  if (delta > 0) {
    els.xpBurst.textContent = `+${delta} XP`;
    els.xpBurst.classList.remove('run');
    void els.xpBurst.offsetWidth;
    els.xpBurst.classList.add('run');
    els.xpChip.classList.remove('pulse');
    void els.xpChip.offsetWidth;
    els.xpChip.classList.add('pulse');
  }
  if (leveledUp) toast(`You reached Level ${li.level}! Keep drawing to earn more XP.`, 'success', 'Level up');
}

function unlock(id) {
  const res = unlockAchievement(app.progress, id);
  if (!res.unlocked) return;
  app.progress = res.progress;
  const a = ACHIEVEMENTS.find((x) => x.id === id);
  if (a) toast(a.description, 'achievement', `Achievement unlocked · ${a.title}`);
  renderAchievements(true, id);
  scheduleSave();
}

/* ------------------------------------------------------------------ */
/* Dashboard                                                           */
/* ------------------------------------------------------------------ */

function updateHero() {
  const li = levelInfo(app.progress.xp);
  els.heroLevel.textContent = String(li.level);
  els.heroRing.style.setProperty('--p', `${(li.progress * 100).toFixed(1)}%`);
  els.heroBar.style.width = `${(li.progress * 100).toFixed(1)}%`;
  els.heroXp.textContent = `${li.xp} XP`;
  els.heroNext.textContent = `${Math.max(0, li.nextAt - li.xp)} XP to Level ${li.level + 1}`;
  const solved = CHALLENGES.filter((c) => !!app.progress.completed[c.id]).length;
  els.heroSubtitle.textContent =
    solved === 0
      ? 'Solve drawing challenges to earn XP.'
      : solved >= CHALLENGES.length
        ? 'All challenges solved. You are a CAD Master!'
        : `${solved} of ${CHALLENGES.length} challenges solved. Keep going!`;
}

function updateStats() {
  const objects = objectsNow();
  const solved = CHALLENGES.filter((c) => !!app.progress.completed[c.id]).length;
  els.statObjects.textContent = String(objects.length);
  els.statChallenges.textContent = `${solved}/${CHALLENGES.length}`;
  els.statSolids.textContent = String(solidsNow().length);
  els.statLength.textContent = formatNumber(totalLength(objects), 1);
}

function renderChallenges() {
  const list = els.challengeList;
  list.textContent = '';
  const objects = objectsNow();
  let solved = 0;

  CHALLENGES.forEach((c, i) => {
    const done = !!app.progress.completed[c.id];
    if (done) solved += 1;
    const active = app.activeChallenge === c.id;
    const validation = active ? validateChallenge(c.id, objects) : null;

    const card = el('article', `challenge-card${active ? ' is-active' : ''}${done ? ' is-done' : ''}`);
    card.dataset.id = c.id;

    const head = el('div', 'challenge-head');
    const num = el('span', 'challenge-num', done ? '✓' : String(i + 1).padStart(2, '0'));
    const titles = el('div', 'challenge-titles');
    titles.append(el('h3', '', c.title), el('span', 'challenge-xp', `+${c.xp} XP`));
    head.append(num, titles);
    if (done) head.appendChild(el('span', 'challenge-done-tag', 'Completed'));
    card.appendChild(head);

    card.appendChild(el('p', 'challenge-brief', c.brief));

    if (active) {
      const steps = el('ol', 'challenge-steps');
      for (const s of c.steps) steps.appendChild(el('li', '', s));
      card.appendChild(steps);

      const checks = el('ul', 'check-list');
      checks.setAttribute('aria-label', 'Live geometry check');
      for (const ch of validation.checks) {
        const li = el('li', ch.ok ? 'ok' : '');
        const ic = el('span', 'check-icon', ch.ok ? '✓' : '');
        ic.setAttribute('aria-hidden', 'true');
        li.append(ic, el('span', '', ch.label));
        checks.appendChild(li);
      }
      card.appendChild(checks);
    }

    if (app.openHints.has(c.id)) card.appendChild(el('p', 'challenge-hint', `Hint: ${c.hint}`));

    const actions = el('div', 'challenge-actions');
    const startBtn = el('button', 'btn', active ? 'Reopen' : 'Open');
    startBtn.type = 'button';
    startBtn.addEventListener('click', () => openChallenge(c.id));

    const hintBtn = el('button', 'btn', app.openHints.has(c.id) ? 'Hide hint' : 'Hint');
    hintBtn.type = 'button';
    hintBtn.addEventListener('click', () => {
      if (app.openHints.has(c.id)) app.openHints.delete(c.id);
      else app.openHints.add(c.id);
      renderChallenges();
    });

    const checkBtn = el('button', 'btn btn-primary');
    checkBtn.type = 'button';
    if (done) {
      checkBtn.textContent = 'Completed';
      checkBtn.classList.add('is-done');
    } else if (active && validation.passed) {
      checkBtn.textContent = `Claim +${c.xp} XP`;
      checkBtn.classList.add('is-claim');
    } else {
      checkBtn.textContent = active ? 'Check drawing' : 'Check';
    }
    checkBtn.addEventListener('click', () => checkChallenge(c.id, card));

    actions.append(startBtn, hintBtn, checkBtn);
    card.appendChild(actions);
    list.appendChild(card);
  });

  els.challengeBadge.textContent = `${solved} / ${CHALLENGES.length}`;
}

function renderAchievements(justUnlocked = false, justId = null) {
  const grid = els.achievementGrid;
  grid.textContent = '';
  let count = 0;
  for (const a of ACHIEVEMENTS) {
    const unlocked = !!app.progress.achievements[a.id];
    if (unlocked) count += 1;
    const item = el(
      'div',
      `achv${unlocked ? ' is-unlocked' : ''}${justUnlocked && justId === a.id ? ' just-unlocked' : ''}`
    );
    const icon = el('span', 'achv-icon', a.icon);
    icon.setAttribute('aria-hidden', 'true');
    const text = el('div');
    text.append(el('strong', '', a.title), el('span', '', unlocked ? a.description : 'Locked · ' + a.description));
    item.append(icon, text);
    grid.appendChild(item);
  }
  els.achievementBadge.textContent = `${count} / ${ACHIEVEMENTS.length}`;
}

function renderDashboard() {
  updateHero();
  updateStats();
  renderChallenges();
  renderAchievements();
}

/* ------------------------------------------------------------------ */
/* Challenge actions                                                   */
/* ------------------------------------------------------------------ */

function openChallenge(id) {
  const c = getChallenge(id);
  if (!c) return;
  app.activeChallenge = id;
  if (app.mode !== '2d') setMode('2d');
  setTool(c.tool);
  renderChallenges();
  scheduleSave();
  toast(`${c.brief}`, 'info', `${c.title} · +${c.xp} XP`);
  if (isDrawerOpen()) setDrawer(null);
  if (window.innerWidth <= 760) {
    els.consolePanel.classList.remove('collapsed');
    els.consoleToggle.setAttribute('aria-expanded', 'true');
  }
  if (window.innerWidth > 1080) els.consoleInput.focus({ preventScroll: true });
}

function checkChallenge(id, cardEl) {
  const c = getChallenge(id);
  if (!c) return;
  // Always validate the real geometry right now. XP is only for a valid drawing.
  const validation = validateChallenge(id, objectsNow());
  if (!validation.passed) {
    const missing = validation.checks.filter((x) => !x.ok).map((x) => x.label);
    toast(
      `Not yet. ${missing[0] || 'The drawing does not match the task.'}${missing.length > 1 ? ` (+${missing.length - 1} more)` : ''}`,
      'error',
      'Drawing does not match yet'
    );
    if (app.activeChallenge !== id) {
      app.activeChallenge = id;
      renderChallenges();
      const card = els.challengeList.querySelector(`[data-id="${id}"]`);
      if (card) shakeCard(card);
    } else if (cardEl) {
      shakeCard(cardEl);
    }
    scheduleSave();
    return;
  }
  const levelBefore = levelInfo(app.progress.xp).level;
  const res = awardChallenge(app.progress, c, validation);
  if (res.awarded > 0) {
    app.progress = res.progress;
    const levelAfter = levelInfo(app.progress.xp).level;
    updateXP(res.awarded, levelAfter > levelBefore);
    unlock('problem-solver');
    if (CHALLENGES.every((ch) => !!app.progress.completed[ch.id])) unlock('cad-master');
    toast(`Geometry validated. +${res.awarded} XP earned.`, 'success', `${c.title} complete`);
    renderDashboard();
    scheduleSave();
  } else if (res.already) {
    toast('You already earned XP for this challenge. No extra XP is given.', 'info', 'Already completed');
  }
}

function shakeCard(card) {
  card.classList.remove('shake');
  void card.offsetWidth;
  card.classList.add('shake');
}

/* ------------------------------------------------------------------ */
/* 2D document operations                                              */
/* ------------------------------------------------------------------ */

function after2dChange({ flashObject = null } = {}) {
  app.editBase = null;
  updateStats();
  renderChallenges();
  renderInspector();
  updateToolbar();
  if (flashObject) sketch.flash(flashObject);
  sketch.refresh();
  scheduleSave();
}

function commitObjects(next, { select, flashObject = null } = {}) {
  app.history2d.commit(next);
  if (select !== undefined) app.selected2d = select;
  if (app.selected2d && !next.some((o) => o.id === app.selected2d)) app.selected2d = null;
  app.editBase = null;
  after2dChange({ flashObject });
}

function select2d(id) {
  if (app.selected2d === id) return;
  finalizeEdit();
  app.selected2d = id;
  renderInspector();
  updateToolbar();
  sketch.refresh();
}

function moveObject2d(id, moved) {
  const next = objectsNow().map((o) => (o.id === id ? { ...moved } : o));
  commitObjects(next, { select: id });
}

function deleteSelected() {
  if (app.mode === '2d') {
    if (!app.selected2d) {
      toast('Select an object first.', 'info');
      return;
    }
    finalizeEdit();
    commitObjects(
      objectsNow().filter((o) => o.id !== app.selected2d),
      { select: null }
    );
    toast('Object deleted. Press Ctrl+Z to undo.', 'info');
  } else {
    if (!app.selected3d) {
      toast('Select a solid first.', 'info');
      return;
    }
    finalizeEdit();
    const next = solidsNow().filter((s) => s.id !== app.selected3d);
    app.selected3d = null;
    app.history3d.commit(next);
    after3dChange();
    toast('Solid deleted. Press Ctrl+Z to undo.', 'info');
  }
}

function clear2d() {
  if (objectsNow().length === 0) {
    toast('The drawing is already empty.', 'info');
    return;
  }
  if (!window.confirm('Clear all 2D objects? You can still undo this.')) return;
  commitObjects([], { select: null });
  toast('Drawing cleared. Press Ctrl+Z to undo.', 'info');
}

function undo() {
  finalizeEdit();
  if (app.mode === '2d') {
    engine.cancel(true);
    const res = app.history2d.undo();
    if (!res) {
      toast('Nothing to undo.', 'info');
      return;
    }
    if (app.selected2d && !res.some((o) => o.id === app.selected2d)) app.selected2d = null;
    app.editBase = null;
    after2dChange();
    appendLog(`Undo · ${res.length} object(s) on the drawing.`, 'info');
  } else {
    const res = app.history3d.undo();
    if (!res) {
      toast('Nothing to undo.', 'info');
      return;
    }
    if (app.selected3d && !res.some((s) => s.id === app.selected3d)) app.selected3d = null;
    app.editBase = null;
    after3dChange();
    appendLog(`Undo · ${res.length} solid(s) in the model.`, 'info');
  }
}

function redo() {
  finalizeEdit();
  if (app.mode === '2d') {
    engine.cancel(true);
    const res = app.history2d.redo();
    if (!res) {
      toast('Nothing to redo.', 'info');
      return;
    }
    if (app.selected2d && !res.some((o) => o.id === app.selected2d)) app.selected2d = null;
    app.editBase = null;
    after2dChange();
    appendLog(`Redo · ${res.length} object(s) on the drawing.`, 'info');
  } else {
    const res = app.history3d.redo();
    if (!res) {
      toast('Nothing to redo.', 'info');
      return;
    }
    if (app.selected3d && !res.some((s) => s.id === app.selected3d)) app.selected3d = null;
    app.editBase = null;
    after3dChange();
    appendLog(`Redo · ${res.length} solid(s) in the model.`, 'info');
  }
}

function updateToolbar() {
  document.querySelectorAll('#toolbar2d [data-tool]').forEach((b) => {
    const active = b.dataset.tool === app.tool;
    b.classList.toggle('is-active', active);
    b.setAttribute('aria-pressed', active ? 'true' : 'false');
  });
  els.btnSnap.classList.toggle('is-on', app.snap);
  els.btnSnap.setAttribute('aria-pressed', app.snap ? 'true' : 'false');
  els.btnSnap.title = `Grid snap (G) — ${SNAP_STEP} world units`;
  els.btnDelete.disabled = !app.selected2d;
  updateHistoryButtons();
  if (viewer) sync3dToolbar();
}

function updateHistoryButtons() {
  els.btnUndo.disabled = !app.history2d.canUndo;
  els.btnRedo.disabled = !app.history2d.canRedo;
  els.btnUndo3d.disabled = !app.history3d.canUndo;
  els.btnRedo3d.disabled = !app.history3d.canRedo;
}

function setTool(tool) {
  if (app.mode !== '2d') setMode('2d');
  finalizeEdit();
  app.tool = tool;
  if (DRAW_TOOLS.includes(tool)) engine.startCommand(tool);
  else engine.cancel(true);
  updateToolbar();
  sketch.refresh();
}

function toggleSnap(force) {
  app.snap = typeof force === 'boolean' ? force : !app.snap;
  els.btnSnap.classList.toggle('is-on', app.snap);
  toast(app.snap ? `Grid snap on: points snap to ${SNAP_STEP} world units.` : 'Grid snap off: free placement.', 'info');
  refreshHudView();
  sketch.refresh();
  scheduleSave();
}

function refreshHudView() {
  const vp = sketch.getViewport();
  updateHudView({ ...vp, gridStep: gridStepForScale(vp.scale, 16) });
}

function updateHudCoords(world) {
  if (!world) {
    els.hudCoords.textContent = 'X — · Y —';
    return;
  }
  els.hudCoords.textContent = `X ${formatNumber(world.x, 2)} · Y ${formatNumber(world.y, 2)}`;
}

function updateHudView(v) {
  els.hudZoom.textContent = `Zoom ${formatNumber(v.scale, 2)} px/unit`;
  els.hudGrid.textContent = `Grid ${formatNumber(v.gridStep)} · Snap ${app.snap ? SNAP_STEP : 'off'}`;
}

/* ------------------------------------------------------------------ */
/* 3D document operations                                              */
/* ------------------------------------------------------------------ */

function after3dChange() {
  app.editBase = null;
  viewer?.sync(solidsNow(), app.selected3d);
  updateStats();
  sync3dToolbar();
  renderInspector();
  updateHistoryButtons();
  scheduleSave();
}

function select3d(id) {
  if (app.selected3d === id) return;
  finalizeEdit();
  app.selected3d = id;
  viewer?.sync(solidsNow(), id);
  sync3dToolbar();
  renderInspector();
}

function addSolid(type) {
  const spec = SOLID_SPECS[type];
  if (!spec) return;
  const solids = solidsNow();
  const pos = nextSpawnPosition(solids);
  const count = solids.filter((s) => s.type === type).length + 1;
  const solid = createSolid(type, { x: pos.x, z: pos.z, name: `${spec.label} ${count}` });
  if (!solid) return;
  finalizeEdit();
  app.history3d.commit([...solids, solid]);
  app.selected3d = solid.id;
  unlock('three-d');
  after3dChange();
  viewer?.ensureVisible();
  toast(`${solid.name} added. Edit its dimensions in the inspector.`, 'success');
  if (isMobileLayout()) setDrawer('inspect');
}

/* 3D view controls -------------------------------------------------- */

function applyViewerOptions() {
  if (!viewer) return;
  viewer.setOptions(app.view3d);
  viewer.setProjection(app.view3d.projection);
  sync3dToolbar();
}

function sync3dToolbar() {
  const v = app.view3d;
  document.querySelectorAll('[data-gizmo]').forEach((b) => {
    const active = b.dataset.gizmo === v.gizmo;
    b.classList.toggle('is-active', active);
    b.setAttribute('aria-pressed', active ? 'true' : 'false');
  });
  els.btnOrtho.textContent = v.projection === 'ortho' ? 'Ortho' : 'Persp';
  els.btnOrtho.classList.toggle('is-on', v.projection === 'ortho');
  els.btnOrtho.setAttribute('aria-pressed', v.projection === 'ortho' ? 'true' : 'false');
  const flags = [
    [els.btnGrid3d, v.grid, 'grid'],
    [els.btnAxes3d, v.axes, 'axes'],
    [els.btnWire3d, v.wireframe, 'wireframe'],
    [els.btnEdges3d, v.edges, 'edges'],
  ];
  for (const [btn, on] of flags) {
    btn.classList.toggle('is-on', !!on);
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  }
  els.btnFitSel3d.disabled = !app.selected3d;
}

function setView3d(patch) {
  app.view3d = { ...app.view3d, ...patch };
  applyViewerOptions();
  scheduleSave();
}

function setGizmoMode(mode) {
  setView3d({ gizmo: app.view3d.gizmo === mode ? 'off' : mode });
  if (app.view3d.gizmo !== 'off' && !app.selected3d) {
    toast('Select a solid to use the transform gizmo.', 'info');
  }
}

let gizmoCommitTimer = 0;
function handleViewerTransform(id, patch) {
  const solids = solidsNow();
  const sel = solids.find((s) => s.id === id);
  if (!sel) return;
  const res = patchSolid(sel, patch);
  if (!res.ok) return;
  if (!app.editBase) app.editBase = structuredClone(solids);
  app.history3d.replace(solids.map((s) => (s.id === id ? res.solid : s)));
  viewer?.sync(solidsNow(), id);
  refreshReadouts3d(res.solid);
  updateStats();
  scheduleSave();
  if (gizmoCommitTimer) clearTimeout(gizmoCommitTimer);
  gizmoCommitTimer = setTimeout(() => {
    finalizeEdit();
    updateHistoryButtons();
    renderInspector();
  }, 450);
}

/* ------------------------------------------------------------------ */
/* Engine glue                                                         */
/* ------------------------------------------------------------------ */

function createDraftObject(draft) {
  let obj = null;
  if (draft.type === 'line') obj = createLine(draft.x1, draft.y1, draft.x2, draft.y2);
  else if (draft.type === 'circle') obj = createCircle(draft.cx, draft.cy, draft.r);
  else if (draft.type === 'rect') obj = createRect(draft.x, draft.y, draft.width, draft.height);
  if (!obj) {
    appendLog('Could not create the object: one or more values are not valid.', 'error');
    return null;
  }
  const next = [...objectsNow(), obj];
  app.history2d.commit(next);
  app.selected2d = obj.id;
  unlock('first-stroke');
  after2dChange({ flashObject: obj });
  return obj;
}

function updatePrompt(text) {
  const active = engine.isActive();
  els.promptChip.hidden = !active;
  if (active) els.promptChipText.textContent = text;
  const st = engine.getState();
  if (!active) {
    els.consoleInput.placeholder = 'Type a command or coordinate…';
  } else if (st.type === 'circle' && st.step === 2) {
    els.consoleInput.placeholder = 'Radius or point, e.g. 25 or 30,40';
  } else if (st.type === 'rect' && st.step === 2) {
    els.consoleInput.placeholder = 'Opposite corner, e.g. 60,30 or @120,60';
  } else if (st.type === 'line' && st.step === 2) {
    els.consoleInput.placeholder = 'Next point, e.g. 100,50 · @50,20 · @100<45';
  } else {
    els.consoleInput.placeholder = 'Point, e.g. 50,30 or -20,-10';
  }
}

function handleMeta(upper) {
  switch (upper) {
    case 'UNDO':
    case 'U':
      undo();
      return true;
    case 'REDO':
      redo();
      return true;
    case 'FIT':
    case 'ZOOM':
      if (app.mode === '2d') {
        sketch.fit();
        appendLog('Zoomed to fit all objects.', 'info');
      } else {
        viewer?.setView('fit');
      }
      return true;
    case 'GRID':
    case 'SNAP':
      toggleSnap();
      return true;
    case 'DELETE':
    case 'DEL':
    case 'ERASE':
      deleteSelected();
      return true;
    case 'HELP':
    case '?':
      appendLog(COMMAND_HELP, 'info');
      return true;
    case 'CLEAR':
      if (app.mode === '2d') clear2d();
      else appendLog('CLEAR works in the 2D sketch.', 'warn');
      return true;
    default:
      return false;
  }
}

function appendLog(text, kind = 'info') {
  const line = el('div', `log-line log-${kind}`);
  const now = new Date();
  const stamp = [now.getHours(), now.getMinutes(), now.getSeconds()]
    .map((n) => String(n).padStart(2, '0'))
    .join(':');
  const time = el('span', 'log-time', stamp);
  const msg = el('span', 'log-text', text);
  line.append(time, msg);
  els.consoleLog.appendChild(line);
  while (els.consoleLog.children.length > 120) els.consoleLog.firstElementChild.remove();
  els.consoleLog.scrollTop = els.consoleLog.scrollHeight;
}

/* ------------------------------------------------------------------ */
/* Inspector                                                           */
/* ------------------------------------------------------------------ */

function finalizeEdit() {
  if (!app.editBase) return;
  const base = app.editBase;
  app.editBase = null;
  if (app.mode === '2d') {
    if (JSON.stringify(base) !== JSON.stringify(app.history2d.state)) {
      app.history2d.commitFrom(base, app.history2d.state);
      updateHistoryButtons();
      unlock('shape-editor');
      scheduleSave();
    }
  } else if (JSON.stringify(base) !== JSON.stringify(app.history3d.state)) {
    app.history3d.commitFrom(base, app.history3d.state);
    updateHistoryButtons();
    unlock('shape-editor');
    scheduleSave();
  }
}

function setFieldError(input, err, msg) {
  if (msg) {
    input.classList.add('is-invalid');
    input.setAttribute('aria-invalid', 'true');
    err.textContent = msg;
  } else {
    input.classList.remove('is-invalid');
    input.removeAttribute('aria-invalid');
    err.textContent = '';
  }
}

function buildField({ key, label, value, positive = false, scope = '2d', target = 'dims', text = false }) {
  const wrap = el('label', 'field');
  wrap.appendChild(el('span', '', label));
  const input = document.createElement('input');
  input.type = 'text';
  input.inputMode = text ? 'text' : 'decimal';
  input.autocomplete = 'off';
  input.spellcheck = false;
  input.value = typeof value === 'number' ? formatNumber(value, 4) : value ?? '';
  input.dataset.key = key;
  input.setAttribute('aria-label', label);
  const err = el('em', 'field-error');
  err.setAttribute('aria-live', 'polite');
  wrap.append(input, err);
  const opts = { key, label, positive, scope, target, text };
  input.addEventListener('input', () => onFieldInput(input, err, opts));
  input.addEventListener('change', () => onFieldCommit(input));
  input.addEventListener('focus', () => input.select());
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      input.blur();
    } else if (e.key === 'Escape') {
      app.editBase = null;
      input.blur();
      renderInspector();
    }
  });
  return wrap;
}

function onFieldInput(input, err, opts) {
  const { key, label, scope, target } = opts;
  let value;
  if (opts.text) {
    if (!input.value.trim()) {
      setFieldError(input, err, `${label} is required.`);
      return;
    }
    value = input.value.trim().slice(0, 40);
  } else {
    const res = parseNumber(input.value, { label, min: 0, exclusiveMin: opts.positive });
    if (!res.ok) {
      setFieldError(input, err, res.error);
      return;
    }
    value = res.value;
  }
  setFieldError(input, err, '');

  if (scope === '2d') {
    const objects = objectsNow();
    const sel = objects.find((o) => o.id === app.selected2d);
    if (!sel) return;
    const patched = patchObject(sel, { [key]: value });
    if (!patched.ok) {
      setFieldError(input, err, patched.error);
      return;
    }
    if (!app.editBase) app.editBase = structuredClone(objects);
    app.history2d.replace(objects.map((o) => (o.id === sel.id ? patched.object : o)));
    afterLive2dEdit(patched.object);
    return;
  }

  const solids = solidsNow();
  const sel = solids.find((s) => s.id === app.selected3d);
  if (!sel) return;
  const patch = target === 'name' ? { name: value } : { [target]: { [key]: value } };
  const patched = patchSolid(sel, patch);
  if (!patched.ok) {
    setFieldError(input, err, patched.error);
    return;
  }
  if (!app.editBase) app.editBase = structuredClone(solids);
  app.history3d.replace(solids.map((s) => (s.id === sel.id ? patched.solid : s)));
  afterLive3dEdit(patched.solid);
}

function onFieldCommit(input) {
  if (input.classList.contains('is-invalid')) {
    // Editing finished with a bad value: restore the last valid geometry.
    renderInspector();
    return;
  }
  finalizeEdit();
}

function afterLive2dEdit(sel) {
  refreshReadouts2d(sel);
  updateStats();
  renderChallenges();
  sketch.requestRender();
  scheduleSave();
}

function afterLive3dEdit(sel) {
  refreshReadouts3d(sel);
  viewer?.sync(solidsNow(), app.selected3d);
  updateStats();
  scheduleSave();
}

function refreshReadouts2d(sel) {
  const rows = els.inspectorBody.querySelectorAll('.readout-list .readout b');
  if (!rows.length) return;
  const desc = describeObject(sel);
  desc.fields.forEach(([, value], i) => {
    if (rows[i]) rows[i].textContent = value;
  });
}

function sizeSummary(s) {
  const d = s.dims;
  if (s.type === 'box') return `${formatNumber(d.width)} × ${formatNumber(d.height)} × ${formatNumber(d.depth)} mm`;
  if (s.type === 'sphere') return `Ø ${formatNumber(d.radius * 2)} mm`;
  if (s.type === 'torus') return `Ø ${formatNumber((d.majorRadius + d.tubeRadius) * 2)} · tube Ø ${formatNumber(d.tubeRadius * 2)} mm`;
  if (s.type === 'plane') return `${formatNumber(d.width)} × ${formatNumber(d.depth)} × ${formatNumber(d.thickness)} mm`;
  if (s.type === 'tube') return `Ø ${formatNumber(d.outerRadius * 2)} / Ø ${formatNumber(d.innerRadius * 2)} × H ${formatNumber(d.height)} mm`;
  return `Ø ${formatNumber(d.radius * 2)} × H ${formatNumber(d.height)} mm`;
}

function refreshReadouts3d(sel) {
  const rows = els.inspectorBody.querySelectorAll('.readout-list .readout b');
  if (rows.length < 3) return;
  rows[0].textContent = sizeSummary(sel);
  rows[1].textContent = `${formatNumber(solidVolume(sel), 1)} mm³`;
  rows[2].textContent = `${formatNumber(solidSurfaceArea(sel), 1)} mm²`;
}

function renderInspector() {
  finalizeEdit();
  els.inspectorBadge.textContent = app.mode === '2d' ? '2D Sketch' : '3D Model';
  if (app.mode === '2d') renderInspector2d();
  else renderInspector3d();
}

function renderInspector2d() {
  const body = els.inspectorBody;
  body.textContent = '';
  const objects = objectsNow();
  const sel = objects.find((o) => o.id === app.selected2d) || null;

  if (!sel) {
    const card = el('div', 'inspector-card');
    const box = el('div', 'empty-state');
    const icon = el('span', 'empty-icon');
    icon.innerHTML = ICONS.select;
    box.append(
      icon,
      el('b', '', 'Nothing selected'),
      el('p', '', 'Pick the Select tool and tap an object to see and edit its exact coordinates, size and measurements.')
    );
    const tips = el('div', 'tips-box');
    tips.innerHTML =
      '<b>Quick tips</b>' +
      '<span><kbd>L</kbd> Line · <kbd>C</kbd> Circle · <kbd>R</kbd> Rectangle · <kbd>H</kbd> Pan</span>' +
      '<span><kbd>G</kbd> Grid snap · <kbd>F</kbd> Fit view · <kbd>Esc</kbd> Cancel</span>' +
      '<span><kbd>Ctrl</kbd>+<kbd>Z</kbd> Undo · <kbd>Ctrl</kbd>+<kbd>Y</kbd> Redo · <kbd>Del</kbd> Delete</span>' +
      '<span>Wheel or two fingers: zoom. Drag empty space to pan.</span>';
    card.append(box, tips);
    body.appendChild(card);
    return;
  }

  const desc = describeObject(sel);
  const card = el('div', 'inspector-card');

  const head = el('div', 'inspector-head');
  const badge = el('span', 'inspector-badge');
  badge.innerHTML = ICONS[sel.type] || ICONS.line;
  const title = el('div', 'inspector-title');
  title.append(el('strong', '', desc.kind), el('span', '', 'Selected object'));
  head.append(badge, title);
  card.appendChild(head);

  const geo = el('div', 'inspector-group');
  geo.appendChild(el('h4', '', 'Geometry · world units'));
  const grid = el('div', 'field-grid');
  for (const f of FIELDS_2D[sel.type]) {
    const value = f.key === 'width' ? sel.width : f.key === 'height' ? sel.height : sel[f.key];
    grid.appendChild(
      buildField({ key: f.key, label: f.label, value, positive: !!f.positive, scope: '2d' })
    );
  }
  geo.appendChild(grid);
  card.appendChild(geo);

  const readouts = el('div', 'readout-list');
  for (const [label, value] of desc.fields) readouts.appendChild(readoutRow(label, value));
  card.appendChild(readouts);

  const actions = el('div', 'inspector-actions');
  const del = el('button', 'btn btn-danger', 'Delete object');
  del.type = 'button';
  del.addEventListener('click', deleteSelected);
  actions.appendChild(del);
  card.appendChild(actions);

  body.appendChild(card);
}

function renderSceneExplorer(container, solids) {
  if (solids.length === 0) return;
  const card = el('div', 'inspector-card explorer-card');
  const head = el('div', 'section-head explorer-head');
  head.append(el('h3', '', 'Scene'), el('span', 'section-badge', String(solids.length)));
  card.appendChild(head);
  const list = el('ul', 'explorer-list');
  list.setAttribute('aria-label', 'Objects in the 3D scene');
  for (const s of solids) {
    const li = el('li', `explorer-row${s.id === app.selected3d ? ' is-selected' : ''}${s.hidden ? ' is-hidden' : ''}`);
    const pick = el('button', 'explorer-pick');
    pick.type = 'button';
    pick.title = `Select ${s.name}`;
    const icon = el('span', 'explorer-icon');
    icon.innerHTML = ICONS[s.type] || ICONS.box;
    pick.append(icon, el('span', 'explorer-name', s.name), el('span', 'explorer-type', SOLID_SPECS[s.type].label));
    pick.addEventListener('click', () => select3d(s.id));
    pick.addEventListener('dblclick', () => {
      select3d(s.id);
      viewer?.fitSelected();
    });
    const eye = el('button', 'explorer-btn', s.hidden ? '◌' : '◉');
    eye.type = 'button';
    eye.title = s.hidden ? 'Show solid' : 'Hide solid';
    eye.setAttribute('aria-label', eye.title);
    eye.addEventListener('click', () => toggleSolidHidden(s.id));
    li.append(pick, eye);
    list.appendChild(li);
  }
  card.appendChild(list);
  container.appendChild(card);
}

function toggleSolidHidden(id) {
  const solids = solidsNow();
  const sel = solids.find((s) => s.id === id);
  if (!sel) return;
  const res = patchSolid(sel, { hidden: !sel.hidden });
  if (!res.ok) return;
  finalizeEdit();
  app.history3d.commit(solids.map((s) => (s.id === id ? res.solid : s)));
  after3dChange();
  toast(res.solid.hidden ? `${res.solid.name} hidden.` : `${res.solid.name} shown.`, 'info');
}

function renderInspector3d() {
  const body = els.inspectorBody;
  body.textContent = '';
  const solids = solidsNow();
  const sel = solids.find((s) => s.id === app.selected3d) || null;

  renderSceneExplorer(body, solids);

  if (!sel) {
    const card = el('div', 'inspector-card');
    const box = el('div', 'empty-state');
    const icon = el('span', 'empty-icon');
    icon.innerHTML = ICONS.box;
    box.append(
      icon,
      el('b', '', solids.length ? 'No solid selected' : 'No solids yet'),
      el(
        'p',
        '',
        solids.length
          ? 'Click a solid in the 3D view to edit its dimensions, position and rotation.'
          : 'Add a box, cylinder, sphere or cone from the toolbar. Then edit its size here.'
      )
    );
    const readouts = el('div', 'readout-list');
    const totalVolume = solids.reduce((sum, s) => sum + solidVolume(s), 0);
    readouts.append(
      readoutRow('Solids', String(solids.length)),
      readoutRow('Total volume', `${formatNumber(totalVolume, 1)} mm³`)
    );
    card.append(box, readouts);
    body.appendChild(card);
    return;
  }

  const spec = SOLID_SPECS[sel.type];
  const card = el('div', 'inspector-card');

  const head = el('div', 'inspector-head');
  const badge = el('span', 'inspector-badge');
  badge.innerHTML = ICONS[sel.type] || ICONS.box;
  const title = el('div', 'inspector-title');
  title.append(el('strong', '', sel.name), el('span', '', `${spec.label} · solid`));
  head.append(badge, title);
  card.appendChild(head);

  const nameGroup = el('div', 'inspector-group');
  const nameGrid = el('div', 'field-grid');
  const nameWrap = buildField({ key: 'name', label: 'Name', value: sel.name, scope: '3d', target: 'name', text: true });
  nameWrap.style.gridColumn = '1 / -1';
  nameGrid.appendChild(nameWrap);
  nameGroup.appendChild(nameGrid);
  card.appendChild(nameGroup);

  const dimGroup = el('div', 'inspector-group');
  dimGroup.appendChild(el('h4', '', 'Dimensions · millimetres'));
  const dimGrid = el('div', 'field-grid');
  for (const d of spec.dims) {
    dimGrid.appendChild(
      buildField({ key: d.key, label: d.label, value: sel.dims[d.key], positive: true, scope: '3d', target: 'dims' })
    );
  }
  dimGroup.appendChild(dimGrid);
  card.appendChild(dimGroup);

  const xfGroup = el('div', 'inspector-group');
  xfGroup.appendChild(el('h4', '', 'Position and rotation'));
  const xfGrid = el('div', 'field-grid');
  xfGrid.append(
    buildField({ key: 'x', label: 'Position X', value: sel.position.x, scope: '3d', target: 'position' }),
    buildField({ key: 'y', label: 'Position Y', value: sel.position.y, scope: '3d', target: 'position' }),
    buildField({ key: 'z', label: 'Position Z', value: sel.position.z, scope: '3d', target: 'position' }),
    buildField({ key: 'x', label: 'Rotate X°', value: sel.rotation.x, scope: '3d', target: 'rotation' }),
    buildField({ key: 'y', label: 'Rotate Y°', value: sel.rotation.y, scope: '3d', target: 'rotation' }),
    buildField({ key: 'z', label: 'Rotate Z°', value: sel.rotation.z, scope: '3d', target: 'rotation' })
  );
  xfGroup.appendChild(xfGrid);
  card.appendChild(xfGroup);

  const styleGroup = el('div', 'inspector-group');
  styleGroup.appendChild(el('h4', '', 'Appearance'));
  const swatches = el('div', 'swatch-row');
  swatches.setAttribute('role', 'group');
  swatches.setAttribute('aria-label', 'Material colour');
  for (const preset of SOLID_PALETTE) {
    const b = el('button', `swatch${sel.color === preset.color ? ' is-on' : ''}`);
    b.type = 'button';
    b.style.setProperty('--swatch', preset.color);
    b.title = preset.label;
    b.setAttribute('aria-label', `${preset.label} colour`);
    b.addEventListener('click', () => applySolidPatch({ color: preset.color }));
    swatches.appendChild(b);
  }
  const custom = document.createElement('input');
  custom.type = 'color';
  custom.className = 'swatch-custom';
  custom.value = sel.color || DEFAULT_SOLID_COLOR;
  custom.setAttribute('aria-label', 'Custom material colour');
  custom.addEventListener('change', () => applySolidPatch({ color: custom.value }));
  swatches.appendChild(custom);
  styleGroup.appendChild(swatches);

  const visRow = el('label', 'check-row');
  const vis = document.createElement('input');
  vis.type = 'checkbox';
  vis.checked = !sel.hidden;
  vis.addEventListener('change', () => toggleSolidHidden(sel.id));
  visRow.append(vis, el('span', '', 'Visible in the viewport and in STL export'));
  styleGroup.appendChild(visRow);
  card.appendChild(styleGroup);

  const readouts = el('div', 'readout-list');
  readouts.append(
    readoutRow('Size', sizeSummary(sel)),
    readoutRow('Volume', `${formatNumber(solidVolume(sel), 1)} mm³`),
    readoutRow('Surface area', `${formatNumber(solidSurfaceArea(sel), 1)} mm²`)
  );
  card.appendChild(readouts);

  const actions = el('div', 'inspector-actions');
  const fit = el('button', 'btn', 'Fit selected');
  fit.type = 'button';
  fit.addEventListener('click', () => viewer?.fitSelected());
  const reset = el('button', 'btn', 'Reset transform');
  reset.type = 'button';
  reset.addEventListener('click', () => resetSolidTransform(sel.id));
  const del = el('button', 'btn btn-danger', 'Delete');
  del.type = 'button';
  del.addEventListener('click', deleteSelected);
  actions.append(fit, reset, del);
  card.appendChild(actions);

  body.appendChild(card);
}

function applySolidPatch(patch) {
  const solids = solidsNow();
  const sel = solids.find((s) => s.id === app.selected3d);
  if (!sel) return;
  const res = patchSolid(sel, patch);
  if (!res.ok) {
    toast(res.error, 'error');
    return;
  }
  finalizeEdit();
  app.history3d.commit(solids.map((s) => (s.id === sel.id ? res.solid : s)));
  after3dChange();
}

function resetSolidTransform(id) {
  const solids = solidsNow();
  const sel = solids.find((s) => s.id === id);
  if (!sel) return;
  const res = patchSolid(sel, { position: { y: 0 }, rotation: { x: 0, y: 0, z: 0 } });
  if (!res.ok) return;
  finalizeEdit();
  app.history3d.commit(solids.map((s) => (s.id === id ? res.solid : s)));
  after3dChange();
  toast('Rotation reset and the solid returned to the ground plane.', 'info');
}

/* ------------------------------------------------------------------ */
/* Export                                                              */
/* ------------------------------------------------------------------ */

function download(filename, data, mime) {
  const blob = data instanceof Blob ? data : new Blob([data], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function export2d(kind) {
  const objects = objectsNow();
  if (objects.length === 0) {
    toast('Nothing to export yet. Draw an object first.', 'error');
    return;
  }
  try {
    if (kind === 'svg') {
      download('cadbuddy-drawing.svg', toSVG(objects), 'image/svg+xml');
      unlock('exporter');
      toast('SVG exported with exact world units. Check your downloads.', 'success', 'Export ready');
    } else {
      const { canvas } = renderDrawingToCanvas(objects);
      canvas.toBlob((blob) => {
        if (!blob) {
          toast('PNG export failed in this browser.', 'error');
          return;
        }
        download('cadbuddy-drawing.png', blob);
        unlock('exporter');
        toast('PNG image exported. Check your downloads.', 'success', 'Export ready');
      }, 'image/png');
    }
  } catch (err) {
    toast(err && err.message ? err.message : 'Export failed.', 'error');
  }
}

function export3d() {
  const solids = solidsNow();
  if (solids.length === 0) {
    toast('No 3D model to export. Add a solid first.', 'error');
    return;
  }
  try {
    const { stl, triangleCount } = solidsToSTL(solids);
    if (!triangleCount) throw new Error('The model has no triangles to export.');
    download('cadbuddy-model.stl', stl, 'model/stl');
    unlock('exporter');
    toast(`STL exported · ${triangleCount} triangles · millimetres.`, 'success', 'Export ready');
  } catch (err) {
    toast(err && err.message ? err.message : 'STL export failed.', 'error');
  }
}

/* ------------------------------------------------------------------ */
/* Mode, theme, drawers                                                */
/* ------------------------------------------------------------------ */

function syncModeUi() {
  const mode = app.mode;
  els.modeSwitch.dataset.mode = mode;
  els.mode2d.classList.toggle('is-active', mode === '2d');
  els.mode3d.classList.toggle('is-active', mode === '3d');
  els.mode2d.setAttribute('aria-selected', mode === '2d' ? 'true' : 'false');
  els.mode3d.setAttribute('aria-selected', mode === '3d' ? 'true' : 'false');
  els.workspace2d.hidden = mode !== '2d';
  els.workspace3d.hidden = mode !== '3d';
}

function setMode(mode) {
  if (mode !== '2d' && mode !== '3d') return;
  if (mode === app.mode) return;
  finalizeEdit();
  engine.cancel(true);
  app.editBase = null;
  app.mode = mode;
  syncModeUi();
  if (mode === '3d') {
    if (viewer) {
      viewer.resize();
      viewer.sync(solidsNow(), app.selected3d);
      viewer.setOptions(app.view3d);
      viewer.setProjection(app.view3d.projection);
      viewer.start();
      viewer.fitIfUntouched();
      sync3dToolbar();
    }
  } else {
    viewer?.stop();
    sketch.resize();
    sketch.refresh();
  }
  renderInspector();
  updateToolbar();
  scheduleSave();
}

function applyTheme() {
  document.documentElement.dataset.theme = app.theme;
  els.themeToggle.textContent = app.theme === 'dark' ? '☀' : '☾';
  els.themeToggle.title = app.theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme';
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', app.theme === 'dark' ? '#080808' : '#f4f4f5');
  viewer?.setTheme();
  sketch?.refresh();
  scheduleSave();
}

function isDrawerOpen() {
  return els.panelLearn.classList.contains('is-open') || els.panelInspect.classList.contains('is-open');
}

function setDrawer(which) {
  const learnOpen = which === 'learn';
  const inspectOpen = which === 'inspect';
  els.panelLearn.classList.toggle('is-open', learnOpen);
  els.panelInspect.classList.toggle('is-open', inspectOpen);
  els.drawerBackdrop.hidden = !which;
  els.panelLearnBtn.classList.toggle('is-active', learnOpen);
  els.panelInspectBtn.classList.toggle('is-active', inspectOpen);
}

function toggleDrawer(which) {
  const currentlyOpen =
    (which === 'learn' && els.panelLearn.classList.contains('is-open')) ||
    (which === 'inspect' && els.panelInspect.classList.contains('is-open'));
  setDrawer(currentlyOpen ? null : which);
}

/* ------------------------------------------------------------------ */
/* Event wiring                                                        */
/* ------------------------------------------------------------------ */

function bindEvents() {
  // Mode switch
  els.mode2d.addEventListener('click', () => setMode('2d'));
  els.mode3d.addEventListener('click', () => setMode('3d'));

  // Theme + drawers
  els.themeToggle.addEventListener('click', () => {
    app.theme = app.theme === 'dark' ? 'light' : 'dark';
    applyTheme();
  });
  els.panelLearnBtn.addEventListener('click', () => toggleDrawer('learn'));
  els.panelInspectBtn.addEventListener('click', () => toggleDrawer('inspect'));
  els.drawerBackdrop.addEventListener('click', () => setDrawer(null));
  els.xpChip.addEventListener('click', () => {
    if (isMobileLayout()) {
      toggleDrawer('learn');
    } else {
      const li = levelInfo(app.progress.xp);
      toast(
        `${li.xp} XP · Level ${li.level} · ${Math.max(0, li.nextAt - li.xp)} XP to Level ${li.level + 1}`,
        'info',
        'Your progress'
      );
    }
  });

  // 2D toolbar
  document.querySelectorAll('#toolbar2d [data-tool]').forEach((btn) => {
    btn.addEventListener('click', () => setTool(btn.dataset.tool));
  });
  els.btnUndo.addEventListener('click', undo);
  els.btnRedo.addEventListener('click', redo);
  els.btnSnap.addEventListener('click', () => toggleSnap());
  els.btnZoomIn.addEventListener('click', () => sketch.zoomBy(1.35));
  els.btnZoomOut.addEventListener('click', () => sketch.zoomBy(1 / 1.35));
  els.btnFit.addEventListener('click', () => {
    sketch.fit();
    toast('Zoomed to fit the drawing.', 'info');
  });
  els.btnDelete.addEventListener('click', deleteSelected);
  els.btnClear.addEventListener('click', clear2d);

  // Export menu (2D)
  els.btnExport2d.addEventListener('click', () => {
    els.exportMenu2d.hidden = !els.exportMenu2d.hidden;
  });
  document.addEventListener('click', (e) => {
    if (!els.exportMenu2d.hidden && !els.exportMenu2d.contains(e.target) && !els.btnExport2d.contains(e.target)) {
      els.exportMenu2d.hidden = true;
    }
  });
  els.exportMenu2d.querySelectorAll('[data-export]').forEach((btn) => {
    btn.addEventListener('click', () => {
      els.exportMenu2d.hidden = true;
      export2d(btn.dataset.export);
    });
  });

  // 3D toolbar
  document.querySelectorAll('.add-solid').forEach((btn) => {
    btn.addEventListener('click', () => addSolid(btn.dataset.solid));
  });
  // 3D view menu
  els.btnViews3d.addEventListener('click', (e) => {
    e.stopPropagation();
    const open = els.viewMenu3d.hidden;
    els.viewMenu3d.hidden = !open;
    els.btnViews3d.setAttribute('aria-expanded', open ? 'true' : 'false');
    els.btnViews3d.classList.toggle('is-active', open);
  });
  document.addEventListener('click', (e) => {
    if (els.viewMenu3d.hidden) return;
    if (els.viewMenu3d.contains(e.target) || els.btnViews3d.contains(e.target)) return;
    els.viewMenu3d.hidden = true;
    els.btnViews3d.setAttribute('aria-expanded', 'false');
    els.btnViews3d.classList.remove('is-active');
  });
  els.viewMenu3d.querySelectorAll('[data-view]').forEach((btn) => {
    btn.addEventListener('click', () => {
      els.viewMenu3d.hidden = true;
      els.btnViews3d.setAttribute('aria-expanded', 'false');
      els.btnViews3d.classList.remove('is-active');
      viewer?.setView(btn.dataset.view);
    });
  });
  els.btnFit3d.addEventListener('click', () => viewer?.fitAll());
  els.btnFitSel3d.addEventListener('click', () => {
    if (!app.selected3d) {
      toast('Select a solid first, then fit it.', 'info');
      return;
    }
    viewer?.fitSelected();
  });
  els.btnReset3d.addEventListener('click', () => {
    viewer?.resetView();
    toast('Camera reset to the isometric view.', 'info');
  });
  document.querySelectorAll('[data-gizmo]').forEach((btn) => {
    btn.addEventListener('click', () => setGizmoMode(btn.dataset.gizmo));
  });
  els.btnOrtho.addEventListener('click', () => {
    const next = app.view3d.projection === 'ortho' ? 'persp' : 'ortho';
    setView3d({ projection: next });
    toast(next === 'ortho' ? 'Orthographic camera (no perspective distortion).' : 'Perspective camera.', 'info');
  });
  const toggles = [
    [els.btnGrid3d, 'grid'],
    [els.btnAxes3d, 'axes'],
    [els.btnWire3d, 'wireframe'],
    [els.btnEdges3d, 'edges'],
  ];
  for (const [btn, key] of toggles) {
    btn.addEventListener('click', () => setView3d({ [key]: !app.view3d[key] }));
  }
  els.btnUndo3d.addEventListener('click', undo);
  els.btnRedo3d.addEventListener('click', redo);
  els.btnExport3d.addEventListener('click', export3d);

  // Console
  els.consoleForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const text = els.consoleInput.value;
    appendLog(text, 'echo');
    engine.execute(text);
    els.consoleInput.value = '';
    if (window.innerWidth > 760) els.consoleInput.focus({ preventScroll: true });
  });
  els.consoleToggle.addEventListener('click', () => {
    const collapsed = els.consolePanel.classList.toggle('collapsed');
    els.consoleToggle.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
  });
  els.promptChip.addEventListener('click', () => {
    els.consolePanel.classList.remove('collapsed');
    els.consoleToggle.setAttribute('aria-expanded', 'true');
    els.consoleInput.focus({ preventScroll: true });
  });

  // Keyboard shortcuts
  window.addEventListener('keydown', (e) => {
    const target = e.target;
    const typing =
      target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
    const mod = e.ctrlKey || e.metaKey;
    const key = (e.key || '').toLowerCase();

    if (mod && key === 'z') {
      if (typing) return;
      e.preventDefault();
      if (e.shiftKey) redo();
      else undo();
      return;
    }
    if (mod && key === 'y') {
      if (typing) return;
      e.preventDefault();
      redo();
      return;
    }
    if (typing) {
      if (e.key === 'Escape') target.blur();
      return;
    }
    if (e.key === 'Escape') {
      if (app.mode === '2d') {
        if (sketch.hasGesture()) {
          sketch.cancelGesture();
        } else if (engine.isActive()) {
          engine.cancel();
          setTool('select');
        }
      }
      return;
    }
    if (app.mode === '2d' && !mod && !e.altKey) {
      if (key === 'v') setTool('select');
      else if (key === 'l') setTool('line');
      else if (key === 'c') setTool('circle');
      else if (key === 'r') setTool('rect');
      else if (key === 'h') setTool('pan');
      else if (key === 'g') toggleSnap();
      else if (key === 'f') sketch.fit();
      else if (key === 'delete' || key === 'backspace') {
        e.preventDefault();
        deleteSelected();
      } else if (key === '+' || key === '=') sketch.zoomBy(1.35);
      else if (key === '-' || key === '_') sketch.zoomBy(1 / 1.35);
    } else if (app.mode === '3d' && (e.key === 'Delete' || e.key === 'Backspace')) {
      e.preventDefault();
      deleteSelected();
    }
  });

  window.addEventListener('resize', () => {
    if (!isMobileLayout() && isDrawerOpen()) setDrawer(null);
    sketch?.resize();
    viewer?.resize();
  });
  window.addEventListener('pagehide', saveNow);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') saveNow();
  });
}

/* ------------------------------------------------------------------ */
/* Initialisation                                                      */
/* ------------------------------------------------------------------ */

function init() {
  loadState();
  app.tool = 'select';
  app.selected2d = null;
  app.selected3d = null;

  applyTheme();
  syncModeUi();

  engine = createCommandEngine({
    onCreate: createDraftObject,
    onLog: (text, kind) => appendLog(text, kind),
    onPrompt: (text) => updatePrompt(text),
    onChange: () => sketch?.refresh(),
    onCommandStart: (type) => {
      if (app.mode !== '2d') setMode('2d');
      if (app.tool !== type) {
        finalizeEdit();
        app.tool = type;
        updateToolbar();
      }
    },
    onMeta: (upper) => handleMeta(upper),
  });

  sketch = createSketch2D({
    canvas: els.canvas2d,
    wrap: els.canvasWrap,
    engine,
    callbacks: {
      getObjects: () => app.history2d.state,
      getSelectedId: () => app.selected2d,
      getTool: () => app.tool,
      isSnapOn: () => app.snap,
      getTheme: () => app.theme,
      onSelect: (id) => select2d(id),
      onMove: (id, moved) => moveObject2d(id, moved),
      onCursor: (world) => updateHudCoords(world),
      onView: (v) => updateHudView(v),
    },
  });

  if (window.innerWidth <= 760) {
    els.consolePanel.classList.add('collapsed');
    els.consoleToggle.setAttribute('aria-expanded', 'false');
  }

  viewer = createViewer3D(els.viewer3d, {
    onSelect: (id) => select3d(id),
    onTransform: (id, patch) => handleViewerTransform(id, patch),
    getTheme: () => app.theme,
    getQuality: () => app.quality,
  });

  bindEvents();
  applyViewerOptions();

  // Initial UI state
  updateXP();
  renderDashboard();
  updateToolbar();
  renderInspector();
  updatePrompt(engine.getPrompt());

  appendLog('CADBuddy console ready. Type HELP for the command list.', 'info');
  appendLog('Tip: LINE → 0,0 → 100,50 · Relative: @50,20 · Polar: @100<45', 'info');
  if (app.activeChallenge) {
    const c = getChallenge(app.activeChallenge);
    if (c) appendLog(`Active challenge: ${c.title} — ${c.brief}`, 'info');
  }

  // First layout pass: size the sketch, then show saved geometry.
  sketch.resize();
  if (app.mode === '3d') {
    sketch.resize();
    if (viewer) {
      viewer.resize();
      viewer.sync(solidsNow(), app.selected3d);
      viewer.start();
    }
  }
  requestAnimationFrame(() => {
    sketch.resize();
    if (objectsNow().length > 0) sketch.fit();
    if (app.mode === '3d') {
      viewer?.resize();
      viewer?.fitIfUntouched();
    }
  });

  // Hide the boot screen once the first frame is ready.
  setTimeout(() => {
    if (!els.boot) return;
    els.boot.classList.add('done');
    setTimeout(() => els.boot.remove(), 600);
  }, 520);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
