import { describe, expect, it } from 'vitest';
import { Match, type MatchPlayer } from './Match';
import { BotBrain } from './bot';
import { MAPS, MAP_IDS, SOFT_DEPTH, WORLD, randomMapId } from '../constants';
import { syncCraters } from '../gameRules/craters';
import { applySettingsPatch, defaultSettings } from '../gameRules/lobby';
import { isVoid, layoutFor } from '../gameRules/mapLayout';
import { surfaceAngle, surfaceY } from '../gameRules/terrain';
import type { MapId, MatchInit, TankState, TeamId } from '../types';

const P = (id: string, isBot = false): MatchPlayer => ({ id, name: id, team: null, isBot });
const cfg = (mapId: MapId, over = {}) =>
  applySettingsPatch(defaultSettings(), { turnSeconds: 0, wind: false, mapId, ammoPreset: 'abundant', ...over });
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const seeded = (seed: number) => () => {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
};
const raw = (m: Match, id: string) => (m as unknown as { tanks: Map<string, TankState> }).tanks.get(id)!;
const place = (m: Match, id: string, x: number) => {
  const t = raw(m, id);
  t.x = x;
  t.y = surfaceY(m.init.terrain, x);
  t.angle = surfaceAngle(m.init.terrain, x);
};
const inner = (m: Match) => m as unknown as { explode(x: number, y: number, owner: string, ammo: string): void };
const tank = (m: Match, id: string) => m.peek().tanks.find((t) => t.id === id)!;

const NEW: MapId[] = ['candy', 'colosseum', 'lavalake'];

describe('v2.0 maps', () => {
  it('are in the map list, so the picker, the Armory and Random all offer them', () => {
    for (const id of NEW) expect(MAP_IDS).toContain(id);
    const seen = new Set<MapId>();
    let k = 0;
    for (let i = 0; i < 4000; i += 1) seen.add(randomMapId(() => ((k = (k + 0.6180339887) % 1))));
    for (const id of NEW) expect(seen.has(id)).toBe(true);
  });

  it.each(NEW)('%s: bots play a whole match, and a client mirrors every change to the ground', (mapId) => {
    for (const seed of [3, 11]) {
      const m = new Match([P('b1', true), P('b2', true), P('b3', true)], cfg(mapId, { wind: true }), seeded(seed));
      const client = clone(m.init) as MatchInit;
      const brains = { b1: new BotBrain(seeded(seed * 7)), b2: new BotBrain(seeded(seed * 13), 'hard'), b3: new BotBrain(seeded(seed * 5), 'easy') };
      let gaps = 0;
      for (let i = 0; i < 30 * 1200 && m.phase !== 'over'; i += 1) {
        for (const [id, b] of Object.entries(brains)) b.update(m, id, 1 / 30);
        m.tick(1 / 30);
        if (i % 3 === 0) {
          const snap = clone(m.snapshot());
          if (syncCraters(client, snap.blasts, snap.terrainVersion).gap) gaps += 1;
        }
      }
      const snap = clone(m.snapshot());
      syncCraters(client, snap.blasts, snap.terrainVersion);
      expect(m.phase).toBe('over');
      expect(gaps).toBe(0);
      expect(client.terrain).toEqual(m.init.terrain);
      expect(client.wrecked).toEqual(m.init.wrecked);
    }
  });

  it('every tank starts on safe ground: dry, and clear of pillars and where they would fall', () => {
    for (const mapId of NEW) {
      for (const n of [2, 4, 8]) {
        for (const mode of ['ffa', 'team'] as const) {
          const players = [...Array(n)].map((_, i) => ({ ...P(`p${i}`), team: mode === 'team' ? ((i % 2 ? 'red' : 'blue') as TeamId) : null }));
          const m = new Match(players, cfg(mapId, { mode }));
          for (const t of m.peek().tanks) {
            expect(isVoid(m.init.terrain[Math.round(t.x)]!)).toBe(false);
            const lava = MAPS[mapId].rules.lava;
            if (lava) expect(surfaceY(m.init.terrain, t.x)).toBeLessThan(lava.topY);
            for (const s of layoutFor(mapId).structures) {
              expect(t.x < s.from - 20 || t.x > s.to + 20).toBe(true);
              if (s.topple) expect(t.x < s.topple.from - 20 || t.x > s.topple.to + 20).toBe(true);
            }
          }
        }
      }
    }
  });
});

describe('Candy Land', () => {
  it('soft ground: the same blast digs a much bigger crater than on ordinary ground', () => {
    const dig = (mapId: MapId) => {
      const m = new Match([P('a'), P('b')], cfg(mapId));
      const x = WORLD.width / 2 - 600;
      const before = surfaceY(m.init.terrain, x);
      inner(m).explode(x, before, 'a', 'standard');
      const c = m.peek().blasts.at(-1)!.crater!;
      return { radius: c.radius, depth: c.depth, drop: surfaceY(m.init.terrain, x) - before };
    };
    const hard = dig('desert');
    const soft = dig('candy');
    expect(soft.radius).toBeCloseTo(hard.radius * 1.3, 0);
    expect(soft.depth).toBeCloseTo(hard.depth * 1.3 * SOFT_DEPTH, 0);
    expect(soft.drop).toBeGreaterThan(hard.drop * 1.6);
  });

  it('the gingerbread house blocks shots until it is smashed', () => {
    const m = new Match([P('a'), P('b')], cfg('candy'));
    const house = layoutFor('candy').structures[0]!;
    expect(house.kind).toBe('gingerbread');
    const mid = (house.from + house.to) / 2;
    for (let i = 0; i < 8 && !(m.init.wrecked ?? []).includes(house.id); i += 1) inner(m).explode(mid, house.top(mid), 'a', 'standard');
    expect(m.init.wrecked).toContain(house.id);
    expect(surfaceY(m.init.terrain, mid)).toBeGreaterThan(house.top(mid) + 40);
  });
});

describe('Ancient Colosseum', () => {
  const pillars = layoutFor('colosseum').structures;

  it('has pillars that all topple toward the middle of the arena', () => {
    expect(pillars.length).toBeGreaterThanOrEqual(6);
    for (const p of pillars) {
      expect(p.kind).toBe('pillar');
      expect(p.topple!.dir).toBe(p.from < WORLD.width / 2 ? 1 : -1);
    }
  });

  it('a pillar that comes down lies on the ground as cover and crushes the tank it lands on', () => {
    const m = new Match([P('a'), P('b'), P('c')], cfg('colosseum'));
    const p = pillars[1]!;
    const t = p.topple!;
    const lying = (t.from + t.to) / 2;
    const ground = surfaceY(m.init.terrain, lying);
    place(m, 'b', lying);
    place(m, 'c', t.dir > 0 ? p.from - 300 : p.to + 300); // well clear
    const mid = (p.from + p.to) / 2;
    for (let i = 0; i < 6 && !(m.init.wrecked ?? []).includes(p.id); i += 1) inner(m).explode(t.dir > 0 ? p.from - 4 : p.to + 4, p.top(mid) + 40, 'a', 'standard');
    expect(m.init.wrecked).toContain(p.id);
    // The fallen column is a mound where it landed; the stump is far lower than the pillar was.
    expect(surfaceY(m.init.terrain, lying)).toBeLessThan(ground - 12);
    expect(surfaceY(m.init.terrain, mid)).toBeGreaterThan(p.top(mid) + 80);
    const crushed = m.peek().blasts.flatMap((b) => b.hits).filter((h) => h.id === 'b');
    expect(crushed.reduce((a, h) => a + h.damage, 0)).toBeGreaterThanOrEqual(MAPS.colosseum.rules.crush!);
    expect(tank(m, 'c').hp).toBe(tank(m, 'c').maxHp);
  });
});

describe('Lava Lake', () => {
  it('the lava rises one step at the end of every round, up to its highest level', () => {
    const lava = MAPS.lavalake.rules.lava!;
    const m = new Match([P('a'), P('b'), P('c')], cfg('lavalake'));
    expect(m.peek().lava).toBe(lava.startY);
    const levels: number[] = [];
    for (let turn = 0; turn < 3 * 14 && m.phase === 'aiming'; turn += 1) {
      m.endTurn(m.current!);
      levels.push(m.peek().lava!);
    }
    // Three tanks: it holds for two turns and rises on the third.
    expect(levels[0]).toBe(lava.startY);
    expect(levels[1]).toBe(lava.startY);
    expect(levels[2]).toBe(lava.startY - lava.rise);
    expect(levels[5]).toBe(lava.startY - 2 * lava.rise);
    expect(Math.min(...levels)).toBe(lava.topY);
    expect(m.peek().eruption).toBe(false);
  });

  it('lava burns a tank that starts its turn in it, and the high terraces stay dry', () => {
    const lava = MAPS.lavalake.rules.lava!;
    const m = new Match([P('a'), P('b')], cfg('lavalake'));
    // The very lowest ground (the lake bed beside the island) is under the lava from the start.
    const bed = WORLD.width / 2 + 180;
    expect(surfaceY(m.init.terrain, bed)).toBeGreaterThan(lava.startY);
    place(m, 'b', bed);
    m.endTurn(m.current!);
    if (m.current !== 'b') m.endTurn(m.current!);
    expect(tank(m, 'b').hp).toBe(tank(m, 'b').maxHp - lava.burn);
    // The top terraces are above the highest the lava gets.
    expect(surfaceY(m.init.terrain, 1000)).toBeLessThan(lava.topY - 20);
    expect(surfaceY(m.init.terrain, WORLD.width - 1000)).toBeLessThan(lava.topY - 20);
  });

  it('a bot standing where the lava will reach next round climbs to higher ground', () => {
    const lava = MAPS.lavalake.rules.lava!;
    const m = new Match([P('a', true), P('b')], cfg('lavalake'), seeded(5));
    // Find a spot that is dry now but will be under the lava after the next rise.
    let x = 0;
    for (let c = WORLD.width / 2 + 300; c < WORLD.width; c += 4) {
      const y = surfaceY(m.init.terrain, c);
      if (y < lava.startY - 2 && y > lava.startY - lava.rise + 4) {
        x = c;
        break;
      }
    }
    expect(x).toBeGreaterThan(0);
    place(m, 'a', x);
    if (m.current !== 'a') m.endTurn(m.current!);
    const brain = new BotBrain(seeded(9));
    const startY = surfaceY(m.init.terrain, x);
    for (let i = 0; i < 30 * 12 && m.current === 'a' && m.phase === 'aiming'; i += 1) {
      brain.update(m, 'a', 1 / 30);
      m.tick(1 / 30);
    }
    const now = raw(m, 'a');
    expect(surfaceY(m.init.terrain, now.x)).toBeLessThan(startY - 10);
  });
});
