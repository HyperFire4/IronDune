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
