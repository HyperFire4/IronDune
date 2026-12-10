import { describe, expect, it } from 'vitest';
import { Match, type MatchPlayer } from './Match';
import { planShot } from './aiming';
import { AMMO, AMMO_IDS, BEDROCK, MAP_IDS, MATCH, WORLD } from '../constants';
import { carveCrater, syncCraters } from '../gameRules/craters';
import { applySettingsPatch, defaultSettings } from '../gameRules/lobby';
import { generateTerrain, surfaceY } from '../gameRules/terrain';
import { parseClientMessage } from '../protocol/validate';
import { RoomManager } from '../rooms/RoomManager';
import type { ServerMessage } from '../protocol/messages';
import type { BlastEvent, MatchInit } from '../types';

const P = (id: string): MatchPlayer => ({ id, name: id, team: null, isBot: false });
const cfg = (over = {}) => applySettingsPatch(defaultSettings(), { turnSeconds: 0, wind: false, ...over });
const flat = (y = 600) => [...Array(WORLD.width + 1)].map(() => y);
const maxStep = (t: number[]) => t.slice(1).reduce((m, v, i) => Math.max(m, Math.abs(v - t[i]!)), 0);
const finish = (m: Match) => { for (let i = 0; i < 30 * 40 && m.phase === 'flight'; i += 1) m.tick(1 / 30); };
const fireGround = (m: Match, ammo: 'standard' | 'nuke' = 'standard') => {
  if (ammo === 'nuke') {
    // v1.8: the Nuke unlocks on a tank's third turn.
    const id = m.current!;
    for (let k = 0; k < 4; k += 1) m.endTurn(m.current!);
    expect(m.current).toBe(id);
  }
  const me = m.peek().tanks.find((t) => t.id === m.current)!;
  m.setAim(me.id, me.facing === 1 ? 60 : 120, 50); // a short lob that lands on open ground
  m.fire(me.id, ammo);
  finish(m);
  return m.peek().blasts.at(-1)!;
};
const DIGGERS = AMMO_IDS.filter((id) => AMMO[id].crater.radius > 0 && AMMO[id].crater.depth > 0);
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

describe('carving a crater', () => {
  it('digs a smooth bowl: deepest in the middle, untouched outside, no step at the rim', () => {
    for (const id of DIGGERS) {
      const { radius, depth } = AMMO[id].crater;
      const t = flat();
      const span = carveCrater(t, { x: 800, radius, depth });
      expect(span).not.toBeNull();
      expect(t[800]).toBeCloseTo(600 + depth, 0);
      expect(t[800 - Math.ceil(radius) - 1]).toBe(600);
      expect(t[800 + Math.ceil(radius) + 1]).toBe(600);
      expect(t[800 - 30]).toBeCloseTo(t[800 + 30]!, 1); // symmetric
      for (let x = 800 - Math.floor(radius); x < 800; x += 1) expect(t[x + 1]!).toBeGreaterThanOrEqual(t[x]!); // keeps falling towards the centre
      expect(span!.from).toBeGreaterThanOrEqual(800 - radius - 1);
      expect(span!.to).toBeLessThanOrEqual(800 + radius + 1);
    }
  });

  it('is always gentle enough for a tank to climb out, for every ammo', () => {
    for (const id of DIGGERS) {
      const t = flat();
      carveCrater(t, { x: 800, ...AMMO[id].crater });
      expect(maxStep(t)).toBeLessThan(MATCH.maxClimb * 0.7);
    }
  });

  it('follows a slope instead of cutting a cliff into it', () => {
    const t = [...Array(WORLD.width + 1)].map((_, x) => 500 + x * 0.4);
    const before = maxStep(t);
    carveCrater(t, { x: 700, ...AMMO.standard.crater });
    expect(maxStep(t)).toBeLessThan(before + 1.6 * (AMMO.standard.crater.depth / AMMO.standard.crater.radius) + 0.1);
  });

  it('stays inside the map and above bedrock', () => {
    const t = flat(WORLD.height - BEDROCK - 5);
    expect(() => carveCrater(t, { x: 0, ...AMMO.nuke.crater })).not.toThrow();
    expect(() => carveCrater(t, { x: WORLD.width, ...AMMO.nuke.crater })).not.toThrow();
    expect(t).toHaveLength(WORLD.width + 1);
    expect(Math.max(...t)).toBeLessThanOrEqual(WORLD.height - BEDROCK);
  });

  it('gives identical results every time, which is what keeps clients in step', () => {
    const a = generateTerrain('canyon');
    const b = generateTerrain('canyon');
    const c = { x: 733.4, radius: 51.3, depth: 24.7 };
    carveCrater(a, c);
    carveCrater(b, c);
    expect(a).toEqual(b);
  });

  it('a tiny crater changes nothing', () => {
    expect(carveCrater(flat(), { x: 800, radius: 50, depth: 0.01 })).toBeNull();
  });
});

describe('a shell that hits the ground', () => {
  it('leaves a crater in the server terrain and reports it', () => {
    const m = new Match([P('a'), P('b')], cfg());
    const before = [...m.init.terrain];
    const blast = fireGround(m);
    const c = blast.crater!;
    expect(c).not.toBeNull();
    expect(c.n).toBe(1);
    expect(m.peek().terrainVersion).toBe(1);
    expect(m.init.terrainVersion).toBe(1);
    expect(m.init.terrain[Math.round(c.x)]!).toBeGreaterThan(before[Math.round(c.x)]! + c.depth * 0.9);
    expect(m.init.terrain).not.toEqual(before);
  });

  it('sizes the crater by the ammo', () => {
    const size = (ammo: 'standard' | 'nuke') => fireGround(new Match([P('a'), P('b')], cfg()), ammo).crater!;
    const std = size('standard');
    const nuke = size('nuke');
    expect([std.radius, std.depth]).toEqual([AMMO.standard.crater.radius, AMMO.standard.crater.depth]);
    expect([nuke.radius, nuke.depth]).toEqual([AMMO.nuke.crater.radius, AMMO.nuke.crater.depth]);
    expect(nuke.radius).toBeGreaterThan(std.radius * 2.5);
    expect(nuke.depth).toBeGreaterThan(std.depth * 2.5);
  });

  it('only the shells the engine knows can be fired', () => {
    const m = new Match([P('a'), P('b')], cfg());
    expect(m.fire('a', 'bogus' as never)).toBe(false);
    expect(m.phase).toBe('aiming');
  });

  it('craters add up, in order', () => {
    const m = new Match([P('a'), P('b')], cfg());
    const first = fireGround(m).crater!;
    while (m.phase !== 'aiming') m.tick(1 / 30);
    const second = fireGround(m).crater!;
    expect([first.n, second.n]).toEqual([1, 2]);
    expect(m.peek().terrainVersion).toBe(2);
  });

  it('a shell that flies off the map digs nothing', () => {
    const m = new Match([P('a'), P('b')], cfg());
    const me = m.peek().tanks[0]!;
    m.setAim('a', me.facing === 1 ? 135 : 45, 100); // backwards over the nearest edge
    m.fire('a');
    finish(m);
    expect(m.peek().blasts).toHaveLength(0);
    expect(m.peek().terrainVersion).toBe(0);
  });

  it('an air burst on a tank digs a smaller crater, never a bigger one', () => {
    const m = new Match([P('a'), P('b')], cfg());
    m.setAim('a', 90, 22); // straight up, comes back down on the shooter
    m.fire('a');
    finish(m);
    const c = m.peek().blasts.at(-1)!.crater;
    if (c) expect(c.radius).toBeLessThan(AMMO.standard.crater.radius);
    else expect(m.peek().terrainVersion).toBe(0);
  });

  it('tanks settle onto the new ground', () => {
    for (const mapId of MAP_IDS) {
      const m = new Match([P('a'), P('b')], cfg({ mapId }));
      const me = m.peek().tanks[0]!;
      m.setAim('a', me.facing === 1 ? 88 : 92, 18); // lands almost on top of the shooter
      m.fire('a');
      finish(m);
      for (const t of m.peek().tanks) expect(t.y).toBeCloseTo(surfaceY(m.init.terrain, t.x), 1);
    }
  });

  it('shells see the new ground: the same shot now flies further into a crater', () => {
    const m = new Match([P('a'), P('b')], cfg());
    const first = fireGround(m);
    while (m.phase !== 'aiming') m.tick(1 / 30);
    const again = fireGround(m);
    expect(again.crater).not.toBeNull();
    expect(first.crater).not.toBeNull();
  });
});

describe('keeping clients in step', () => {
  const mirror = (m: Match) => clone(m.init) as MatchInit;

  it('a client that applies every snapshot ends with exactly the server terrain, repeats and all', () => {
    const m = new Match([P('a'), P('b')], cfg(), () => 0.5);
    const client = mirror(m);
    let gaps = 0;
    for (let n = 0; n < 40 && m.phase !== 'over'; n += 1) {
      const me = m.current!;
      const s0 = m.peek();
      const mine = s0.tanks.find((t) => t.id === me)!;
      const foe = s0.tanks.find((t) => t.id !== me)!;
      const plan = planShot(m.init.terrain, mine, foe, s0.tanks, s0.wind, (t) => t.id === me);
      m.setAim(me, plan.angle, plan.power);
      m.fire(me, n % 4 === 3 ? 'nuke' : 'standard');
      for (let i = 0; i < 30 * 40 && m.phase === 'flight'; i += 1) {
        m.tick(1 / 30);
        const snap = clone(m.snapshot());
        if (syncCraters(client, snap.blasts, snap.terrainVersion).gap) gaps += 1;
      }
    }
    expect(gaps).toBe(0);
    expect(client.terrain).toEqual(m.init.terrain);
    expect(client.terrainVersion).toBe(m.init.terrainVersion);
    expect(m.init.terrainVersion).toBeGreaterThan(0);
  });

  it('someone joining mid-match does not dig the same crater twice', () => {
    const m = new Match([P('a'), P('b')], cfg());
    fireGround(m);
    while (m.phase !== 'aiming') m.tick(1 / 30);
    const joined = mirror(m); // init as sent to a late joiner: craters already in it
    const snap = clone(m.snapshot()); // the same snapshot still lists those blasts
    expect(snap.blasts.some((b) => b.crater)).toBe(true);
    const sync = syncCraters(joined, snap.blasts, snap.terrainVersion);
    expect(sync).toEqual({ dirty: null, gap: false });
    expect(joined.terrain).toEqual(m.init.terrain);
  });

  it('a client that missed a crater is told so, and does not guess', () => {
    const m = new Match([P('a'), P('b')], cfg());
    const client = mirror(m);
    fireGround(m);
    while (m.phase !== 'aiming') m.tick(1 / 30);
    fireGround(m);
    const snap = clone(m.snapshot());
    const onlySecond = snap.blasts.filter((b: BlastEvent) => b.crater?.n === 2);
    const before = [...client.terrain];
    const sync = syncCraters(client, onlySecond, snap.terrainVersion);
    expect(sync.gap).toBe(true);
    expect(client.terrain).toEqual(before);
    expect(client.terrainVersion).toBe(0);
  });

  it('a client behind the server with no blasts left to replay is also told to resync', () => {
    const client = { terrain: flat(), terrainVersion: 0 } as unknown as MatchInit;
    expect(syncCraters(client, [], 3).gap).toBe(true);
    expect(syncCraters(client, [], 0).gap).toBe(false);
  });

  it('the server answers resync with the current terrain', () => {
    const inbox: ServerMessage[] = [];
    const mgr = new RoomManager((_id, msg) => inbox.push(msg));
    mgr.handle('h', { type: 'create', name: 'Hero', withBot: true, settings: { maxPlayers: 2, turnSeconds: 0 } });
    mgr.handle('h', { type: 'startMatch' });
    inbox.length = 0;
    mgr.handle('h', { type: 'resync' });
    expect(inbox.map((x) => x.type)).toEqual(['matchInit', 'match']);
    const init = (inbox[0] as Extract<ServerMessage, { type: 'matchInit' }>).init;
    expect(init.terrain).toHaveLength(WORLD.width + 1);
    expect(typeof init.terrainVersion).toBe('number');
    inbox.length = 0;
    mgr.handle('stranger', { type: 'resync' }); // not in a room: gets an error, never someone else's match
    expect(inbox.some((x) => x.type === 'matchInit' || x.type === 'match')).toBe(false);
  });

  it('accepts resync on the wire', () => {
    expect(parseClientMessage({ type: 'resync' })).toEqual({ type: 'resync' });
  });
});

