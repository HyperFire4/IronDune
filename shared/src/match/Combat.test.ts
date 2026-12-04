import { describe, expect, it } from 'vitest';
import { Match, type MatchPlayer } from './Match';
import { BotBrain } from './bot';
import { planShot } from './aiming';
import { AIM, AMMO, MAP_IDS, MATCH, SHELL, TANK, WORLD } from '../constants';
import { surfaceAngle } from '../gameRules/terrain';
import { walkY } from '../gameRules/ballistics';
import { applySettingsPatch, defaultSettings } from '../gameRules/lobby';
import { generateTerrain } from '../gameRules/terrain';
import {
  barrelRotation, damageAt, launch, mapGravity, muzzlePoint, simulateShell, previewPath,
} from '../gameRules/ballistics';
import { AIM_DRAG, applyAimDrag } from '../gameRules/aimDrag';
import { parseClientMessage } from '../protocol/validate';
import { RoomManager } from '../rooms/RoomManager';
import type { ServerMessage } from '../protocol/messages';
import type { MatchInit, MatchSnapshot } from '../types';
import type { TankState } from '../types';

const P = (id: string, team: 'blue' | 'red' | null = null, isBot = false): MatchPlayer => ({ id, name: id, team, isBot });
const cfg = (over = {}) => applySettingsPatch(defaultSettings(), { turnSeconds: 0, wind: false, ...over });
const seeded = (seed: number) => () => {
  seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const tank = (m: Match, id: string): TankState => m.peek().tanks.find((t) => t.id === id)!;
const run = (m: Match, seconds: number) => { for (let i = 0; i < seconds * 30; i += 1) m.tick(1 / 30); };
/** Ticks until the shot has landed and the next turn (or the end) begins. */
const finishShot = (m: Match) => { for (let i = 0; i < 30 * 40 && m.phase === 'flight'; i += 1) m.tick(1 / 30); };

/** Aims the current player's tank perfectly at an enemy and fires. */
function fireAt(m: Match, shooterId: string, targetId: string): void {
  const s = m.peek();
  const me = s.tanks.find((t) => t.id === shooterId)!;
  const foe = s.tanks.find((t) => t.id === targetId)!;
  const plan = planShot(m.init.terrain, me, foe, s.tanks, s.wind, (t) => t.id === me.id);
  m.setAim(shooterId, plan.angle, plan.power);
  m.fire(shooterId);
}

describe('aiming', () => {
  it('clamps angle and power, turns the tank with the barrel, ignores others', () => {
    const m = new Match([P('a'), P('b')], cfg());
    expect(m.setAim('b', 30, 50)).toBe(false);
    expect(m.setAim('a', 9999, -5)).toBe(true);
    let t = tank(m, 'a');
    expect(t.aim).toBe(AIM.maxAngle);
    expect(t.power).toBe(AIM.minPower);
    expect(t.facing).toBe(-1);
    m.setAim('a', 30, 80);
    t = tank(m, 'a');
    expect([t.aim, t.power, t.facing]).toEqual([30, 80, 1]);
    expect(m.setAim('a', NaN, 50)).toBe(false);
  });

  it('driving the other way mirrors the barrel instead of changing its elevation', () => {
    const m = new Match([P('a'), P('b')], cfg());
    m.setAim('a', 40, 70);
    m.setMove('a', -1);
    run(m, 0.2);
    const t = tank(m, 'a');
    expect(t.facing).toBe(-1);
    expect(t.aim).toBe(140);
  });
});

describe('firing', () => {
  it('locks the turn while the shell flies, then passes it on', () => {
    const m = new Match([P('a'), P('b')], cfg());
    m.setAim('a', 50, 70);
    expect(m.fire('b')).toBe(false);
    expect(m.fire('a')).toBe(true);
    expect(m.phase).toBe('flight');
    expect(m.fire('a')).toBe(false);
    expect(m.setMove('a', 1)).toBe(false);
    expect(m.setAim('a', 10, 10)).toBe(false);
    expect(m.endTurn('a')).toBe(false);
    run(m, 0.2);
    expect(m.peek().shells).toHaveLength(1);
    finishShot(m);
    expect(m.phase).toBe('aiming');
    expect(m.current).toBe('b');
    expect(m.peek().shells).toHaveLength(0);
  });

  it('the server lands where the shared simulation says it will, on every map', () => {
    for (const mapId of MAP_IDS) {
      const m = new Match([P('a'), P('b')], cfg({ mapId }));
      const me = tank(m, 'a');
      const angle = me.facing === 1 ? 52 : 128;
      m.setAim('a', angle, 72);
      const from = muzzlePoint(m.init.terrain, me.x, me.facing, angle);
      const expected = simulateShell(m.init.terrain, launch(from, angle, 72), 0, [], { dt: SHELL.step, gravity: mapGravity(mapId) });
      m.fire('a');
      let blast = null as null | { x: number; y: number };
      for (let i = 0; i < 30 * 20 && !blast; i += 1) { m.tick(1 / 30); blast = m.peek().blasts[0] ?? null; }
      if (expected.kind === 'gone') { expect(blast).toBeNull(); continue; }
      expect(blast).not.toBeNull();
      expect(Math.hypot(blast!.x - expected.x, blast!.y - expected.y)).toBeLessThan(3);
    }
  });

  it('a shell that leaves the map is a miss: no blast, turn still passes', () => {
    const m = new Match([P('a'), P('b')], cfg());
    const me = tank(m, 'a');
    m.setAim('a', me.facing === 1 ? 135 : 45, 100); // backwards over the nearest edge
    m.fire('a');
    finishShot(m);
    expect(m.peek().blasts).toHaveLength(0);
    expect(m.current).toBe('b');
  });

  it('wind pushes the shell downwind', () => {
    const land = (wind: number) => {
      const t = [...Array(WORLD.width + 1)].map(() => 600);
      return simulateShell(t, launch({ x: 800, y: 560 }, 70, 60), wind, [], {}).x;
    };
    expect(land(10)).toBeGreaterThan(land(0));
    expect(land(-10)).toBeLessThan(land(0));
  });

  it('previews the start of a shot', () => {
    const t = [...Array(WORLD.width + 1)].map(() => 700);
    const pts = previewPath(t, { x: 400, y: 600 }, 45, 80, 0, 0.5);
    expect(pts.length).toBeGreaterThan(3);
    expect(pts[0]!.x).toBeGreaterThan(400);
  });
});

describe('barrel art matches the server', () => {
  it('the drawn barrel tip is exactly where shells spawn, on slopes, both facings, any angle', () => {
    for (const mapId of MAP_IDS) {
      const terrain = generateTerrain(mapId);
      for (const x of [60, 333, 640, 800, 1111, 1500]) {
        for (const facing of [1, -1] as const) {
          for (const aim of [0, 20, 45, 89, 90, 91, 135, 180]) {
            // Reproduce the renderer's transform: translate, then rotate by tilt, then mirror and scale.
            const tilt = surfaceAngle(terrain, x);
            const r = barrelRotation(aim, tilt, facing);
            const lx = TANK.pivotX + Math.cos(r) * TANK.barrelLength;
            const ly = TANK.pivotY + Math.sin(r) * TANK.barrelLength;
            const sx = lx * facing * TANK.scale;
            const sy = ly * TANK.scale;
            const wx = x + sx * Math.cos(tilt) - sy * Math.sin(tilt);
            const wy = walkY(terrain, x) + sx * Math.sin(tilt) + sy * Math.cos(tilt);
            const m = muzzlePoint(terrain, x, facing, aim);
            expect(Math.hypot(wx - m.x, wy - m.y)).toBeLessThan(1e-6);
          }
        }
      }
    }
  });
});

describe('damage', () => {
  it('is full at the core, fades to nothing at the blast radius', () => {
    const a = AMMO.standard;
    expect(damageAt(0)).toBe(a.damage);
    expect(damageAt(a.coreRadius)).toBe(a.damage);
    expect(damageAt(a.blastRadius)).toBe(0);
    expect(damageAt(52)).toBeGreaterThan(0);
    expect(damageAt(52)).toBeLessThan(a.damage);
    expect(damageAt(100, AMMO.nuke)).toBeGreaterThan(damageAt(100)); // bigger ammo reaches further
  });

  it('a well aimed shot hurts the target and reports the hit', () => {
    const m = new Match([P('a'), P('b')], cfg());
    fireAt(m, 'a', 'b');
    finishShot(m);
    const b = tank(m, 'b');
    expect(b.hp).toBeLessThan(MATCH.maxHp);
    const hit = m.peek().blasts.flatMap((x) => x.hits).find((h) => h.id === 'b');
    expect(hit?.damage).toBe(MATCH.maxHp - b.hp);
  });

  it('shooting yourself counts', () => {
    const m = new Match([P('a'), P('b')], cfg());
    m.setAim('a', 90, 22); // nearly straight up, comes back down on the shooter
    m.fire('a');
    finishShot(m);
    expect(tank(m, 'a').hp).toBeLessThan(MATCH.maxHp);
  });
});

describe('elimination and victory', () => {
  it('perfect shooters finish a free-for-all with a winner', () => {
    const m = new Match([P('a'), P('b')], cfg());
    for (let n = 0; n < 40 && m.phase !== 'over'; n += 1) {
      const me = m.current!;
      fireAt(m, me, me === 'a' ? 'b' : 'a');
      finishShot(m);
    }
    expect(m.phase).toBe('over');
    const s = m.peek();
    expect(s.currentId).toBeNull();
    expect(s.result?.winnerId === 'a' || s.result?.winnerId === 'b').toBe(true);
    const loser = s.tanks.find((t) => t.id !== s.result!.winnerId)!;
    expect(loser.alive).toBe(false);
    expect(loser.hp).toBe(0);
    expect(m.fire('a')).toBe(false);
  });

  it('a team wins when the other has nobody left', () => {
    const m = new Match([P('b1', 'blue'), P('r1', 'red')], cfg({ mode: 'team' }));
    m.removePlayer('r1');
    expect(m.phase).toBe('over');
    expect(m.peek().result).toMatchObject({ winnerId: null, winnerTeam: 'blue' });
  });

  it('the last player standing wins when everyone else leaves', () => {
    const m = new Match([P('a'), P('b'), P('c')], cfg());
    m.removePlayer('a');
    expect(m.phase).toBe('aiming');
    m.removePlayer('c');
    expect(m.peek().result).toMatchObject({ winnerId: 'b', winnerTeam: null });
  });

  it('the turn timer pauses while a shell is in the air', () => {
    const m = new Match([P('a'), P('b')], cfg({ turnSeconds: 20 }));
    run(m, 5);
    const before = m.peek().timeLeft!;
    m.setAim('a', 80, 60);
    m.fire('a');
    run(m, 1);
    expect(m.peek().timeLeft).toBe(before);
  });
});

describe('planner and bot', () => {
  it('finds a shot that lands inside the blast radius, across maps and wind', () => {
    const rnd = seeded(7);
    let ok = 0;
    let total = 0;
    for (const mapId of MAP_IDS) {
      for (let i = 0; i < 6; i += 1) {
        const wind = Math.round((rnd() * 2 - 1) * MATCH.windMax);
        const m = new Match([P('a'), P('b'), P('c')], cfg({ mapId, wind: false }), rnd);
        const s = m.peek();
        const me = s.tanks[0]!;
        const foe = s.tanks[1 + (i % 2)]!;
        const plan = planShot(m.init.terrain, me, foe, s.tanks, wind, (t) => t.id === me.id);
        total += 1;
        if (plan.score < AMMO.standard.blastRadius * 0.6) ok += 1;
      }
    }
    expect(ok / total).toBeGreaterThan(0.85);
  });

  it('a bot takes a full turn on its own: aims, fires, and the turn comes back', () => {
    const m = new Match([P('h'), P('bot', null, true)], cfg(), seeded(3));
    const brain = new BotBrain(seeded(11));
    m.endTurn('h');
    expect(m.current).toBe('bot');
    let fired = false;
    for (let i = 0; i < 30 * 40 && m.current === 'bot'; i += 1) {
      brain.update(m, 'bot', 1 / 30);
      m.tick(1 / 30);
      if (m.phase === 'flight') fired = true;
    }
    expect(fired).toBe(true);
    expect(m.current).toBe('h');
  });

  it.each([1, 2, 3, 4, 5])('the bot shoots back and lands a hit on an idle player (seed %i)', (seed) => {
    const m = new Match([P('h'), P('bot', null, true)], cfg({ mapId: MAP_IDS[seed % 3] }), seeded(seed));
    const brain = new BotBrain(seeded(seed * 17));
    const botTurnsSeen = new Set<number>();
    for (let i = 0; i < 30 * 300 && m.phase !== 'over' && botTurnsSeen.size < 14; i += 1) {
      if (m.current === 'h' && m.phase === 'aiming') m.endTurn('h');
      if (m.current === 'bot' && m.phase === 'aiming') botTurnsSeen.add(m.peek().turn);
      brain.update(m, 'bot', 1 / 30);
      m.tick(1 / 30);
      if (tank(m, 'h').hp < MATCH.maxHp) break;
    }
    expect(tank(m, 'h').hp).toBeLessThan(MATCH.maxHp);
  });
});

describe('protocol', () => {
  it('accepts aim and fire, rejects junk', () => {
    expect(parseClientMessage({ type: 'aim', angle: 40, power: 70 })).toEqual({ type: 'aim', angle: 40, power: 70 });
    expect(parseClientMessage({ type: 'fire' })).toEqual({ type: 'fire' });
    expect(parseClientMessage({ type: 'aim', angle: 'x', power: 70 })).toBeNull();
    expect(parseClientMessage({ type: 'aim', angle: Infinity, power: 70 })).toBeNull();
    expect(parseClientMessage({ type: 'aim', angle: 10 })).toBeNull();
  });
});

describe('a whole game through the room, as the browser plays it', () => {
  it('human fires through the protocol, the bot shoots back, and the match ends with a result', () => {
    const inbox: ServerMessage[] = [];
    const mgr = new RoomManager((_id, m) => inbox.push(m), seeded(5));
    mgr.handle('h', { type: 'create', name: 'Hero', withBot: true, settings: { maxPlayers: 2, turnSeconds: 0 } });
    const joined = inbox.find((m) => m.type === 'joined') as Extract<ServerMessage, { type: 'joined' }>;
    const me = joined.playerId;
    mgr.handle('h', { type: 'startMatch' });
    const init = inbox.find((m) => m.type === 'matchInit') as Extract<ServerMessage, { type: 'matchInit' }>;
    const terrain = (init.init as MatchInit).terrain;
    const latest = (): MatchSnapshot => (inbox.filter((m) => m.type === 'match').at(-1) as Extract<ServerMessage, { type: 'match' }>).state;

    let humanShots = 0;
    let botShots = 0;
    let lastTurn = -1;
    for (let i = 0; i < 30 * 600 && !latest().result; i += 1) {
      mgr.tick(33);
      const s = latest();
      if (s.currentId === me && s.phase === 'aiming' && s.turn !== lastTurn) {
        lastTurn = s.turn;
        const mine = s.tanks.find((t) => t.id === me)!;
        const foe = s.tanks.find((t) => t.id !== me)!;
        const plan = planShot(terrain, mine, foe, s.tanks, s.wind, (t) => t.id === me);
        mgr.handle('h', { type: 'aim', angle: plan.angle, power: plan.power });
        mgr.handle('h', { type: 'fire' });
        humanShots += 1;
      }
      if (s.currentId !== me && s.phase === 'flight' && s.shells.length && s.shells[0]!.owner !== me) botShots = Math.max(botShots, s.turn);
    }
    const end = latest();
    expect(end.result).not.toBeNull();
    expect(humanShots).toBeGreaterThan(0);
    expect(botShots).toBeGreaterThan(0); // the bot fired at least once
    expect(end.phase).toBe('over');
    expect(end.tanks.some((t) => !t.alive)).toBe(true);
  });
});

describe('drag to aim', () => {
  const base = { angle: 45, power: 60, facing: 1 as const, dx: 0, dy: 0, touch: false, fine: false };

  it('moving up raises the barrel, down lowers it, for both facings', () => {
    expect(applyAimDrag({ ...base, dy: -50 }).angle).toBeGreaterThan(45);
    expect(applyAimDrag({ ...base, dy: 50 }).angle).toBeLessThan(45);
    const left = { ...base, facing: -1 as const, angle: 135 };
    expect(applyAimDrag({ ...left, dy: -50 }).angle).toBeLessThan(135); // up means closer to vertical
    expect(applyAimDrag({ ...left, dy: 50 }).angle).toBeGreaterThan(135);
  });

  it('forward adds power and backward takes it away, whichever way the tank faces', () => {
    expect(applyAimDrag({ ...base, dx: 40 }).power).toBeGreaterThan(60);
    expect(applyAimDrag({ ...base, dx: -40 }).power).toBeLessThan(60);
    const left = { ...base, facing: -1 as const, angle: 135 };
    expect(applyAimDrag({ ...left, dx: -40 }).power).toBeGreaterThan(60);
    expect(applyAimDrag({ ...left, dx: 40 }).power).toBeLessThan(60);
  });

  it('mirrors exactly between facings', () => {
    const r = applyAimDrag({ ...base, dx: 33, dy: -21 });
    const l = applyAimDrag({ ...base, facing: -1, angle: 135, dx: -33, dy: -21 });
    expect(l.angle).toBeCloseTo(180 - r.angle, 6);
    expect(l.power).toBeCloseTo(r.power, 6);
  });

  it('never leaves the allowed range, and never crosses vertical', () => {
    expect(applyAimDrag({ ...base, dy: -9999 }).angle).toBe(90);
    expect(applyAimDrag({ ...base, dy: 9999 }).angle).toBe(0);
    expect(applyAimDrag({ ...base, facing: -1, angle: 135, dy: -9999 }).angle).toBe(90);
    expect(applyAimDrag({ ...base, facing: -1, angle: 135, dy: 9999 }).angle).toBe(180);
    expect(applyAimDrag({ ...base, dx: 9999 }).power).toBe(AIM.maxPower);
    expect(applyAimDrag({ ...base, dx: -9999 }).power).toBe(AIM.minPower);
  });

  it('fine mode is slower and touch is a little quicker than mouse', () => {
    const move = (o: object) => applyAimDrag({ ...base, dy: -30, ...o }).angle - 45;
    expect(move({ fine: true })).toBeCloseTo(move({}) * AIM_DRAG.fine, 6);
    expect(move({ touch: true })).toBeGreaterThan(move({}));
  });

  it('standing still changes nothing', () => {
    expect(applyAimDrag(base)).toEqual({ angle: 45, power: 60 });
  });
});
