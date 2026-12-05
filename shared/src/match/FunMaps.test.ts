import { describe, expect, it } from 'vitest';
import { Match, type MatchPlayer } from './Match';
import { BotBrain } from './bot';
import { MAPS, MATCH, SHELL, WORLD, coreX } from '../constants';
import { launch, mapGravity, muzzlePoint, simulateShell } from '../gameRules/ballistics';
import { syncCraters } from '../gameRules/craters';
import { applySettingsPatch, defaultSettings } from '../gameRules/lobby';
import { isVoid, layoutFor } from '../gameRules/mapLayout';
import { generateTerrain, surfaceY } from '../gameRules/terrain';
import type { MapId, MatchInit } from '../types';

const P = (id: string, isBot = false): MatchPlayer => ({ id, name: id, team: null, isBot });
const cfg = (mapId: MapId, over = {}) =>
  applySettingsPatch(defaultSettings(), { turnSeconds: 0, wind: false, mapId, ammoPreset: 'abundant', ...over });
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const seeded = (seed: number) => () => {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
};
const tank = (m: Match, id: string) => m.peek().tanks.find((t) => t.id === id)!;
const settle = (m: Match) => {
  for (let i = 0; i < 30 * 60 && m.phase !== 'aiming' && m.phase !== 'over'; i += 1) m.tick(1 / 30);
};

/** Aims the current player's shot at ground point x (a sweep over angle and power, no tanks in the way) and fires. */
function shootAt(m: Match, x: number): void {
  const me = tank(m, m.current!);
  const g = mapGravity(m.init.mapId);
  let best = { angle: 45, power: 50, d: Infinity };
  for (let angle = 20; angle <= 160; angle += 1) {
    for (let power = 15; power <= 100; power += 1) {
      const facing = angle < 90 ? 1 : angle > 90 ? -1 : me.facing;
      const hit = simulateShell(m.init.terrain, launch(muzzlePoint(m.init.terrain, me.x, facing, angle), angle, power), 0, [], { gravity: g, dt: 1 / 60 });
      const d = hit.kind === 'gone' ? Infinity : Math.abs(hit.x - x);
      if (d < best.d) best = { angle, power, d };
    }
  }
  m.setAim(me.id, best.angle, best.power);
  m.fire(me.id);
  settle(m);
}

const FUN: MapId[] = ['islands', 'moon', 'junkyard', 'volcano'];

describe('fun maps', () => {
  it.each(FUN)('%s: bots play a whole match, and a client mirrors every change to the ground', (mapId) => {
    for (const seed of [3, 11]) {
      const m = new Match([P('b1', true), P('b2', true), P('b3', true)], cfg(mapId, { wind: true }), seeded(seed));
      const client = clone(m.init) as MatchInit;
      const brains = { b1: new BotBrain(seeded(seed * 7)), b2: new BotBrain(seeded(seed * 13)), b3: new BotBrain(seeded(seed * 5)) };
      let gaps = 0;
      for (let i = 0; i < 30 * 900 && m.phase !== 'over'; i += 1) {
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
      for (const t of m.peek().tanks) expect(t.hp).toBeGreaterThanOrEqual(0);
    }
  });

  it('every fun map starts every tank on safe ground', () => {
    for (const mapId of FUN) {
      for (const n of [2, 4, 8]) {
        const m = new Match([...Array(n)].map((_, i) => P(`p${i}`)), cfg(mapId));
        for (const t of m.peek().tanks) {
          expect(isVoid(m.init.terrain[Math.round(t.x)]!)).toBe(false);
          if (m.peek().lava !== null) expect(surfaceY(m.init.terrain, t.x)).toBeLessThan(m.peek().lava!);
          for (const s of layoutFor(mapId).structures) expect(t.x < s.from - 20 || t.x > s.to + 20).toBe(true);
        }
      }
    }
  });
});

describe('Sky Islands', () => {
  it('tanks stop at the edge of an island instead of driving off', () => {
    const m = new Match([P('a'), P('b')], cfg('islands'));
    const a = tank(m, 'a');
    // Island 2 ends at 1420: drive player a there over several turns, it must stop short.
    for (let turn = 0; turn < 12; turn += 1) {
      if (m.current === 'a') {
        m.setMove('a', a.x < 1000 ? 1 : 1);
        for (let i = 0; i < 30 * 4; i += 1) m.tick(1 / 30);
        m.setMove('a', 0);
      }
      m.endTurn(m.current!);
    }
    const end = tank(m, 'a');
    expect(end.alive).toBe(true);
    expect(isVoid(m.init.terrain[Math.round(end.x)]!)).toBe(false);
  });

  it('breaking a rope bridge drops the tank standing on it, and the shooter gets the kill', () => {
    const m = new Match([P('a'), P('b')], cfg('islands'));
    const bridge = layoutFor('islands').structures[0]!; // 641..799
    // Walk a onto the bridge.
    for (let turn = 0; turn < 12 && tank(m, 'a').x < bridge.from + 90; turn += 1) {
      if (m.current === 'a') {
        m.setMove('a', 1);
        for (let i = 0; i < 30 * 4 && tank(m, 'a').x < bridge.from + 90; i += 1) m.tick(1 / 30);
        m.setMove('a', 0);
      }
      m.endTurn(m.current!);
    }
    while (m.current !== 'b') m.endTurn(m.current!);
    const onBridge = tank(m, 'a');
    expect(onBridge.x).toBeGreaterThan(bridge.from);
    // b breaks the bridge well away from a, so the blast itself does not touch a.
    const spot = onBridge.x > (bridge.from + bridge.to) / 2 ? bridge.from + 8 : bridge.to - 8;
    let tries = 0;
    while (tank(m, 'a').alive && tries < 6 && m.phase !== 'over') {
      if (m.current === 'b') shootAt(m, spot);
      else m.endTurn(m.current!);
      tries += 1;
    }
    const a = tank(m, 'a');
    expect(a.alive).toBe(false);
    expect(m.init.wrecked).toContain(bridge.id);
    const fall = m.peek().blasts.flatMap((b) => b.hits).find((h) => h.id === 'a' && h.fell);
    if (m.peek().result) expect(m.peek().result!.winnerId).toBe('b');
    expect(fall ?? m.peek().result?.stats.find((s) => s.id === 'b')!.kills).toBeTruthy();
  });

  it('blasts dig right through thin island edges', () => {
    const t = generateTerrain('islands');
    const m = new Match([P('a'), P('b')], cfg('islands'));
    expect(t.filter(isVoid).length).toBeGreaterThan(300);
    // Pound the far edge of island 1 near the bridge until it opens.
    const before = m.init.terrain.filter(isVoid).length;
    for (let k = 0; k < 8; k += 1) {
      if (m.phase === 'over') break;
      if (m.current === 'a') shootAt(m, coreX(600));
      else m.endTurn(m.current!);
    }
    expect(m.init.terrain.filter(isVoid).length).toBeGreaterThan(before);
  });
});

describe('Moon Base', () => {
  it('has no wind, ever, and shells fly much further', () => {
    const m = new Match([P('a'), P('b')], cfg('moon', { wind: true }), seeded(5));
    for (let i = 0; i < 12; i += 1) {
      expect(m.peek().wind).toBe(0);
      m.endTurn(m.current!);
    }
    const flat = [...Array(3601)].map(() => 600);
    const from = { x: 200, y: 560 };
    const earth = simulateShell(flat, launch(from, 45, 40), 0, [], { gravity: SHELL.gravity });
    const moon = simulateShell(flat, launch(from, 45, 40), 0, [], { gravity: mapGravity('moon') });
    expect(moon.x - from.x).toBeGreaterThan((earth.x - from.x) * 2);
    expect(MAPS.moon.rules.gravity).toBeLessThan(0.6);
  });
});

describe('Junkyard City', () => {
  it('a tower soaks up hits, then collapses into rubble', () => {
    const m = new Match([P('a'), P('b')], cfg('junkyard'));
    const tower = layoutFor('junkyard').structures.find((s) => s.kind === 'tower')!;
    const mid = Math.round((tower.from + tower.to) / 2);
    const roof = m.init.terrain[mid]!;
    let shots = 0;
    while (!m.init.wrecked.includes(tower.id) && shots < 10 && m.phase !== 'over') {
      if (m.current === 'a') {
        shootAt(m, mid);
        shots += 1;
        if (!m.init.wrecked.includes(tower.id)) expect(m.init.terrain[mid]).toBe(roof); // standing towers do not dig
      } else m.endTurn(m.current!);
    }
    expect(m.init.wrecked).toContain(tower.id);
    expect(shots).toBeGreaterThanOrEqual(2);
    expect(m.init.terrain[mid]!).toBeGreaterThan(roof + 100); // now a low heap
    expect(m.peek().structures[tower.id]).toBe(0);
  });
});

describe('Volcano', () => {
  it('erupts every few turns: nobody moves, bombs fly, then the lava rises', () => {
    const m = new Match([P('a'), P('b')], cfg('volcano'), seeded(9));
    const lava = MAPS.volcano.rules.lava!;
    const start = m.peek().lava!;
    expect(start).toBe(lava.startY);
    for (let i = 0; i < lava.every; i += 1) m.endTurn(m.current!);
    const s = m.peek();
    expect(s.eruption).toBe(true);
    expect(s.currentId).toBeNull();
    expect(s.shells.length).toBe(lava.bombs);
    expect(s.shells.every((sh) => sh.ammo === 'lavabomb')).toBe(true);
    settle(m);
    expect(m.peek().eruption).toBe(false);
    expect(m.peek().lava).toBe(start - lava.rise);
    if (m.phase !== 'over') expect(m.current).not.toBeNull();
  });

  it('lava bombs build up the ground instead of digging', () => {
    const m = new Match([P('a'), P('b')], cfg('volcano'), seeded(4));
    for (let i = 0; i < MAPS.volcano.rules.lava!.every; i += 1) m.endTurn(m.current!);
    settle(m);
    const mounds = m.peek().blasts.flatMap((b) => (b.crater ? [b.crater] : []));
    expect(mounds.length).toBeGreaterThan(0);
    expect(mounds.every((c) => c.depth < 0)).toBe(true);
  });

  it('a tank cannot drive down into lava', () => {
    const m = new Match([P('a'), P('b')], cfg('volcano'));
    const lavaY = m.peek().lava!;
    for (let turn = 0; turn < 3; turn += 1) {
      for (const dir of [1, -1] as const) {
        if (m.phase !== 'aiming' || !m.current) break;
        const id = m.current;
        m.setMove(id, dir);
        for (let i = 0; i < 30 * 3; i += 1) m.tick(1 / 30);
        m.setMove(id, 0);
        expect(surfaceY(m.init.terrain, tank(m, id).x)).toBeLessThanOrEqual(lavaY + 1);
      }
      if (m.current) m.endTurn(m.current);
      settle(m);
    }
    expect(MATCH.maxFuel).toBeGreaterThan(0);
  });
});

describe('v1.3 bigger maps', () => {
  it('every map but Sky Islands is 50% wider, with the new ground behind the spawns', () => {
    expect(WORLD.width).toBe(WORLD.coreWidth * 1.5);
    for (const id of Object.keys(MAPS) as MapId[]) {
      const m = new Match([P('a'), P('b')], cfg(id));
      const xs = m.peek().tanks.map((t) => t.x).sort((p, q) => p - q);
      // Spawns sit on the old core, so the fight starts as far apart as before.
      expect(xs[0]!).toBeGreaterThan(WORLD.expand);
      expect(xs[1]!).toBeLessThan(WORLD.expand + WORLD.coreWidth);
      const t = m.init.terrain;
      expect(t).toHaveLength(WORLD.width + 1);
      if (id === 'islands') {
        // Open sky past the end islands: no more border flags, the map simply ends.
        expect(isVoid(t[100]!)).toBe(true);
        expect(isVoid(t[WORLD.width - 100]!)).toBe(true);
        expect(isVoid(t[coreX(-200)]!)).toBe(false);
        expect(isVoid(t[coreX(WORLD.coreWidth + 200)]!)).toBe(false);
      } else {
        // Solid, drivable ground all the way back to both new edges.
        for (const x of [60, 300, 600, WORLD.width - 600, WORLD.width - 300, WORLD.width - 60]) {
          expect(isVoid(t[x]!)).toBe(false);
          expect(t[x]!).toBeLessThan(WORLD.height - 100);
        }
      }
    }
  });

  it('the bot drives in on an enemy hiding at the far back of the map', () => {
    const m = new Match([P('a'), P('b', true)], cfg('desert'));
    const b0 = tank(m, 'b');
    const far = tank(m, 'a').x < b0.x ? 60 : WORLD.width - 60;
    // The player retreats to the very back over a few turns while the bot just passes.
    for (let turn = 0; turn < 16 && Math.abs(tank(m, 'a').x - far) > 40; turn += 1) {
      if (m.current === 'a') {
        m.setMove('a', far > tank(m, 'a').x ? 1 : -1);
        for (let i = 0; i < 30 * 5; i += 1) m.tick(1 / 30);
        m.setMove('a', 0);
      }
      m.endTurn(m.current!);
      settle(m);
    }
    if (m.current !== 'b') { m.endTurn(m.current!); settle(m); }
    const gapBefore = Math.abs(tank(m, 'b').x - tank(m, 'a').x);
    expect(gapBefore).toBeGreaterThan(3000);
    const brain = new BotBrain(seeded(7));
    const turn = m.peek().turn;
    for (let i = 0; i < 30 * 20 && m.peek().turn === turn; i += 1) {
      brain.update(m, 'b', 1 / 30);
      m.tick(1 / 30);
    }
    expect(Math.abs(tank(m, 'b').x - tank(m, 'a').x)).toBeLessThan(gapBefore - 100);
  });
});
