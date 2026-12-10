import { describe, expect, it } from 'vitest';
import { Match, type MatchPlayer } from './Match';
import { BotBrain } from './bot';
import { AMMO, DRILL, FIRE, MAP_IDS, TANK_CLASSES, WORLD, classOf, randomMapId } from '../constants';
import { launch, mapGravity, muzzlePoint, simulateShell, walkY } from '../gameRules/ballistics';
import { carveCrater, syncCraters } from '../gameRules/craters';
import { applySettingsPatch, defaultSettings, sanitizeSettingsPatch } from '../gameRules/lobby';
import { LAKE, cityBlocks, isVoid, layoutFor, structureAt } from '../gameRules/mapLayout';
import { surfaceAngle, surfaceY } from '../gameRules/terrain';
import { RoomManager } from '../rooms/RoomManager';
import type { ServerMessage } from '../protocol/messages';
import type { BlastEvent, MapId, MatchInit, TankState } from '../types';
import type { TankClassId } from '../constants';

const P = (id: string, tankClass?: TankClassId, isBot = false): MatchPlayer => ({ id, name: id, team: null, isBot, tankClass });
const cfg = (mapId: MapId = 'desert', over = {}) =>
  applySettingsPatch(defaultSettings(), { turnSeconds: 0, wind: false, mapId, ammoPreset: 'abundant', ...over });
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const seeded = (seed: number) => () => {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
};
const tank = (m: Match, id: string) => m.peek().tanks.find((t) => t.id === id)!;
/** The match's own tank object, to move it around for a test. */
const raw = (m: Match, id: string) => (m as unknown as { tanks: Map<string, TankState> }).tanks.get(id)!;
const place = (m: Match, id: string, x: number) => {
  const t = raw(m, id);
  t.x = x;
  t.y = surfaceY(m.init.terrain, x);
  t.angle = surfaceAngle(m.init.terrain, x);
};
/** Private parts of the match the tests poke at directly. */
const inner = (m: Match) => m as unknown as {
  explode(x: number, y: number, owner: string, ammo: string): void;
  ignite(x: number, owner: string, big: boolean, scale: number): void;
};
const settle = (m: Match) => {
  for (let i = 0; i < 30 * 60 && m.phase !== 'aiming' && m.phase !== 'over'; i += 1) m.tick(1 / 30);
};
const blastsOf = (m: Match, ammo: string): BlastEvent[] => m.peek().blasts.filter((b) => b.ammo === ammo);
const passTo = (m: Match, id: string) => {
  for (let i = 0; i < 12 && m.current !== id && m.phase === 'aiming'; i += 1) m.endTurn(m.current!);
};

/** Aims the current player's shot (with its class's range) to land on ground point x, and fires it. */
function shootAt(m: Match, x: number): void {
  const me = tank(m, m.current!);
  const cls = classOf(me);
  const g = mapGravity(m.init.mapId);
  let best = { angle: 45, power: 50, d: Infinity };
  for (let angle = 20; angle <= 160; angle += 1) {
    for (let power = 15; power <= 100; power += 1) {
      const facing = angle < 90 ? 1 : angle > 90 ? -1 : me.facing;
      const from = muzzlePoint(m.init.terrain, me.x, facing, angle, cls.size);
      const hit = simulateShell(m.init.terrain, launch(from, angle, power, cls.range), 0, [], { gravity: g, dt: 1 / 60 });
      const d = hit.kind === 'gone' ? Infinity : Math.abs(hit.x - x);
      if (d < best.d) best = { angle, power, d };
    }
  }
  m.setAim(me.id, best.angle, best.power);
  expect(m.fire(me.id)).toBe(true);
}

describe('Flamer (v1.5)', () => {
  it('is a short range class whose shells set the ground on fire', () => {
    expect(TANK_CLASSES.flamer.range).toBeLessThan(1);
    expect(TANK_CLASSES.flamer.ignites).toBe(true);
    const m = new Match([P('a', 'flamer'), P('b', 'standard')], cfg());
    place(m, 'b', tank(m, 'a').x + 1100);
    const target = tank(m, 'b').x - 45;
    shootAt(m, target);
    settle(m);
    const fires = m.peek().fires!;
    expect(fires).toHaveLength(1);
    expect(fires[0]!.owner).toBe('a');
    expect(Math.abs(fires[0]!.x - target)).toBeLessThan(40);
  });

  it('burns an enemy that starts its turn in the fire, never the Flamer, and goes out after a few turns', () => {
    const m = new Match([P('a', 'flamer'), P('b', 'standard')], cfg());
    const bx = tank(m, 'a').x + 900;
    place(m, 'b', bx);
    inner(m).ignite(bx, 'a', false, 1);
    // a stands in its own fire too.
    inner(m).ignite(tank(m, 'a').x, 'a', false, 1);
    const hpA = tank(m, 'a').hp;
    const hpB = tank(m, 'b').hp;
    passTo(m, 'b');
    expect(tank(m, 'b').hp).toBe(hpB - FIRE.burn);
    const burn = blastsOf(m, 'fire');
    expect(burn.at(-1)!.owner).toBe('a');
    expect(burn.at(-1)!.hits[0]!.id).toBe('b');
    passTo(m, 'a');
    expect(tank(m, 'a').hp).toBe(hpA);
    for (let i = 0; i < FIRE.turns + 1; i += 1) m.endTurn(m.current!);
    expect(m.peek().fires).toHaveLength(0);
  });

  it('Inferno makes a bigger fire', () => {
    const m = new Match([P('a', 'flamer'), P('b', 'standard')], cfg());
    place(m, 'b', tank(m, 'a').x + 1100);
    expect(m.useAbility('a', 'inferno')).toBe(true);
    shootAt(m, tank(m, 'b').x - 200);
    settle(m);
    const f = m.peek().fires![0]!;
    expect(f.big).toBe(true);
    expect(f.radius).toBeGreaterThan(FIRE.radius * 1.5);
  });
});

describe('Driller (v1.5)', () => {
  it('a shell that lands short tunnels under a wall and blows up under the enemy', () => {
    const m = new Match([P('a', 'driller'), P('b', 'standard')], cfg());
    const ax = tank(m, 'a').x;
    const bx = ax + 1200;
    place(m, 'b', bx);
    // A big wall of earth right in front of b.
    carveCrater(m.init.terrain, { x: bx - 110, radius: 60, depth: -150 });
    place(m, 'b', bx);
    const hp = tank(m, 'b').hp;
    shootAt(m, bx - 230);
    let sawDrilling = false;
    for (let i = 0; i < 30 * 30 && m.phase === 'flight'; i += 1) {
      m.tick(1 / 30);
      if (m.peek().shells.some((s) => s.drilling)) sawDrilling = true;
    }
    expect(sawDrilling).toBe(true);
    const blast = m.peek().blasts.find((b) => b.owner === 'a' && b.radius > 0)!;
    // It went off underneath b.
    expect(Math.abs(blast.x - bx)).toBeLessThan(25);
    // v1.8: underground blasts hit about 25% softer, but still hurt.
    expect(tank(m, 'b').hp).toBeLessThanOrEqual(hp - 15);
    expect(tank(m, 'b').hp).toBeGreaterThan(hp - Math.round(AMMO.standard.damage * TANK_CLASSES.driller.damage));
  });

  it('stops after its tunnelling distance, and Quake digs further with a bigger blast', () => {
    const m = new Match([P('a', 'driller'), P('b', 'standard')], cfg());
    const ax = tank(m, 'a').x;
    place(m, 'b', ax + 2000);
    shootAt(m, ax + 800);
    settle(m);
    const plain = m.peek().blasts.find((b) => b.owner === 'a' && b.radius > 0)!;
    expect(plain.x - (ax + 800)).toBeGreaterThan(DRILL.distance - 40);
    expect(plain.x - (ax + 800)).toBeLessThan(DRILL.distance + 40);

    const q = new Match([P('a', 'driller'), P('b', 'standard')], cfg());
    place(q, 'b', ax + 2000);
    expect(q.useAbility('a', 'quake')).toBe(true);
    shootAt(q, ax + 800);
    settle(q);
    const big = q.peek().blasts.find((b) => b.owner === 'a' && b.radius > 0)!;
    expect(big.x - (ax + 800)).toBeGreaterThan(DRILL.quakeDistance - 40);
    expect(big.radius).toBeGreaterThan(plain.radius * 1.3);
  });

  it('the bot plans shots that land short and tunnel in', () => {
    const m = new Match([P('a', 'driller', true), P('b', 'standard')], cfg());
    place(m, 'b', tank(m, 'a').x + 1400);
    const bot = new BotBrain(seeded(4), 'hard');
    let hit = 0;
    const over = () => (m.phase as string) === 'over';
    for (let turn = 0; turn < 8 && !over(); turn += 1) {
      passTo(m, 'a');
      const before = tank(m, 'b').hp;
      for (let i = 0; i < 30 * 40 && m.current === 'a' && !over(); i += 1) {
        bot.update(m, 'a', 1 / 30);
        m.tick(1 / 30);
      }
      settle(m);
      if (tank(m, 'b').hp < before) hit += 1;
    }
    expect(hit).toBeGreaterThan(0);
  });
});

describe('Arctic Base (v1.5)', () => {
  const slabs = () => layoutFor('arctic').structures.filter((s) => s.kind === 'ice');

  it('covers the whole lake with ice, and nobody starts on it', () => {
    const ice = slabs();
    expect(ice.length).toBeGreaterThan(5);
    for (let x = LAKE[0] + 1; x < LAKE[1]; x += 1) expect(structureAt('arctic', x, [])?.kind).toBe('ice');
    for (const n of [2, 4, 8]) {
      const m = new Match([...Array(n)].map((_, i) => P(`p${i}`)), cfg('arctic'));
      for (const t of m.peek().tanks) expect(t.x < LAKE[0] - 20 || t.x > LAKE[1] + 20).toBe(true);
    }
  });

  it('light hits do not crack the ice, heavy hits break it, and a tank on it falls in', () => {
    const m = new Match([P('a'), P('b')], cfg('arctic'));
    const slab = slabs()[4]!;
    const mid = (slab.from + slab.to) / 2;
    const y = walkY(m.init.terrain, mid);
    inner(m).explode(mid, y, 'a', 'bomblet');
    expect(m.peek().structures[slab.id]).toBe(slab.hp);
    place(m, 'b', mid + 30);
    for (let i = 0; i < 3 && !m.init.wrecked.includes(slab.id); i += 1) inner(m).explode(mid - 20, y, 'a', 'standard');
    expect(m.init.wrecked).toContain(slab.id);
    expect(isVoid(m.init.terrain[Math.round(mid)]!)).toBe(true);
    expect(tank(m, 'b').alive).toBe(false);
    expect(m.peek().blasts.some((b) => b.hits.some((h) => h.id === 'b' && h.fell))).toBe(true);
  });

  it('fire melts the ice under it', () => {
    const m = new Match([P('a', 'flamer'), P('b')], cfg('arctic'));
    const slab = slabs()[2]!;
    const mid = (slab.from + slab.to) / 2;
    inner(m).ignite(mid, 'a', true, 1);
    for (let i = 0; i < FIRE.infernoTurns + 1 && !m.init.wrecked.includes(slab.id); i += 1) m.endTurn(m.current!);
    expect(m.init.wrecked).toContain(slab.id);
    expect(m.peek().fires!.every((f) => Math.abs(f.x - mid) > 1)).toBe(true);
  });
});

describe('City Rooftops (v1.5)', () => {
  const buildings = () => layoutFor('rooftops').structures.filter((s) => s.kind === 'building');

  it('tanks start on the roofs, away from the edges', () => {
    expect(cityBlocks().length).toBeGreaterThan(8);
    for (const n of [2, 4, 8]) {
      const m = new Match([...Array(n)].map((_, i) => P(`p${i}`)), cfg('rooftops'));
      for (const t of m.peek().tanks) {
        const st = structureAt('rooftops', Math.round(t.x), []);
        expect(st?.kind).toBe('building');
        expect(t.x - st!.from).toBeGreaterThan(30);
        expect(st!.to - t.x).toBeGreaterThan(30);
      }
    }
  });

  it('only hard hits hurt a building; when it falls the tank on it drops and its walkways go too', () => {
    const m = new Match([P('a'), P('b')], cfg('rooftops'));
    const st = buildings().find((s) => s.from > tank(m, 'a').x + 400)!;
    const mid = (st.from + st.to) / 2;
    place(m, 'b', mid);
    const y = walkY(m.init.terrain, st.from + 20);
    inner(m).explode(st.from + 20, y, 'a', 'bomblet');
    expect(m.peek().structures[st.id]).toBe(st.hp);
    const roofY = tank(m, 'b').y;
    for (let i = 0; i < 6 && !m.init.wrecked.includes(st.id); i += 1) inner(m).explode(st.from + 12, y, 'a', 'standard');
    expect(m.init.wrecked).toContain(st.id);
    const b = tank(m, 'b');
    expect(b.y).toBeGreaterThan(roofY + 150);
    const fall = m.peek().blasts.flatMap((bl) => bl.hits).find((h) => h.id === 'b' && h.fell);
    expect(fall?.damage).toBeGreaterThan(10);
    const walkways = layoutFor('rooftops').structures.filter((w) => w.kind === 'walkway' && w.dependsOn?.includes(st.id));
    expect(walkways.length).toBeGreaterThan(0);
    for (const w of walkways) expect(m.init.wrecked).toContain(w.id);
  });
});

describe('new maps and classes with bots (v1.5)', () => {
  it.each(['arctic', 'rooftops'] as MapId[])('%s: bots of the new classes play a whole match and a client mirrors the ground', (mapId) => {
    for (const seed of [3, 11]) {
      const m = new Match(
        [P('b1', 'flamer', true), P('b2', 'driller', true), P('b3', 'heavy', true)],
        cfg(mapId, { wind: true }),
        seeded(seed),
      );
      const client = clone(m.init) as MatchInit;
      const brains = { b1: new BotBrain(seeded(seed * 7)), b2: new BotBrain(seeded(seed * 13)), b3: new BotBrain(seeded(seed * 5)) };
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

  it('the Flamer bot drives in close enough to fight', () => {
    const m = new Match([P('a', 'flamer', true), P('b', 'standard')], cfg('desert'));
    const bot = new BotBrain(seeded(8));
    const start = Math.abs(tank(m, 'a').x - tank(m, 'b').x);
    for (let turn = 0; turn < 6; turn += 1) {
      passTo(m, 'a');
      for (let i = 0; i < 30 * 40 && m.current === 'a' && m.phase !== 'over'; i += 1) {
        bot.update(m, 'a', 1 / 30);
        m.tick(1 / 30);
      }
      settle(m);
    }
    expect(Math.abs(tank(m, 'a').x - tank(m, 'b').x)).toBeLessThan(start - 500);
    expect(m.peek().fires!.length + m.peek().blasts.length).toBeGreaterThan(0);
  });

  it('flamer and driller exist with abilities, and the ammo list knows fire', () => {
    expect(TANK_CLASSES.driller.drills).toBe(true);
    expect(TANK_CLASSES.flamer.abilities.inferno).toBe(2);
    expect(TANK_CLASSES.driller.abilities.quake).toBe(2);
    expect(AMMO.fire.selectable).toBe(false);
    expect(WORLD.width).toBe(5400);
  });
});

describe('Random map (v1.5)', () => {
  it('picks every map sometimes', () => {
    const seen = new Set<MapId>();
    const r = seeded(21);
    for (let i = 0; i < 400; i += 1) seen.add(randomMapId(r));
    expect(seen.size).toBe(MAP_IDS.length);
    expect(sanitizeSettingsPatch({ randomMap: true }).randomMap).toBe(true);
    expect(sanitizeSettingsPatch({ randomMap: 'yes' }).randomMap).toBeUndefined();
  });

  it('a room with Random map gets a map picked for each match, and shows which', () => {
    const inbox: ServerMessage[] = [];
    let n = 0;
    const r = seeded(5);
    const mgr = new RoomManager((id, msg) => { if (id === 'a') inbox.push(msg); }, () => { n += 1; return r(); });
    mgr.handle('a', { type: 'create', name: 'A', withBot: true });
    mgr.handle('a', { type: 'updateSettings', settings: { randomMap: true } });
    const maps = new Set<MapId>();
    for (let k = 0; k < 6; k += 1) {
      mgr.handle('a', { type: k === 0 ? 'startMatch' : 'returnToLobby' });
      if (k > 0) mgr.handle('a', { type: 'startMatch' });
      const init = [...inbox].reverse().find((x) => x.type === 'matchInit');
      const room = [...inbox].reverse().find((x) => x.type === 'room');
      if (init?.type !== 'matchInit' || room?.type !== 'room') throw new Error('no match');
      expect(room.room.settings.mapId).toBe(init.init.mapId);
      expect(room.room.settings.randomMap).toBe(true);
      maps.add(init.init.mapId);
    }
    expect(n).toBeGreaterThan(0);
    expect(maps.size).toBeGreaterThan(1);
  });
});
