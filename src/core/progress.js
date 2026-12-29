/**
 * progress.js - XP, levels, challenge completion and achievements.
 * Pure functions: every change returns a new progress object.
 */

export const LEVEL_XP = 100;

export const ACHIEVEMENTS = [
  { id: 'first-stroke', title: 'First Stroke', description: 'Create your first 2D object.', icon: '✏️' },
  { id: 'three-d', title: 'Into the Third Dimension', description: 'Create your first 3D solid.', icon: '🧊' },
  { id: 'problem-solver', title: 'Problem Solver', description: 'Solve your first drawing challenge.', icon: '🎯' },
  { id: 'shape-editor', title: 'Precision Editor', description: 'Edit an object with the property panel.', icon: '🎚️' },
  { id: 'exporter', title: 'Ready to Print', description: 'Export a drawing or a 3D model.', icon: '📤' },
  { id: 'cad-master', title: 'CAD Master', description: 'Solve every drawing challenge.', icon: '🏆' },
];

export function createProgress() {
  return { xp: 0, completed: {}, achievements: {} };
}

export function sanitizeProgress(raw, validChallengeIds = null) {
  const p = createProgress();
  if (!raw || typeof raw !== 'object') return p;
  p.xp = Number.isFinite(raw.xp) && raw.xp > 0 ? Math.floor(raw.xp) : 0;
  if (raw.completed && typeof raw.completed === 'object') {
    for (const [id, value] of Object.entries(raw.completed)) {
      if (validChallengeIds && !validChallengeIds.includes(id)) continue;
      if (value) p.completed[id] = typeof value === 'string' ? value : new Date().toISOString();
    }
  }
  if (raw.achievements && typeof raw.achievements === 'object') {
    for (const [id, value] of Object.entries(raw.achievements)) {
      if (value) p.achievements[id] = typeof value === 'string' ? value : new Date().toISOString();
    }
  }
  return p;
}

export function levelInfo(xp) {
  const safe = Number.isFinite(xp) ? Math.max(0, Math.floor(xp)) : 0;
  const level = Math.floor(safe / LEVEL_XP) + 1;
  const into = safe % LEVEL_XP;
  return { level, xp: safe, into, span: LEVEL_XP, progress: into / LEVEL_XP, nextAt: level * LEVEL_XP };
}

export function isChallengeCompleted(progress, id) {
  return !!(progress && progress.completed && progress.completed[id]);
}

/**
 * Award a challenge only when the validation passed AND the challenge was not
 * awarded before. Returns { progress, awarded, already }.
 */
export function awardChallenge(progress, challenge, validation, now = new Date().toISOString()) {
  if (!validation || !validation.passed) {
    return { progress, awarded: 0, already: false };
  }
  if (isChallengeCompleted(progress, challenge.id)) {
    return { progress, awarded: 0, already: true };
  }
  const next = {
    xp: progress.xp + challenge.xp,
    completed: { ...progress.completed, [challenge.id]: now },
    achievements: { ...progress.achievements },
  };
  return { progress: next, awarded: challenge.xp, already: false };
}

export function hasAchievement(progress, id) {
  return !!(progress && progress.achievements && progress.achievements[id]);
}

/** Unlock an achievement once. Returns { progress, unlocked }. */
export function unlockAchievement(progress, id, now = new Date().toISOString()) {
  if (!ACHIEVEMENTS.some((a) => a.id === id)) return { progress, unlocked: false };
  if (hasAchievement(progress, id)) return { progress, unlocked: false };
  return {
    progress: { ...progress, achievements: { ...progress.achievements, [id]: now } },
    unlocked: true,
  };
}
