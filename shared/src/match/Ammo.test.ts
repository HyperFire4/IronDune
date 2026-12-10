import { describe, expect, it } from 'vitest';
import { Match, type MatchPlayer } from './Match';
import { BotBrain } from './bot';
import { planShot } from './aiming';
import { AMMO, AMMO_STOCK, MAP_IDS, PLAYER_AMMO, SHELL, WORLD, ammoLockTurns, type AmmoId } from '../constants';
import { applySettingsPatch, defaultSettings } from '../gameRules/lobby';
import { simulateShell, launch } from '../gameRules/ballistics';
import { parseClientMessage } from '../protocol/validate';
import type { MatchSnapshot } from '../types';

const P = (id: string, isBot = false): MatchPlayer => ({ id, name: id, team: null, isBot });
const cfg = (over = {}) => applySettingsPatch(defaultSettings(), { turnSeconds: 0, wind: false, ...over });
const seeded = (seed: number) => () => {
  seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

/** v1.8: the Nuke unlocks on a tank's third turn. Skips turns until the current player has played two. */
function unlockNuke(m: Match): void {
  const id = m.current!;
  const turns = () => m.peek().tanks.find((t) => t.id === id)!.turnsTaken;
  while ((turns() < 2 || m.current !== id) && m.phase !== 'over') m.endTurn(m.current!);
}

/** Fires `ammo` from the current player at the other tank, and records every snapshot until it lands. */
function fireAndWatch(m: Match, ammo: AmmoId): { snaps: MatchSnapshot[]; ok: boolean } {
  const s = m.peek();
  const me = s.tanks.find((t) => t.id === s.currentId)!;
  const foe = s.tanks.find((t) => t.id !== me.id)!;
  const plan = planShot(m.init.terrain, me, foe, s.tanks, s.wind, (t) => t.id === me.id, ammo);
  m.setAim(me.id, plan.angle, plan.power);
  const ok = m.fire(me.id, ammo);
  const snaps: MatchSnapshot[] = [];
  for (let i = 0; i < 30 * 40 && m.phase === 'flight'; i += 1) {
    m.tick(1 / 30);
    snaps.push(m.peek());
  }
  return { snaps, ok };
}

describe('special ammo', () => {
  it('every player ammo has a row, and pieces are not selectable', () => {
    for (const id of PLAYER_AMMO) expect(AMMO[id].selectable).toBe(true);
    for (const id of ['prong', 'bomblet', 'ember', 'airbomb'] as AmmoId[]) expect(AMMO[id].selectable).toBe(false);
  });

  it('tanks start with the stock, and abundant doubles it', () => {
    const a = new Match([P('a'), P('b')], cfg(), seeded(1)).peek().tanks[0]!;
    const b = new Match([P('a'), P('b')], cfg({ ammoPreset: 'abundant' }), seeded(1)).peek().tanks[0]!;
    for (const [id, n] of Object.entries(AMMO_STOCK)) {
      expect(a.stock[id as AmmoId]).toBe(n);
      expect(b.stock[id as AmmoId]).toBe(n! * 2);
    }
  });

  it('firing a special uses one up, and you cannot fire what you do not have', () => {
    const m = new Match([P('a'), P('b')], cfg(), seeded(2));
    const id = m.current!;
    expect(m.fire(id, 'bomblet')).toBe(false); // pieces are not ammo
    unlockNuke(m);
    expect(fireAndWatch(m, 'nuke').ok).toBe(true);
    expect(m.peek().tanks.find((t) => t.id === id)!.stock.nuke).toBe(0);
    // Back to the same player: no nukes left.
    while (m.current !== id && m.phase !== 'over') m.endTurn(m.current!);
    if (m.phase !== 'over') expect(m.fire(id, 'nuke')).toBe(false);
  });

  it('the nuke is locked for your first two turns, for players and bots alike', () => {
    const m = new Match([P('a'), P('b')], cfg(), seeded(4));
    const id = m.current!;
    const mine = () => m.peek().tanks.find((t) => t.id === id)!;
    expect(mine().turnsTaken).toBe(0);
    expect(ammoLockTurns(mine(), 'nuke')).toBe(2);
    expect(m.fire(id, 'nuke')).toBe(false);
    expect(mine().stock.nuke).toBe(1); // not used up by the refused shot
    m.endTurn(id);
    m.endTurn(m.current!);
    expect(m.current).toBe(id);
    expect(ammoLockTurns(mine(), 'nuke')).toBe(1);
    expect(m.fire(id, 'nuke')).toBe(false);
    m.endTurn(id);
    m.endTurn(m.current!);
    expect(ammoLockTurns(mine(), 'nuke')).toBe(0);
    expect(fireAndWatch(m, 'nuke').ok).toBe(true);
    // Other ammo is never locked.
    expect(ammoLockTurns({ turnsTaken: 0 }, 'cluster')).toBe(0);
  });

  it.each(PLAYER_AMMO.filter((a) => a in AMMO_STOCK))('%s flies, does its thing, and the turn passes on', (ammo) => {
    const m = new Match([P('a'), P('b')], cfg({ mapId: 'desert' }), seeded(3));
    if (ammo === 'nuke') unlockNuke(m);
    const first = m.current;
    const { snaps, ok } = fireAndWatch(m, ammo);
    expect(ok).toBe(true);
    const shells = new Set(snaps.flatMap((s) => s.shells.map((x) => `${x.id}:${x.ammo}`)));
    const blasts = new Map(snaps.flatMap((s) => s.blasts.map((b) => [b.id, b] as const)));
    const b = AMMO[ammo].behaviour;
    if (b?.volley) expect(shells.size).toBe(b.volley.count);
    if (b?.splitAtApex) expect([...shells].filter((x) => x.endsWith(':' + b.splitAtApex!.child)).length).toBe(b.splitAtApex.count);
    if (b?.splashOnImpact) {
      // A piece thrown off the edge of the map leaves without a blast, so allow for one or two.
      expect(blasts.size).toBeGreaterThan(b.splashOnImpact.count - 1);
      expect(blasts.size).toBeLessThanOrEqual(1 + b.splashOnImpact.count);
    }
    if (b?.airstrike) expect(blasts.size).toBe(1 + b.airstrike.count);
    expect(blasts.size).toBeGreaterThan(0);
    // Let the dust settle: the turn moves on (or the match ended).
    for (let i = 0; i < 30 * 3; i += 1) m.tick(1 / 30);
    const after = m.peek();
    expect(after.phase === 'over' || after.currentId !== first).toBe(true);
  });

  it('a bouncer bounces before it explodes', () => {
    const m = new Match([P('a'), P('b')], cfg({ mapId: 'desert' }), seeded(4));
    const t = m.peek().tanks[0]!;
    const start = launch({ x: t.x, y: t.y - 60 }, t.facing === 1 ? 40 : 140, 45);
    const plain = simulateShell(m.init.terrain, start, 0, []);
    const bouncy = simulateShell(m.init.terrain, start, 0, [], { bounces: 2 });
    expect(bouncy.time).toBeGreaterThan(plain.time);
  });

  it('several blasts from one shot count as one hit in the stats', () => {
    const m = new Match([P('a'), P('b')], cfg({ mapId: 'desert', ammoPreset: 'abundant' }), seeded(5));
    const id = m.current!;
    fireAndWatch(m, 'cluster');
    for (let i = 0; i < 30 * 3; i += 1) m.tick(1 / 30);
    m.endTurn(m.current!);
    const st = (m as unknown as { stats: Map<string, { shots: number; hits: number }> }).stats.get(id)!;
    expect(st.shots).toBe(1);
    expect(st.hits).toBeLessThanOrEqual(1);
  });

  it('the airstrike marker itself does no damage', () => {
    expect(AMMO.airstrike.damage).toBe(0);
  });

  it('fire messages carry ammo, and junk ammo falls back to standard', () => {
    expect(parseClientMessage({ type: 'fire', ammo: 'cluster' })).toEqual({ type: 'fire', ammo: 'cluster' });
    expect(parseClientMessage({ type: 'fire', ammo: 'bomblet' })).toEqual({ type: 'fire' });
    expect(parseClientMessage({ type: 'fire', ammo: 42 })).toEqual({ type: 'fire' });
  });

  it('shells never leave the world sideways without ending', () => {
    expect(WORLD.width).toBeGreaterThan(1600); // maps were widened in Phase 6
    expect(SHELL.maxFlightTime).toBeGreaterThan(5);
  });
});

describe('bot with specials', () => {
  it('uses specials over a long game, and never fires what it does not have', () => {
    const used = new Set<string>();
    for (const seed of [1, 2, 3]) {
      const m = new Match([P('b1', true), P('b2', true)], cfg({ mapId: MAP_IDS[seed % 3] }), seeded(seed));
      const brains = { b1: new BotBrain(seeded(seed * 7)), b2: new BotBrain(seeded(seed * 13)) };
      for (let i = 0; i < 30 * 400 && m.phase !== 'over'; i += 1) {
        brains.b1.update(m, 'b1', 1 / 30);
        brains.b2.update(m, 'b2', 1 / 30);
        m.tick(1 / 30);
        for (const s of m.peek().shells) used.add(s.ammo);
        for (const t of m.peek().tanks) for (const n of Object.values(t.stock)) expect(n).toBeGreaterThanOrEqual(0);
      }
    }
    expect([...used].some((a) => a !== 'standard')).toBe(true);
  });

  it('is beatable: it does not hit with every shot, but it does hit', () => {
    let shots = 0;
    const hitTurns = new Set<string>();
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const m = new Match([P('h'), P('bot', true)], cfg({ mapId: MAP_IDS[seed % 3] }), seeded(seed));
      const brain = new BotBrain(seeded(seed * 31));
      let lastTurn = -1;
      let mine = 0;
      for (let i = 0; i < 30 * 600 && m.phase !== 'over' && mine < 10; i += 1) {
        if (m.current === 'h' && m.phase === 'aiming') m.endTurn('h');
        const before = m.peek().tanks.find((t) => t.id === 'h')!.hp;
        brain.update(m, 'bot', 1 / 30);
        m.tick(1 / 30);
        const s = m.peek();
        if (s.phase === 'flight' && s.turn !== lastTurn && s.currentId === 'bot') {
          lastTurn = s.turn;
          shots += 1;
          mine += 1;
        }
        if (s.tanks.find((t) => t.id === 'h')!.hp < before) hitTurns.add(`${seed}:${s.turn}`);
      }
    }
    const rate = hitTurns.size / shots;
    console.log(`bot hit rate ${(rate * 100).toFixed(0)}% of ${shots} shots`);
    expect(rate).toBeGreaterThan(0.2);
    expect(rate).toBeLessThan(0.95);
  });
});

describe('drag gesture', () => {
  it('ignores tiny movements, then follows the drag', async () => {
    const { AimDragGesture, AIM_DRAG } = await import('../gameRules/aimDrag');
    const g = new AimDragGesture(true);
    expect(g.filter(0, -3)).toEqual({ dx: 0, dy: 0 });
    expect(g.filter(0, -3).dy).toBe(0);
    const third = g.filter(0, -(AIM_DRAG.deadZone.touch - 6 + 4)).dy; // crosses the dead zone by 4
    expect(third).toBeCloseTo(-4, 6);
    expect(g.filter(0, -5).dy).toBe(-5);
  });

  it('on touch, a mostly vertical drag does not wobble the power', async () => {
    const { AimDragGesture } = await import('../gameRules/aimDrag');
    const g = new AimDragGesture(true);
    let x = 0;
    let y = 0;
    for (let i = 0; i < 40; i += 1) {
      const f = g.filter(i % 2 ? 1 : -1, -4); // up, with a 1px side-to-side shake
      x += f.dx;
      y += f.dy;
    }
    expect(Math.abs(x)).toBeLessThan(0.5);
    expect(y).toBeLessThan(-100);
  });

  it('a real diagonal still moves both', async () => {
    const { AimDragGesture } = await import('../gameRules/aimDrag');
    const g = new AimDragGesture(true);
    let x = 0;
    let y = 0;
    for (let i = 0; i < 30; i += 1) {
      const f = g.filter(3, -3);
      x += f.dx;
      y += f.dy;
    }
    expect(x).toBeGreaterThan(60);
    expect(y).toBeLessThan(-60);
  });
});
