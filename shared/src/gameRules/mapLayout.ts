import { MAPS, WORLD } from '../constants';
import type { MapId } from '../types';
// terrain.ts imports this file too; only the profile function is used, and only at call time.
import { terrainProfile } from './terrain';

/**
 * Ground height that means "nothing here": the sky between floating islands, or the river under a
 * broken bridge. It is far below the bottom of the world, so a shell flies straight through and is
 * lost, and a tank over it falls.
 */
export const VOID_Y = 1400;
export const isVoid = (y: number): boolean => y >= VOID_Y - 1;

/**
 * A building or bridge. Until it is wrecked its columns stand at `top` and blasts cannot dig them;
 * each blast takes hit points instead. At zero it collapses: a tower to a rubble heap, a bridge
 * into the gap below (anything on it falls).
 */
export interface Structure {
  id: number;
  kind: 'tower' | 'bridge' | 'rope' | 'ship' | 'tomb' | 'crypt' | 'shrine';
  /** Inclusive column range. */
  from: number;
  to: number;
  hp: number;
  top(x: number): number;
  rubble(x: number): number;
}

export interface MapLayout {
  mapId: MapId;
  /** Solid ground, ignoring gaps and buildings. Used for scenery too, so it is defined for any x. */
  base(x: number): number;
  /** True where there is no ground at all. */
  gap(x: number): boolean;
  /**
   * Underside of a floating island. A crater that digs down to it punches a hole right through.
   * Null on maps that sit on bedrock.
   */
  bottom: ((x: number) => number) | null;
  structures: readonly Structure[];
  /** The ground at the start of a match. */
  initial(x: number): number;
}

const smooth = (v: number) => {
  const t = Math.min(1, Math.max(0, v));
  return t * t * (3 - 2 * t);
};

// ------------------------------------------------------------------ islands

/** Floating islands, as inclusive x ranges. Gaps between them are open sky. */
export const ISLANDS: readonly [number, number][] = [
  [0, 640], [800, 1420], [1600, 2000], [2180, 2800], [2960, WORLD.width],
];

function islandAt(x: number): [number, number] | null {
  for (const r of ISLANDS) if (x >= r[0] && x <= r[1]) return r;
  return null;
}

/** Distance from x to the nearest edge that drops into the sky (the world's own edges do not count). */
function edgeDistance(x: number, r: [number, number]): number {
  const left = r[0] <= 0 ? Infinity : x - r[0];
  const right = r[1] >= WORLD.width ? Infinity : r[1] - x;
  return Math.min(left, right);
}

function islandsLayout(): MapLayout {
  const base = terrainProfile('islands');
  const top = (x: number) => {
    const r = islandAt(x);
    if (!r) return base(x);
    // The lip rounds over a little at each edge.
    return base(x) + 18 * (1 - smooth(edgeDistance(x, r) / 40));
  };
  const bottom = (x: number) => {
    const r = islandAt(x);
    if (!r) return top(x);
    return top(x) + 70 + 200 * smooth(edgeDistance(x, r) / 230);
  };
  const ropes: Structure[] = [
    [640, 800],
    [2800, 2960],
  ].map(([a, b], i) => {
    const ya = top(a!);
    const yb = top(b!);
    return {
      id: i,
      kind: 'rope',
      from: a! + 1,
      to: b! - 1,
      hp: 30,
      top: (x: number) => {
        const u = (x - a!) / (b! - a!);
        return ya + (yb - ya) * u + 14 * Math.sin(Math.PI * u);
      },
      rubble: () => VOID_Y,
    };
  });
  return {
    mapId: 'islands',
    base,
    gap: (x) => islandAt(x) === null,
    bottom,
    structures: ropes,
    initial: (x) => initialWith(ropes, x, () => (islandAt(x) ? top(x) : VOID_Y)),
  };
}

// ------------------------------------------------------------------ junkyard

/** The river gorge in the middle of Junkyard City. */
export const RIVER: readonly [number, number] = [1700, 1900];

function junkyardLayout(): MapLayout {
  const base = terrainProfile('junkyard');
  const gap = (x: number) => x > RIVER[0] && x < RIVER[1];
  const tower = (id: number, from: number, to: number, roof: number, hp: number): Structure => {
    const mid = (from + to) / 2;
    const hw = (to - from) / 2;
    return {
      id, kind: 'tower', from, to, hp,
      top: () => roof,
      // A heap of rubble, highest in the middle and meeting the ground at both sides.
      rubble: (x) => base(x) - 28 * (1 - ((x - mid) / hw) ** 2) - 4 * Math.sin(x * 0.4),
    };
  };
  const ya = base(RIVER[0]);
  const yb = base(RIVER[1]);
  const structures: Structure[] = [
    tower(0, 690, 810, 420, 70),
    tower(1, 1240, 1330, 480, 55),
    {
      id: 2, kind: 'bridge', from: RIVER[0] + 1, to: RIVER[1] - 1, hp: 60,
      top: (x) => ya + ((yb - ya) * (x - RIVER[0])) / (RIVER[1] - RIVER[0]),
      rubble: () => VOID_Y,
    },
    tower(3, 2270, 2360, 480, 55),
    tower(4, 2790, 2910, 420, 70),
  ];
  return {
    mapId: 'junkyard',
    base,
    gap,
    bottom: null,
    structures,
    initial: (x) => initialWith(structures, x, () => (gap(x) ? VOID_Y : base(x))),
  };
}

// ------------------------------------------------------------------ Phase 11 maps

/** The bay in Pirate Cove (open sea between the beaches). */
export const BAY: readonly [number, number] = [1480, 2120];

function coveLayout(): MapLayout {
  const base = terrainProfile('cove');
  const gap = (x: number) => x > BAY[0] && x < BAY[1];
  const ya = base(BAY[0]);
  const yb = base(BAY[1]);
  // The pirate ship's deck, moored across the bay: gangplank ramps at both ends, flat deck between.
  const deck = 560;
  const ship: Structure = {
    id: 0, kind: 'ship', from: BAY[0] + 1, to: BAY[1] - 1, hp: 90,
    top: (x) => {
      const ra = smooth((x - BAY[0]) / 90);
      const rb = smooth((BAY[1] - x) / 90);
      const edge = x < (BAY[0] + BAY[1]) / 2 ? ya + (deck - ya) * ra : yb + (deck - yb) * rb;
      return edge;
    },
    rubble: () => VOID_Y,
  };
  const structures = [ship];
  return {
    mapId: 'cove', base, gap, bottom: null, structures,
    initial: (x) => initialWith(structures, x, () => (gap(x) ? VOID_Y : base(x))),
  };
}

function graveyardLayout(): MapLayout {
  const base = terrainProfile('graveyard');
  const C = WORLD.width / 2;
  const block = (id: number, kind: Structure['kind'], at: number, hw: number, height: number, hp: number): Structure => {
    const roof = Math.min(base(at - hw), base(at + hw), base(at)) - height;
    return {
      id, kind, from: Math.round(at - hw), to: Math.round(at + hw), hp,
      top: () => roof,
      rubble: (x) => base(x) - 10 * (1 - ((x - at) / hw) ** 2),
    };
  };
  const structures: Structure[] = [
    block(0, 'tomb', 640, 14, 46, 18),
    block(1, 'tomb', 1020, 16, 54, 20),
    block(2, 'tomb', 1320, 13, 40, 16),
    block(3, 'crypt', C, 80, 120, 80),
    block(4, 'tomb', 2280, 13, 40, 16),
    block(5, 'tomb', 2580, 16, 54, 20),
    block(6, 'tomb', 2960, 14, 46, 18),
  ];
  return {
    mapId: 'graveyard', base, gap: () => false, bottom: null, structures,
    initial: (x) => initialWith(structures, x, () => base(x)),
  };
}

/** Jungle Temple ravines, crossed by vine bridges. */
export const RAVINES: readonly [number, number][] = [[880, 1020], [2580, 2720]];

function templeLayout(): MapLayout {
  const base = terrainProfile('temple');
  const C = WORLD.width / 2;
  const gap = (x: number) => RAVINES.some(([a, b]) => x > a && x < b);
  const vines: Structure[] = RAVINES.map(([a, b], i) => {
    const ya = base(a);
    const yb = base(b);
    return {
      id: i, kind: 'rope', from: a + 1, to: b - 1, hp: 28,
      top: (x: number) => {
        const u = (x - a) / (b - a);
        return ya + (yb - ya) * u + 16 * Math.sin(Math.PI * u);
      },
      rubble: () => VOID_Y,
    };
  });
  const roof = base(C) - 70;
  const shrine: Structure = {
    id: 2, kind: 'shrine', from: C - 44, to: C + 44, hp: 70,
    top: () => roof,
    rubble: (x) => base(x) - 22 * (1 - ((x - C) / 44) ** 2),
  };
  const structures = [...vines, shrine];
  return {
    mapId: 'temple', base, gap, bottom: null, structures,
    initial: (x) => initialWith(structures, x, () => (gap(x) ? VOID_Y : base(x))),
  };
}

function initialWith(structures: readonly Structure[], x: number, ground: () => number): number {
  for (const s of structures) if (x >= s.from && x <= s.to) return s.top(x);
  return ground();
}

// ------------------------------------------------------------------ registry

const cache = new Map<MapId, MapLayout>();

export function layoutFor(mapId: MapId): MapLayout {
  let l = cache.get(mapId);
  if (l) return l;
  if (mapId === 'islands') l = islandsLayout();
  else if (mapId === 'junkyard') l = junkyardLayout();
  else if (mapId === 'cove') l = coveLayout();
  else if (mapId === 'graveyard') l = graveyardLayout();
  else if (mapId === 'temple') l = templeLayout();
  else {
    const base = terrainProfile(mapId);
    l = { mapId, base, gap: () => false, bottom: null, structures: [], initial: base };
  }
  cache.set(mapId, l);
  return l;
}

/** The structure standing on column x, if it is still up. */
export function structureAt(mapId: MapId, x: number, wrecked: readonly number[]): Structure | null {
  for (const s of layoutFor(mapId).structures) {
    if (x >= s.from && x <= s.to && !wrecked.includes(s.id)) return s;
  }
  return null;
}

/** True if x is somewhere a tank can safely start: solid ground, off roofs and bridges, out of lava. */
export function spawnSafe(mapId: MapId, terrain: readonly number[], x: number): boolean {
  const layout = layoutFor(mapId);
  for (let d = -70; d <= 70; d += 5) {
    const c = Math.round(x + d);
    if (c >= 0 && c < terrain.length && isVoid(terrain[c]!)) return false;
  }
  for (const s of layout.structures) if (x > s.from - 55 && x < s.to + 55) return false;
  const lava = MAPS[mapId].rules.lava;
  if (lava) {
    const c = Math.round(Math.min(terrain.length - 1, Math.max(0, x)));
    if (terrain[c]! > lava.topY - 12) return false; // high enough to stay dry all match
  }
  return true;
}
