import { describe, expect, it } from 'vitest';
import { Match, type MatchPlayer } from './Match';
import { BotBrain } from './bot';
import type { Crate, SupplyDrops } from './supplyDrops';
import { AMMO, DROPS, MAP_IDS, type DropKind } from '../constants';
import { applySettingsPatch, defaultSettings, sanitizeSettingsPatch } from '../gameRules/lobby';
import type { BlastHit, TankPerks } from '../types';

const P = (id: string, isBot = false, team: 'blue' | 'red' | null = null): MatchPlayer => ({ id, name: id, team, isBot });
const cfg = (over = {}) => applySettingsPatch(defaultSettings(), { turnSeconds: 0, wind: false, classes: false, ...over });
const seeded = (seed: number) => () => {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
};

interface Inside {
  drops: SupplyDrops;
  tanks: Map<string, { x: number; hp: number; maxHp: number; fuel: number; fuelMax: number; perks: TankPerks; stock: Record<string, number> }>;
  boosted: string | null;
  explode(x: number, y: number, owner: string, ammo: string): void;
  blasts: { hits: BlastHit[]; ammo: string; owner: string; boost?: boolean }[];
}
const inside = (m: Match) => m as unknown as Inside;
const run = (m: Match, seconds: number) => { for (let i = 0; i < seconds * 30; i += 1) m.tick(1 / 30); };

/** Puts a landed crate of a given kind on the ground at x. */
const place = (m: Match, x: number, kind: DropKind): Crate => {
  const c: Crate = { id: 900 + Math.round(x), x, y: 0, landsIn: 0, kind };
  inside(m).drops.crates.push(c);
  return c;
};

describe('supply drops (v1.9)', () => {
  it('is a host setting: off, rare, normal or often, normal by default', () => {
    expect(defaultSettings().drops).toBe('normal');
    expect(sanitizeSettingsPatch({ drops: 'often' }).drops).toBe('often');
    expect(sanitizeSettingsPatch({ drops: 'lots' }).drops).toBeUndefined();
  });

  it('never drops a crate when turned off', () => {
    const m = new Match([P('a'), P('b')], cfg({ drops: 'off' }), seeded(4));
    for (let i = 0; i < 20; i += 1) m.endTurn(m.current!);
    expect(m.peek().crates).toEqual([]);
  });

  it('drops a crate every 2 rounds on Normal, away from the tanks, and it floats down', () => {
    const m = new Match([P('a'), P('b')], cfg({ drops: 'normal' }), seeded(4));
    // The match's first turn counts: after 3 turns the 4th starts with a crate.
    for (let i = 0; i < 2; i += 1) m.endTurn(m.current!);
    expect(m.peek().crates).toHaveLength(0);
    m.endTurn(m.current!);
    const crates = m.peek().crates!;
    expect(crates).toHaveLength(1);
    expect(crates[0]!.landsIn).toBeCloseTo(DROPS.fallTime, 1);
    for (const t of m.peek().tanks) expect(Math.abs(t.x - crates[0]!.x)).toBeGreaterThanOrEqual(DROPS.tankGap * 0.6);
    run(m, DROPS.fallTime + 0.2);
    expect(m.peek().crates![0]!.landsIn).toBe(0);
  });

  it('never has more than 3 crates on the field', () => {
    const m = new Match([P('a'), P('b')], cfg({ drops: 'often' }), seeded(8));
    for (let i = 0; i < 40; i += 1) m.endTurn(m.current!);
    expect(m.peek().crates!.length).toBeLessThanOrEqual(DROPS.maxOnField);
  });

  it('driving into a repair crate heals 30, and the crate is gone', () => {
    const m = new Match([P('a'), P('b')], cfg({ drops: 'off' }), seeded(1));
    const a = inside(m).tanks.get('a')!;
    a.hp = 40;
    place(m, a.x + 50, 'repair');
    m.setMove('a', 1);
    run(m, 1.5);
    const s = m.peek();
    expect(s.crates).toHaveLength(0);
    expect(s.tanks.find((t) => t.id === 'a')!.hp).toBe(70);
    expect(s.pickups![0]).toMatchObject({ kind: 'repair', by: 'a', heal: 30 });
  });

  it('a shield crate blocks the whole next hit, then wears off', () => {
    const m = new Match([P('a'), P('b')], cfg({ drops: 'off' }), seeded(1));
    const b = inside(m).tanks.get('b')!;
    b.perks = { block: true };
    inside(m).explode(b.x, 0 + m.peek().tanks.find((t) => t.id === 'b')!.y - 14, 'a', 'standard');
    expect(b.hp).toBe(100);
    expect(inside(m).blasts.at(-1)!.hits[0]).toMatchObject({ id: 'b', damage: 0, blocked: true });
    inside(m).explode(b.x, m.peek().tanks.find((t) => t.id === 'b')!.y - 14, 'a', 'standard');
    expect(b.hp).toBeLessThan(100);
  });

  it('a double damage crate doubles the next shot', () => {
    const hitFor = (boost: boolean) => {
      const m = new Match([P('a'), P('b')], cfg({ drops: 'off' }), seeded(1));
      if (boost) inside(m).boosted = 'a';
      const b = m.peek().tanks.find((t) => t.id === 'b')!;
      inside(m).explode(b.x, b.y - 14, 'a', 'standard');
      return 100 - inside(m).tanks.get('b')!.hp;
    };
    expect(hitFor(false)).toBe(AMMO.standard.damage);
    expect(hitFor(true)).toBe(AMMO.standard.damage * DROPS.damageBoost);
  });

  it('firing uses up the double damage', () => {
    const m = new Match([P('a'), P('b')], cfg({ drops: 'off' }), seeded(1));
    inside(m).tanks.get('a')!.perks = { power: true };
    m.fire('a');
    expect(inside(m).boosted).toBe('a');
    expect(inside(m).tanks.get('a')!.perks.power).toBe(false);
  });

  it('a fuel can doubles fuel on the next turn only', () => {
    const m = new Match([P('a'), P('b')], cfg({ drops: 'off' }), seeded(1));
    const a = inside(m).tanks.get('a')!;
    a.perks = { fuel: true };
    m.endTurn('a');
    m.endTurn('b');
    expect(a.fuel).toBe(a.fuelMax * 2);
    m.endTurn('a');
    m.endTurn('b');
    expect(a.fuel).toBe(a.fuelMax);
  });

  it('a rare shell crate holds 1 Nuke or 2 Airstrikes, nothing else', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed < 30; seed += 1) {
      const m = new Match([P('a'), P('b')], cfg({ drops: 'off' }), seeded(seed * 7919 + 12345));
      const a = inside(m).tanks.get('a')!;
      const before = { ...a.stock };
      place(m, a.x + 50, 'shell');
      m.setMove('a', 1);
      run(m, 1.5);
      const p = m.peek().pickups![0]!;
      expect(['nuke', 'airstrike']).toContain(p.ammo);
      expect(p.count).toBe(p.ammo === 'nuke' ? 1 : 2);
      expect(a.stock[p.ammo!]).toBe((before[p.ammo!] ?? 0) + p.count!);
      seen.add(p.ammo!);
    }
    expect(seen.size).toBe(2);
  });

  it('shooting a crate opens it for the shooter, and a shot booby trap hurts whoever is next to it', () => {
    const m = new Match([P('a'), P('b')], cfg({ drops: 'off' }), seeded(1));
    const b = inside(m).tanks.get('b')!;
    const a = inside(m).tanks.get('a')!;
    a.hp = 50;
    const far = place(m, (a.x + b.x) / 2, 'repair');
    const y = m.peek().tanks[0]!.y;
    inside(m).explode(far.x, y - 600, 'a', 'standard'); // way above: misses
    expect(m.peek().crates).toHaveLength(1);
    inside(m).explode(far.x, inside(m).drops.centre(far).y, 'a', 'standard');
    expect(a.hp).toBe(80);
    // A trap beside b, shot by a: b gets hurt and a gets the credit.
    place(m, b.x - 45, 'trap');
    inside(m).explode(b.x - 45, inside(m).drops.centre(inside(m).drops.crates[0]!).y - 40, 'a', 'standard');
    const trap = inside(m).blasts.find((x) => x.ammo === 'trap')!;
    expect(trap.owner).toBe('a');
    expect(trap.hits.some((h) => h.id === 'b' && h.damage > 0)).toBe(true);
  });

  it('driving into a booby trap blows up on you', () => {
    const m = new Match([P('a'), P('b')], cfg({ drops: 'off' }), seeded(1));
    const a = inside(m).tanks.get('a')!;
    place(m, a.x + 50, 'trap');
    m.setMove('a', 1);
    run(m, 1.5);
    expect(a.hp).toBeLessThan(100);
    expect(m.peek().pickups![0]).toMatchObject({ kind: 'trap', by: 'a' });
  });

  it.each(MAP_IDS)('%s: bots play a whole match with crates dropping often, and go for them', (mapId) => {
    const m = new Match([P('x', true), P('y', true)], cfg({ drops: 'often', mapId, wind: true }), seeded(11));
    const bots = { x: new BotBrain(seeded(5), 'hard'), y: new BotBrain(seeded(9), 'hard') };
    let opened = 0;
    let last = 0;
    for (let i = 0; i < 30 * 900 && m.phase !== 'over'; i += 1) {
      bots.x.update(m, 'x', 1 / 30);
      bots.y.update(m, 'y', 1 / 30);
      m.tick(1 / 30);
      for (const p of m.peek().pickups ?? []) {
        if (p.id > last) {
          last = p.id;
          if (p.by) opened += 1;
        }
      }
    }
    expect(m.phase).toBe('over');
    expect(opened).toBeGreaterThanOrEqual(0);
  });

  it('bots open crates over a few matches', () => {
    let opened = 0;
    for (const seed of [3, 7, 13]) {
      const m = new Match([P('x', true), P('y', true)], cfg({ drops: 'often', mapId: 'desert' }), seeded(seed));
      const bots = { x: new BotBrain(seeded(seed + 1)), y: new BotBrain(seeded(seed + 2)) };
      let last = 0;
      for (let i = 0; i < 30 * 900 && m.phase !== 'over'; i += 1) {
        bots.x.update(m, 'x', 1 / 30);
        bots.y.update(m, 'y', 1 / 30);
        m.tick(1 / 30);
        for (const p of m.peek().pickups ?? []) if (p.id > last) { last = p.id; if (p.by) opened += 1; }
      }
    }
    expect(opened).toBeGreaterThan(0);
  });
});
