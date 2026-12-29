import { describe, expect, test } from 'bun:test';
import {
  ACHIEVEMENTS,
  LEVEL_XP,
  createProgress,
  sanitizeProgress,
  levelInfo,
  awardChallenge,
  unlockAchievement,
  isChallengeCompleted,
  hasAchievement,
} from '../src/core/progress.js';
import { CHALLENGES, validateChallenge } from '../src/core/challenges.js';
import { createLine } from '../src/core/geometry.js';

describe('levels', () => {
  test('level thresholds', () => {
    expect(levelInfo(0)).toMatchObject({ level: 1, into: 0, progress: 0, nextAt: 100 });
    expect(levelInfo(99)).toMatchObject({ level: 1, into: 99, nextAt: 100 });
    expect(levelInfo(100)).toMatchObject({ level: 2, into: 0, progress: 0 });
    expect(levelInfo(250)).toMatchObject({ level: 3, into: 50, progress: 0.5, nextAt: 300 });
    expect(levelInfo(-50).level).toBe(1);
    expect(levelInfo(NaN).xp).toBe(0);
    expect(LEVEL_XP).toBe(100);
  });
});

describe('XP awarding', () => {
  test('failed validation awards nothing and keeps progress identical', () => {
    const p = createProgress();
    const challenge = CHALLENGES[0];
    const res = awardChallenge(p, challenge, { passed: false, checks: [] });
    expect(res.awarded).toBe(0);
    expect(res.progress).toBe(p);
    expect(res.progress.xp).toBe(0);
    expect(isChallengeCompleted(res.progress, challenge.id)).toBe(false);
  });

  test('passed validation awards XP exactly once', () => {
    const challenge = CHALLENGES[0];
    const objects = [createLine(0, 0, 100, 50)];
    const validation = validateChallenge(challenge.id, objects);
    expect(validation.passed).toBe(true);

    let p = createProgress();
    const first = awardChallenge(p, challenge, validation, '2026-01-01T00:00:00.000Z');
    expect(first.awarded).toBe(challenge.xp);
    expect(first.already).toBe(false);
    expect(first.progress.xp).toBe(challenge.xp);
    expect(first.progress.completed[challenge.id]).toBe('2026-01-01T00:00:00.000Z');

    p = first.progress;
    const second = awardChallenge(p, challenge, validation);
    expect(second.awarded).toBe(0);
    expect(second.already).toBe(true);
    expect(second.progress.xp).toBe(challenge.xp);
    expect(second.progress).toBe(p);
  });

  test('awardChallenge does not mutate the input progress', () => {
    const p = createProgress();
    const challenge = CHALLENGES[0];
    const res = awardChallenge(p, challenge, { passed: true });
    expect(res.awarded).toBe(challenge.xp);
    expect(p.xp).toBe(0);
    expect(p.completed).toEqual({});
  });

  test('solving all challenges accumulates the total XP', () => {
    let p = createProgress();
    for (const c of CHALLENGES) {
      const res = awardChallenge(p, c, { passed: true });
      expect(res.awarded).toBe(c.xp);
      p = res.progress;
    }
    const total = CHALLENGES.reduce((s, c) => s + c.xp, 0);
    expect(p.xp).toBe(total);
    expect(Object.keys(p.completed).sort()).toEqual(CHALLENGES.map((c) => c.id).sort());
    // re-checking every challenge awards nothing more
    for (const c of CHALLENGES) {
      const res = awardChallenge(p, c, { passed: true });
      expect(res.awarded).toBe(0);
      expect(res.already).toBe(true);
    }
  });
});

describe('achievements', () => {
  test('unlock once and ignore unknown ids', () => {
    const p = createProgress();
    const first = unlockAchievement(p, 'first-stroke');
    expect(first.unlocked).toBe(true);
    expect(hasAchievement(first.progress, 'first-stroke')).toBe(true);
    expect(hasAchievement(p, 'first-stroke')).toBe(false);
    const again = unlockAchievement(first.progress, 'first-stroke');
    expect(again.unlocked).toBe(false);
    const unknown = unlockAchievement(first.progress, 'not-real');
    expect(unknown.unlocked).toBe(false);
    expect(unknown.progress).toBe(first.progress);
  });

  test('all achievement ids are unique with text', () => {
    const ids = ACHIEVEMENTS.map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const a of ACHIEVEMENTS) {
      expect(a.title.length).toBeGreaterThan(2);
      expect(a.description.length).toBeGreaterThan(5);
    }
  });
});

describe('sanitizeProgress (persistence safety)', () => {
  test('restores a valid snapshot', () => {
    const raw = { xp: 75.9, completed: { 'first-line': '2026-01-01' }, achievements: { 'first-stroke': true } };
    const p = sanitizeProgress(raw, ['first-line', 'relative-line']);
    expect(p.xp).toBe(75);
    expect(p.completed['first-line']).toBe('2026-01-01');
    expect(p.achievements['first-stroke']).toBeTruthy();
  });

  test('drops bad values, unknown challenges and garbage input', () => {
    const p = sanitizeProgress({
      xp: -500,
      completed: { 'first-line': true, 'fake-id': true, 'relative-line': false },
      achievements: { nope: true },
    }, ['first-line', 'relative-line']);
    expect(p.xp).toBe(0);
    expect(Object.keys(p.completed)).toEqual(['first-line']);
    expect(typeof p.completed['first-line']).toBe('string');
    expect(sanitizeProgress(null).xp).toBe(0);
    expect(sanitizeProgress('garbage')).toEqual(createProgress());
    expect(sanitizeProgress({ xp: Infinity }).xp).toBe(0);
  });
});
