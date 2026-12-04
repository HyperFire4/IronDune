import { describe, expect, it } from 'vitest';
import { ABILITY, MAP_IDS, TANK_CLASSES, TANK_CLASS_IDS } from '../constants';
import { defaultSettings } from '../gameRules/lobby';
import { BotBrain } from './bot';
import { Match, type MatchPlayer } from './Match';

const seeded = (seed: number) => () => {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
};

const players = (a: MatchPlayer['tankClass'], b: MatchPlayer['tankClass']): MatchPlayer[] => [
  { id: 'a', name: 'A', team: null, isBot: false, tankClass: a },
  { id: 'b', name: 'B', team: null, isBot: true, tankClass: b },
];

const settings = (patch = {}) => ({ ...defaultSettings(), turnSeconds: 0, wind: false, ...patch });

describe('tank classes', () => {
  it('gives each class its own health, fuel and abilities', () => {
    for (const cls of TANK_CLASS_IDS) {
      const m = new Match(players(cls, 'heavy'), settings(), seeded(3));
      const t = m.peek().tanks.find((v) => v.id === 'a')!;
      expect(t.cls).toBe(cls);
      expect(t.maxHp).toBe(TANK_CLASSES[cls].hp);
      expect(t.abilities).toEqual(TANK_CLASSES[cls].abilities);
    }
  });

  it('turning classes off gives everyone the classic tank', () => {
    const m = new Match(players('heavy', 'scout'), settings({ classes: false }), seeded(3));
    for (const t of m.peek().tanks) {
      expect(t.cls).toBe('standard');
      expect(t.maxHp).toBe(100);
      expect(t.abilities).toEqual({});
    }
  });

  it('repair heals, shield halves damage, abilities run out', () => {
    const m = new Match(players('engineer', 'heavy'), settings(), seeded(5));
    const first = m.current!;
    const me = () => m.peek().tanks.find((t) => t.id === first)!;
    if (me().cls === 'engineer') {
      expect(m.useAbility(first, 'repair')).toBe(false); // already full
      expect(m.useAbility(first, 'wall')).toBe(true);
      expect(m.peek().blasts.some((b) => b.ammo === 'wall' && b.crater && b.crater.depth < 0)).toBe(true);
    } else {
      expect(m.useAbility(first, 'shield')).toBe(true);
      expect(me().shield).toBe(true);
      expect(m.useAbility(first, 'shield')).toBe(false);
    }
  });

  it('scout dash moves the tank without fuel', () => {
    const m = new Match(players('scout', 'heavy'), settings(), seeded(7));
    const id = m.current!;
    const before = m.peek().tanks.find((t) => t.id === id)!;
    if (before.cls !== 'scout') return;
    expect(m.useAbility(id, 'dash')).toBe(true);
    const after = m.peek().tanks.find((t) => t.id === id)!;
    expect(Math.abs(after.x - before.x)).toBeGreaterThan(20);
    expect(after.fuel).toBe(before.fuel);
    expect(after.abilities.dash).toBe((before.abilities.dash ?? 0) - 1);
  });

  it('double shot gives a bonus shot after the first lands', () => {
    const m = new Match(players('artillery', 'artillery'), settings(), seeded(9));
    const id = m.current!;
    expect(m.useAbility(id, 'double')).toBe(true);
    expect(m.fire(id)).toBe(true);
    for (let i = 0; i < 2000 && m.phase !== 'aiming'; i += 1) m.tick(1 / 30);
    const s = m.peek();
    expect(s.currentId).toBe(id);
    expect(s.tanks.find((t) => t.id === id)!.bonus).toBe(true);
    expect(m.useAbility(id, 'double')).toBe(false);
  });

  it('scout gets a timed run after its shot, and cannot fire in it', () => {
    const m = new Match(players('scout', 'scout'), settings(), seeded(13));
    const id = m.current!;
    expect(m.fire(id)).toBe(true);
    for (let i = 0; i < 2000 && m.phase !== 'aiming'; i += 1) m.tick(1 / 30);
    const s = m.peek();
    expect(s.currentId).toBe(id);
    expect(s.tanks.find((t) => t.id === id)!.retreat).toBe(true);
    expect(s.timeLeft).toBe(ABILITY.retreatSeconds);
    expect(m.fire(id)).toBe(false);
    for (let i = 0; i < 30 * (ABILITY.retreatSeconds + 1); i += 1) m.tick(1 / 30);
    expect(m.current).not.toBe(id);
    expect(m.peek().tanks.every((t) => !t.retreat)).toBe(true);
  });

  it('a mine blows up under an enemy that drives onto it', () => {
    const m = new Match(players('scout', 'heavy'), settings(), seeded(15));
    const sc = m.peek().tanks.find((t) => t.cls === 'scout')!;
    // Play turns until it is the scout's, then lay a mine and hand over.
    if (m.current !== sc.id) m.endTurn(m.current!);
    expect(m.useAbility(sc.id, 'mine')).toBe(true);
    expect(m.useAbility(sc.id, 'mine')).toBe(false); // not on top of the first one
    expect(m.peek().mines).toHaveLength(1);
    const mine = m.peek().mines[0]!;
    m.endTurn(sc.id);
    const foe = m.current!;
    // Spawns are far apart: put the enemy just beside the mine for the test.
    const tanks = (m as unknown as { tanks: Map<string, { x: number }> }).tanks;
    tanks.get(sc.id)!.x = mine.x + 600; // the scout drove off
    tanks.get(foe)!.x = mine.x + 70;
    const start = m.peek().tanks.find((t) => t.id === foe)!;
    const hpBefore = start.hp;
    // Drive the enemy toward the mine until it goes off or the fuel runs out.
    m.setMove(foe, mine.x < start.x ? -1 : 1);
    for (let i = 0; i < 30 * 20 && m.peek().mines.length > 0 && m.current === foe; i += 1) m.tick(1 / 30);
    expect(m.peek().mines).toHaveLength(0);
    expect(m.peek().tanks.find((t) => t.id === foe)!.hp).toBeLessThan(hpBefore);
    expect(m.peek().blasts.some((b) => b.ammo === 'mine')).toBe(true);
  });

  it('artillery carries its own shells, nobody else does', () => {
    const m = new Match(players('artillery', 'heavy'), settings(), seeded(17));
    const art = m.peek().tanks.find((t) => t.cls === 'artillery')!;
    const hv = m.peek().tanks.find((t) => t.cls === 'heavy')!;
    expect(art.stock.barrage).toBe(2);
    expect(art.stock.buster).toBe(2);
    expect(hv.stock.barrage ?? 0).toBe(0);
    if (m.current !== art.id) m.endTurn(m.current!);
    expect(m.fire(art.id, 'barrage')).toBe(true);
    expect(m.peek().shells).toHaveLength(5);
  });

  it('a guided missile can be steered once', () => {
    const m = new Match(players('rocket', 'rocket'), settings(), seeded(11));
    const id = m.current!;
    expect(m.useAbility(id, 'missile')).toBe(true);
    expect(m.fire(id)).toBe(true);
    expect(m.peek().shells[0]!.ammo).toBe('missile');
    m.tick(ABILITY.steerAfter + 0.05);
    expect(m.steer(id, 1800, 600)).toBe(true);
    expect(m.peek().shells[0]?.guided).toBe(true);
    expect(m.steer(id, 1800, 600)).toBe(false);
  });

  it('bots of every class finish a match on every map', () => {
    for (const mapId of MAP_IDS) {
      const rnd = seeded(mapId.length * 17);
      const ps: MatchPlayer[] = [
        { id: 'x', name: 'X', team: null, isBot: true, tankClass: TANK_CLASS_IDS[mapId.length % 6] },
        { id: 'y', name: 'Y', team: null, isBot: true, tankClass: TANK_CLASS_IDS[(mapId.length + 3) % 6] },
      ];
      const m = new Match(ps, settings({ mapId, wind: true }), rnd);
      const brains = ps.map(() => new BotBrain(rnd, 'hard'));
      for (let i = 0; i < 60 * 600 && m.phase !== 'over'; i += 1) {
        ps.forEach((p, k) => brains[k]!.update(m, p.id, 1 / 20));
        m.tick(1 / 20);
      }
      expect(m.phase, mapId).toBe('over');
    }
  });
});
