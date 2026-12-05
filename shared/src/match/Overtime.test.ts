import { describe, expect, it } from 'vitest';
import { Match, type MatchPlayer } from './Match';
import { BotBrain } from './bot';
import { OVERTIME } from '../constants';
import { applySettingsPatch, defaultSettings, sanitizeSettingsPatch } from '../gameRules/lobby';

const P = (id: string, isBot = false, team: 'blue' | 'red' | null = null): MatchPlayer => ({ id, name: id, team, isBot });
const cfg = (over = {}) => applySettingsPatch(defaultSettings(), { turnSeconds: 0, wind: false, classes: false, timeLimit: 3, ...over });
const seeded = (seed: number) => () => {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
};
const setHp = (m: Match, id: string, hp: number) => {
  (m as unknown as { tanks: Map<string, { hp: number }> }).tanks.get(id)!.hp = hp;
};
/** Passes turns without shooting until the clock runs out. */
const runOutClock = (m: Match) => {
  for (let i = 0; i < 30 * 200 && m.phase !== 'overtime' && m.phase !== 'over'; i += 1) {
    if (i % 150 === 0 && m.current) m.endTurn(m.current);
    m.tick(1 / 30);
  }
};

describe('match time limit (v1.4)', () => {
  it('is off by default and only takes the listed choices', () => {
    expect(defaultSettings().timeLimit).toBe(0);
    expect(sanitizeSettingsPatch({ timeLimit: 5 }).timeLimit).toBe(5);
    expect(sanitizeSettingsPatch({ timeLimit: 7 }).timeLimit).toBeUndefined();
    const m = new Match([P('a'), P('b')], cfg({ timeLimit: 0 }));
    expect(m.peek().clock).toBeNull();
  });

  it('counts down, then freezes everyone and drains every tank at the same rate', () => {
    const m = new Match([P('a'), P('b'), P('c')], cfg());
    expect(m.peek().clock).toBe(180);
    runOutClock(m);
    const s = m.peek();
    expect(s.phase).toBe('overtime');
    expect(s.clock).toBe(0);
    expect(s.currentId).toBeNull();
    // Nobody can act.
    expect(m.fire('a')).toBe(false);
    expect(m.setMove('b', 1)).toBe(false);
    const hp0 = s.tanks.map((t) => t.hp);
    for (let i = 0; i < 30 * 2.05; i += 1) m.tick(1 / 30);
    const hp1 = m.peek().tanks.map((t) => t.hp);
    // v1.5: a steady drain, not steps: 2.05 seconds takes 20.5 health, give or take rounding.
    hp0.forEach((h, i) => expect(h - hp1[i]!).toBeCloseTo(OVERTIME.drain * 2.05, 0));
  });

  it('drains 10 health a second, smoothly (v1.5)', () => {
    expect(OVERTIME.drain).toBe(10);
    const m = new Match([P('a'), P('b')], cfg());
    runOutClock(m);
    const hp = () => m.peek().tanks.find((t) => t.id === 'a')!.hp;
    const start = hp();
    // A tenth of a second in, it has already gone down by about 1 (not waiting a whole second).
    for (let i = 0; i < 3; i += 1) m.tick(1 / 30);
    expect(start - hp()).toBeGreaterThan(0.5);
    expect(start - hp()).toBeLessThan(1.5);
    // And every frame it goes down a bit more.
    let last = hp();
    for (let i = 0; i < 10; i += 1) {
      m.tick(1 / 30);
      expect(hp()).toBeLessThan(last);
      last = hp();
    }
  });

  it('the tank with the most health left wins', () => {
    const m = new Match([P('a'), P('b'), P('c')], cfg());
    runOutClock(m);
    setHp(m, 'a', 40);
    setHp(m, 'b', 70);
    setHp(m, 'c', 20);
    for (let i = 0; i < 30 * 30 && m.phase !== 'over'; i += 1) m.tick(1 / 30);
    expect(m.phase).toBe('over');
    expect(m.peek().result!.winnerId).toBe('b');
    expect(m.peek().tanks.find((t) => t.id === 'b')!.hp).toBeGreaterThan(0);
  });

  it('tanks that run out together make a draw', () => {
    const m = new Match([P('a'), P('b')], cfg());
    runOutClock(m);
    setHp(m, 'a', 30);
    setHp(m, 'b', 30);
    for (let i = 0; i < 30 * 30 && m.phase !== 'over'; i += 1) m.tick(1 / 30);
    expect(m.peek().result!.winnerId).toBeNull();
    expect(m.peek().result!.winnerTeam).toBeNull();
  });

  it('in teams, the last team with a tank standing wins', () => {
    const m = new Match([P('a', false, 'blue'), P('b', false, 'blue'), P('c', false, 'red')], cfg({ mode: 'team' }));
    runOutClock(m);
    setHp(m, 'a', 12);
    setHp(m, 'b', 50);
    setHp(m, 'c', 40);
    for (let i = 0; i < 30 * 30 && m.phase !== 'over'; i += 1) m.tick(1 / 30);
    expect(m.peek().result!.winnerTeam).toBe('blue');
  });

  it('a shot already in the air lands before overtime starts', () => {
    const m = new Match([P('a'), P('b')], cfg());
    // Burn the clock down to the last moment of a turn, then fire.
    for (let i = 0; i < 30 * 179.9 && m.phase === 'aiming'; i += 1) {
      if (i % 150 === 149 && m.current) m.endTurn(m.current);
      m.tick(1 / 30);
    }
    expect(m.phase).toBe('aiming');
    expect(m.fire(m.current!)).toBe(true);
    m.tick(0.2);
    expect(m.peek().clock).toBe(0);
    expect(m.phase).toBe('flight'); // still landing
    for (let i = 0; i < 30 * 20 && m.phase === 'flight'; i += 1) m.tick(1 / 30);
    expect(['overtime', 'over']).toContain(m.phase);
  });

  it('bots play a timed match to the end offline', () => {
    const m = new Match([P('x', true), P('y', true)], cfg({ timeLimit: 3 }), seeded(3));
    const bots = { x: new BotBrain(seeded(5)), y: new BotBrain(seeded(9)) };
    for (let i = 0; i < 30 * 600 && m.phase !== 'over'; i += 1) {
      bots.x.update(m, 'x', 1 / 30);
      bots.y.update(m, 'y', 1 / 30);
      m.tick(1 / 30);
    }
    expect(m.phase).toBe('over');
    expect(m.peek().result!.seconds).toBeLessThanOrEqual(3 * 60 + 40);
  });
});
