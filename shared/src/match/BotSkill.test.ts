import { describe, expect, it } from 'vitest';
import { Match, type MatchPlayer } from './Match';
import { BotBrain } from './bot';
import { MATCH } from '../constants';
import { applySettingsPatch, defaultSettings, sanitizeSettingsPatch } from '../gameRules/lobby';
import type { BotSkill } from '../types';

const P = (id: string, isBot = false): MatchPlayer => ({ id, name: id, team: null, isBot });
const seeded = (seed: number) => () => {
  seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

/** Damage a bot does to a player who never moves or shoots back, over its first few turns. */
function damageIn(skill: BotSkill, seed: number, botTurns = 5): number {
  const cfg = applySettingsPatch(defaultSettings(), { turnSeconds: 0, wind: true, mapId: 'desert', botSkill: skill });
  const m = new Match([P('h'), P('bot', true)], cfg, seeded(seed));
  const brain = new BotBrain(seeded(seed * 29), skill);
  const seen = new Set<number>();
  for (let i = 0; i < 30 * 400 && m.phase !== 'over'; i += 1) {
    if (m.current === 'h' && m.phase === 'aiming') m.endTurn('h');
    if (m.current === 'bot' && m.phase === 'aiming') {
      seen.add(m.peek().turn);
      if (seen.size > botTurns) break;
    }
    brain.update(m, 'bot', 1 / 30);
    m.tick(1 / 30);
  }
  const h = m.peek().tanks.find((t) => t.id === 'h')!;
  return MATCH.maxHp - h.hp;
}

describe('bot skill', () => {
  it('the lobby accepts easy, normal and hard and drops anything else', () => {
    expect(sanitizeSettingsPatch({ botSkill: 'hard' })).toEqual({ botSkill: 'hard' });
    expect(sanitizeSettingsPatch({ botSkill: 'godlike' })).toEqual({});
    expect(defaultSettings().botSkill).toBe('normal');
  });

  it('a hard bot hurts an idle player more than an easy one, on average', () => {
    const seeds = [1, 2, 3, 4, 5, 6, 7, 8];
    const total = (s: BotSkill) => seeds.reduce((a, seed) => a + damageIn(s, seed), 0);
    expect(total('hard')).toBeGreaterThan(total('easy'));
  });
});
