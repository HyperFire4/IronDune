import { MAPS, WORLD, coreX } from '../constants';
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
  kind: StructureKind;
  /** Inclusive column range. */
  from: number;
  to: number;
  hp: number;
  /**
   * v1.5: a blast must do at least this much damage to it to count at all, so only heavy hits
   * crack Arctic ice or bring down a city building. Missing means every hit counts.
   */
  minHit?: number;
  /** v1.5: comes down with any of these (a walkway between two buildings falls with either). */
  dependsOn?: number[];
  /**
   * v2.0 Colosseum pillars: when it comes down it topples over to one side and lies there as a
   * long mound of broken stone, from `from` to `to`, `height(x)` above the ground. Tanks under it
   * are crushed (MapRules.crush).
   */
  topple?: { dir: -1 | 1; from: number; to: number; height(x: number): number };
  top(x: number): number;
  rubble(x: number): number;
}

export type StructureKind = 'tower' | 'bridge' | 'rope' | 'ship' | 'tomb' | 'crypt' | 'shrine'
  // v1.5
  | 'ice' | 'building' | 'walkway' | 'hut'
  // v2.0
  | 'gingerbread' | 'pillar';

/**
 * Structures that stand on the ground (a building, a tomb): when they fall they leave rubble on
 * the ground under them. The others (bridges, ships, ice, walkways) span a gap and fall into it.
 */
export const isStanding = (kind: StructureKind): boolean =>
  kind === 'tower' || kind === 'tomb' || kind === 'crypt' || kind === 'shrine' || kind === 'building' || kind === 'hut'
  || kind === 'gingerbread' || kind === 'pillar';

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

/**
 * Floating islands, as inclusive x ranges. Gaps between them are open sky.
 * v1.3: no border flags any more. The two end islands stop where their land visibly ends, and past
 * that is open sky on every side: drive (or get blasted) off the end and you fall.
 */
export const ISLANDS: readonly [number, number][] = [
  [coreX(-300), coreX(640)], [coreX(800), coreX(1420)], [coreX(1600), coreX(2000)], [coreX(2180), coreX(2800)],
  [coreX(2960), coreX(WORLD.coreWidth + 300)],
];

/** The part of the world worth looking at: Sky Islands is open sky past its end islands. */
export function playSpan(mapId: MapId): [number, number] {
  if (mapId === 'islands') return [ISLANDS[0]![0], ISLANDS[ISLANDS.length - 1]![1]];
  return [0, WORLD.width];
}

function islandAt(x: number): [number, number] | null {
  for (const r of ISLANDS) if (x >= r[0] && x <= r[1]) return r;
  return null;
}

/** Distance from x to the nearest edge that drops into the sky. */
function edgeDistance(x: number, r: [number, number]): number {
  return Math.min(x - r[0], r[1] - x);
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
    [coreX(640), coreX(800)],
    [coreX(2800), coreX(2960)],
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
export const RIVER: readonly [number, number] = [coreX(1700), coreX(1900)];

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
    tower(0, coreX(690), coreX(810), 420, 70),
    tower(1, coreX(1240), coreX(1330), 480, 55),
    {
      id: 2, kind: 'bridge', from: RIVER[0] + 1, to: RIVER[1] - 1, hp: 60,
      top: (x) => ya + ((yb - ya) * (x - RIVER[0])) / (RIVER[1] - RIVER[0]),
      rubble: () => VOID_Y,
    },
    tower(3, coreX(2270), coreX(2360), 480, 55),
    tower(4, coreX(2790), coreX(2910), 420, 70),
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
export const BAY: readonly [number, number] = [coreX(1480), coreX(2120)];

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
    block(0, 'tomb', coreX(640), 14, 46, 18),
    block(1, 'tomb', coreX(1020), 16, 54, 20),
    block(2, 'tomb', coreX(1320), 13, 40, 16),
    block(3, 'crypt', C, 80, 120, 80),
    block(4, 'tomb', coreX(2280), 13, 40, 16),
    block(5, 'tomb', coreX(2580), 16, 54, 20),
    block(6, 'tomb', coreX(2960), 14, 46, 18),
    // v1.3: a few more on the new ground behind each side.
    block(7, 'tomb', coreX(-420), 15, 50, 18),
    block(8, 'tomb', coreX(WORLD.coreWidth + 420), 15, 50, 18),
  ];
  return {
    mapId: 'graveyard', base, gap: () => false, bottom: null, structures,
    initial: (x) => initialWith(structures, x, () => base(x)),
  };
}

/** Jungle Temple ravines, crossed by vine bridges. */
export const RAVINES: readonly [number, number][] = [[coreX(880), coreX(1020)], [coreX(2580), coreX(2720)]];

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

// ------------------------------------------------------------------ v1.5 maps

/** Arctic Base: the frozen lake in the middle. The ice over it is a row of slabs that break. */
export const LAKE: readonly [number, number] = [coreX(1250), coreX(2350)];
/** How many ice slabs cover the lake. */
const ICE_SLABS = 10;

function arcticLayout(): MapLayout {
  const base = terrainProfile('arctic');
  const gap = (x: number) => x > LAKE[0] && x < LAKE[1];
  const ya = base(LAKE[0]);
  const yb = base(LAKE[1]);
  const w = (LAKE[1] - LAKE[0]) / ICE_SLABS;
  const ice: Structure[] = [];
  for (let i = 0; i < ICE_SLABS; i += 1) {
    const a = Math.round(LAKE[0] + i * w);
    const b = Math.round(LAKE[0] + (i + 1) * w);
    ice.push({
      id: i, kind: 'ice', from: Math.max(LAKE[0] + 1, a), to: Math.min(LAKE[1] - 1, b - 1), hp: 50, minHit: 24,
      top: (x) => ya + ((yb - ya) * (x - LAKE[0])) / (LAKE[1] - LAKE[0]) + 1.5 * Math.sin(x * 0.05),
      rubble: () => VOID_Y,
    });
  }
  // Research huts on both shores: cover until they are blown apart.
  const hut = (id: number, at: number, hw: number, height: number): Structure => {
    const roof = Math.min(base(at - hw), base(at + hw), base(at)) - height;
    return {
      id, kind: 'hut', from: Math.round(at - hw), to: Math.round(at + hw), hp: 55,
      top: () => roof,
      rubble: (x) => base(x) - 14 * (1 - ((x - at) / hw) ** 2),
    };
  };
  const huts = [
    hut(ICE_SLABS, coreX(-380), 50, 72),
    hut(ICE_SLABS + 1, coreX(440), 42, 64),
    hut(ICE_SLABS + 2, coreX(WORLD.coreWidth - 440), 42, 64),
    hut(ICE_SLABS + 3, coreX(WORLD.coreWidth + 380), 50, 72),
  ];
  const structures = [...ice, ...huts];
  return {
    mapId: 'arctic', base, gap, bottom: null, structures,
    initial: (x) => initialWith(structures, x, () => (gap(x) ? VOID_Y : base(x))),
  };
}

/**
 * City Rooftops: a row of buildings with narrow alleys between them, crossed by walkways. The
 * battle is fought on the roofs. Buildings only take heavy hits; one that falls drops everything
 * on it (and its walkways) down to the street.
 * Each entry: building width and roof height (y down), from the middle of the map outwards.
 */
const CITY: readonly [number, number][] = [
  [360, 430], [300, 480], [380, 515], [320, 470], [420, 500], [300, 540], [360, 495], [420, 520],
];
const ALLEY = 70;

/** Where every building stands: [from, to, roof], left to right. */
export function cityBlocks(): [number, number, number][] {
  const mid = WORLD.width / 2;
  const out: [number, number, number][] = [];
  const [w0, r0] = CITY[0]!;
  out.push([mid - w0 / 2, mid + w0 / 2, r0]);
  let left = mid - w0 / 2;
  let right = mid + w0 / 2;
  for (let i = 1; i < CITY.length && (left > 0 || right < WORLD.width); i += 1) {
    const [w, r] = CITY[i]!;
    const l1 = left - ALLEY;
    if (l1 > 0) out.unshift([Math.max(0, l1 - w), l1, r]);
    const r1 = right + ALLEY;
    if (r1 < WORLD.width) out.push([r1, Math.min(WORLD.width, r1 + w), r]);
    left = l1 - w;
    right = r1 + w;
  }
  return out.map(([a, b, r]) => [Math.round(a), Math.round(b), r]);
}

function rooftopsLayout(): MapLayout {
  const base = terrainProfile('rooftops');
  const blocks = cityBlocks();
  const structures: Structure[] = [];
  blocks.forEach(([from, to, roof], i) => {
    const mid = (from + to) / 2;
    const hw = (to - from) / 2;
    structures.push({
      id: i, kind: 'building', from, to: to - 1, hp: 100, minHit: 25,
      top: () => roof,
      // A big heap of broken concrete, highest in the middle.
      rubble: (x) => base(x) - 85 * Math.sqrt(Math.max(0, 1 - ((x - mid) / hw) ** 2)) - 6 * Math.sin(x * 0.3),
    });
  });
  // Steel walkways across the alleys. Each falls with either building it hangs from.
  for (let i = 0; i + 1 < blocks.length; i += 1) {
    const a = structures[i]!;
    const b = structures[i + 1]!;
    const ya = a.top(a.to);
    const yb = b.top(b.from);
    const x0 = a.to;
    const x1 = b.from;
    structures.push({
      id: blocks.length + i, kind: 'walkway', from: x0 + 1, to: x1 - 1, hp: 30, dependsOn: [a.id, b.id],
      top: (x) => ya + ((yb - ya) * (x - x0)) / (x1 - x0),
      rubble: (x) => base(x),
    });
  }
  return {
    mapId: 'rooftops', base, gap: () => false, bottom: null, structures,
    initial: (x) => initialWith(structures, x, () => base(x)),
  };
}

// ------------------------------------------------------------------ v2.0 maps

/** Candy Land: a gingerbread house on the rise in the middle. Tough cover on soft ground. */
function candyLayout(): MapLayout {
  const base = terrainProfile('candy');
  const C = WORLD.width / 2;
  const hw = 66;
  const roof = Math.min(base(C - hw), base(C + hw), base(C)) - 96;
  const house: Structure = {
    id: 0, kind: 'gingerbread', from: C - hw, to: C + hw, hp: 80,
    top: () => roof,
    rubble: (x) => base(x) - 26 * (1 - ((x - C) / hw) ** 2) - 3 * Math.sin(x * 0.5),
  };
  const structures = [house];
  return {
    mapId: 'candy', base, gap: () => false, bottom: null, structures,
    initial: (x) => initialWith(structures, x, () => base(x)),
  };
}

/**
 * Colosseum pillars: where (core x), how tall, and which way each one topples. They all fall
 * toward the middle of the arena (the two out on the far ground fall inward too).
 */
const PILLARS: readonly [number, number][] = [
  [-470, 190], [610, 170], [1070, 205], [1460, 160], [2140, 160], [2530, 205], [2990, 170], [4070, 190],
];
/** Half the width of a pillar, and how thick the fallen column lies (world units). */
export const PILLAR_HALF = 21;
const PILLAR_LYING = 24;

function colosseumLayout(): MapLayout {
  const base = terrainProfile('colosseum');
  const C = WORLD.width / 2;
  const structures: Structure[] = PILLARS.map(([cx, height], i) => {
    const at = coreX(cx);
    const roof = Math.min(base(at - PILLAR_HALF), base(at + PILLAR_HALF), base(at)) - height;
    const dir: -1 | 1 = at < C ? 1 : -1;
    // The fallen column starts just past the stump and reaches nearly the pillar's height away.
    const a = dir > 0 ? at + PILLAR_HALF + 1 : at - PILLAR_HALF - Math.round(height * 0.92);
    const b = dir > 0 ? at + PILLAR_HALF + Math.round(height * 0.92) : at - PILLAR_HALF - 1;
    const len = b - a;
    return {
      id: i, kind: 'pillar', from: Math.round(at - PILLAR_HALF), to: Math.round(at + PILLAR_HALF), hp: 45,
      top: () => roof,
      // A broken stump with chunks of stone around it.
      rubble: (x) => base(x) - 34 - 10 * (1 - ((x - at) / PILLAR_HALF) ** 2) - 3 * Math.sin(x * 0.7),
      topple: {
        dir, from: a, to: b,
        // A round column lying on its side, in drums, a little lower toward its far end.
        height: (x) => {
          const u = (x - a) / len;
          const v = dir > 0 ? u : 1 - u;
          const ends = Math.min(1, u * 9, (1 - u) * 9);
          return PILLAR_LYING * ends * (1 - 0.25 * v) * (0.88 + 0.12 * Math.abs(Math.cos(x * 0.16)));
        },
      },
    };
  });
  return {
    mapId: 'colosseum', base, gap: () => false, bottom: null, structures,
    initial: (x) => initialWith(structures, x, () => base(x)),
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
  else if (mapId === 'arctic') l = arcticLayout();
  else if (mapId === 'rooftops') l = rooftopsLayout();
  else if (mapId === 'candy') l = candyLayout();
  else if (mapId === 'colosseum') l = colosseumLayout();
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
  for (const s of layout.structures) {
    if (s.kind === 'building') {
      // City Rooftops: tanks start on the roofs, but not right at the edge of one.
      if (x > s.from - 45 && x < s.from + 45) return false;
      if (x > s.to - 45 && x < s.to + 45) return false;
      continue;
    }
    if (x > s.from - 55 && x < s.to + 55) return false;
    // v2.0: nor where a pillar would fall on it.
    if (s.topple && x > s.topple.from - 50 && x < s.topple.to + 50) return false;
  }
  const lava = MAPS[mapId].rules.lava;
  if (lava) {
    const c = Math.round(Math.min(terrain.length - 1, Math.max(0, x)));
    if (terrain[c]! > lava.topY - 12) return false; // high enough to stay dry all match
  }
  return true;
}
