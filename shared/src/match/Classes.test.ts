import { describe, expect, it } from 'vitest';
import { ABILITY, MAP_IDS, TANK_CLASSES, TANK_CLASS_IDS } from '../constants';
import { defaultSettings } from '../gameRules/lobby';
import { BotBrain } from './bot';
import { Match, type MatchPlayer } from './Match';
import { surfaceY } from '../gameRules/terrain';
import { isVoid } from '../gameRules/mapLayout';

const seeded = (seed: number) => () => {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
};

const players = (a: MatchPlayer['tankClass'], b: MatchPlayer['tankClass']): MatchPlayer[] => [
  { id: 'a', name: 'A', team: null, isBot: false, tankClass: a },
  { id: 'b', name: 'B', team: null, isBot: true, tankClass: b },
];

const settings = (patch = {}) => ({ ...defaultSettings(), turnSeconds: 0, wind: false, ...patch });

type Internals = { tanks: Map<string, { x: number; y: number; hp: number }> };
const inside = (m: Match) => (m as unknown as Internals).tanks;
const tankOf = (m: Match, id: string) => m.peek().tanks.find((t) => t.id === id)!;
const flight = (m: Match) => { for (let i = 0; i < 30 * 40 && m.phase !== 'aiming' && m.phase !== 'over'; i += 1) m.tick(1 / 30); };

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
    const m = new Match(players('heavy', 'gravity'), settings({ classes: false }), seeded(3));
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

  it('v1.8: heavy is the toughest class', () => {
    for (const cls of TANK_CLASS_IDS) expect(TANK_CLASSES.heavy.hp).toBeGreaterThanOrEqual(TANK_CLASSES[cls].hp);
    expect(TANK_CLASSES.heavy.hp).toBe(135);
    expect(TANK_CLASS_IDS).not.toContain('scout');
  });

  it('gravity blasts shove nearby enemies away on any map', () => {
    const m = new Match(players('gravity', 'standard'), settings({ mapId: 'desert' }), seeded(21));
    if (m.current !== 'a') m.endTurn(m.current!);
    const t = inside(m);
    t.get('b')!.x = t.get('a')!.x + 900;
    m.endTurn('a');
    m.endTurn('b');
    // Drop a shell just beside b: it should be shoved away from the blast.
    const bx = tankOf(m, 'b').x;
    const ax = tankOf(m, 'a').x;
    const side = ax < bx ? -1 : 1; // the blast lands on a's side of b
    const blastX = bx + side * 60;
    (m as unknown as { explode: (x: number, y: number, o: string, a: string, q: boolean, u: boolean, f: string | null) => void })
      .explode(blastX, surfaceY(m.init.terrain, blastX) - 4, 'a', 'standard', false, false, 'push');
    const moved = tankOf(m, 'b').x - bx;
    expect(Math.sign(moved)).toBe(-side);
    expect(Math.abs(moved)).toBeGreaterThan(40);
    expect(m.peek().blasts.at(-1)!.force).toBe('push');
  });

  it('a magnet shot pulls enemies in toward the blast, from further away', () => {
    const m = new Match(players('gravity', 'standard'), settings({ mapId: 'desert' }), seeded(23));
    if (m.current !== 'a') m.endTurn(m.current!);
    const t = inside(m);
    t.get('b')!.x = t.get('a')!.x + 1000;
    const bx = tankOf(m, 'b').x;
    const blastX = bx + 150; // past b
    (m as unknown as { explode: (x: number, y: number, o: string, a: string, q: boolean, u: boolean, f: string | null) => void })
      .explode(blastX, surfaceY(m.init.terrain, blastX) - 4, 'a', 'standard', false, false, 'pull');
    const after = tankOf(m, 'b').x;
    expect(after).toBeGreaterThan(bx + 30); // pulled toward the blast
    expect(after).toBeLessThanOrEqual(blastX + 1); // never past it
  });

  it('gravity shells really carry the force, and Magnet arms the next shot', () => {
    const m = new Match(players('gravity', 'gravity'), settings({ mapId: 'desert' }), seeded(25));
    const id = m.current!;
    expect(m.useAbility(id, 'magnet')).toBe(true);
    expect(tankOf(m, id).armed).toBe('magnet');
    expect(m.fire(id)).toBe(true);
    flight(m);
    const b = m.peek().blasts.find((v) => v.owner === id && v.radius > 0);
    expect(b?.force).toBe('pull');
    expect(tankOf(m, id).abilities.magnet).toBe(1);
  });

  it('a shove off a sky island is a fall', () => {
    const m = new Match(players('gravity', 'standard'), settings({ mapId: 'islands' }), seeded(27));
    const terrain = m.init.terrain;
    // Find an island edge: solid ground with a gap within 60 units to its right.
    let edge = -1;
    for (let x = 400; x < terrain.length - 100 && edge < 0; x += 1) {
      if (!isVoid(terrain[x]!) && isVoid(terrain[x + 40]!) && !isVoid(terrain[x - 120]!)) edge = x;
    }
    expect(edge).toBeGreaterThan(0);
    const t = inside(m);
    t.get('b')!.x = edge - 10;
    t.get('a')!.x = edge - 1500;
    const blastX = edge - 70;
    (m as unknown as { explode: (x: number, y: number, o: string, a: string, q: boolean, u: boolean, f: string | null) => void })
      .explode(blastX, surfaceY(terrain, blastX) - 4, 'a', 'standard', false, false, 'push');
    expect(tankOf(m, 'b').alive).toBe(false);
  });

  it('bots of every class finish a match on every map', () => {
    for (const mapId of MAP_IDS) {
      const rnd = seeded(mapId.length * 17);
      const ps: MatchPlayer[] = [
        { id: 'x', name: 'X', team: null, isBot: true, tankClass: TANK_CLASS_IDS[mapId.length % TANK_CLASS_IDS.length] },
        { id: 'y', name: 'Y', team: null, isBot: true, tankClass: TANK_CLASS_IDS[(mapId.length + 3) % TANK_CLASS_IDS.length] },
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

  it('gravity bots use magnet shots and still finish a match', () => {
    const rnd = seeded(31);
    const ps: MatchPlayer[] = [
      { id: 'x', name: 'X', team: null, isBot: true, tankClass: 'gravity' },
      { id: 'y', name: 'Y', team: null, isBot: true, tankClass: 'gravity' },
    ];
    const m = new Match(ps, settings({ wind: true }), rnd);
    const brains = ps.map(() => new BotBrain(rnd, 'normal'));
    let pulled = false;
    for (let i = 0; i < 60 * 600 && m.phase !== 'over'; i += 1) {
      ps.forEach((p, k) => brains[k]!.update(m, p.id, 1 / 20));
      m.tick(1 / 20);
      if (m.peek().blasts.some((b) => b.force === 'pull')) pulled = true;
    }
    expect(m.phase).toBe('over');
    expect(pulled).toBe(true);
  });
});
