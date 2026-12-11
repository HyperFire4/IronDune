import { MAPS, MATCH, WORLD, coreX } from '../constants';
import type { GameMode, MapId, TeamId } from '../types';
import { layoutFor, spawnSafe } from './mapLayout';


const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (v: number) => {
  const t = clamp01(v);
  return t * t * (3 - 2 * t);
};
const TAU = Math.PI * 2;
const bump = (x: number, at: number, width: number) => Math.exp(-(((x - at) / width) ** 2));

/**
 * Solid ground height (y grows downward) for any world x, including the scenery outside the playable area.
 * Gaps (sky between islands, the river under the bridge) and buildings are not part of this: see mapLayout.
 *
 * v1.3: the maps grew by half, behind the spawns. Each map is still drawn on its old 3600-wide
 * "core" (see WORLD.expand), and the new ground at both ends is that same land carrying on, plus
 * one extra ridge far back on each side to hide behind. Sky Islands did not grow.
 */
export function terrainProfile(mapId: MapId): (x: number) => number {
  const f = coreProfile(mapId);
  const C = WORLD.coreWidth / 2;
  const ridge = BACK_RIDGE[mapId];
  return (wx) => {
    const x = wx - WORLD.expand;
    if (!ridge) return f(x);
    return f(x) - ridge * bump(Math.abs(x - C), 2330, 230);
  };
}

/** Height of the extra ridge near each far end of the grown maps. */
const BACK_RIDGE: Record<MapId, number> = {
  desert: 70, snowfield: 75, canyon: 45, islands: 0, moon: 55, junkyard: 40, volcano: 60,
  cove: 50, graveyard: 70, temple: 45, storm: 50, arctic: 55, rooftops: 0,
  candy: 70, colosseum: 60, lavalake: 50,
};

/**
 * Hand-authored ground per map, on the map's old 3600-wide core (x = 0 is the old left edge).
 * Ramps are kept gentle enough for tanks to climb.
 */
function coreProfile(mapId: MapId): (x: number) => number {
  const C = WORLD.coreWidth / 2;
  switch (mapId) {
    case 'desert':
      // Long rolling dunes, with one bigger dune ridge on each side to hide behind.
      return (x) =>
        560 +
        50 * Math.sin((x * TAU) / 900 + 0.6) +
        22 * Math.sin((x * TAU) / 330 + 2.0) +
        7 * Math.sin((x * TAU) / 140) -
        70 * bump(x, C * 0.55, 170) -
        70 * bump(x, C * 1.45, 170);
    case 'snowfield':
      // A deep valley in the middle and a rise near each end.
      return (x) =>
        470 +
        200 * bump(x, C, 380 * (C / 1200)) -
        60 * bump(x, C * 0.3, 260) -
        60 * bump(x, C * 1.7, 260) +
        16 * Math.sin((x * TAU) / 260 + 1) +
        7 * Math.sin((x * TAU) / 110);
    case 'canyon':
      return (x) => {
        // Gorge floor in the middle, a ledge, then a high plateau on each side.
        const u = Math.abs(x - C);
        const k = C / 800; // the shape was first drawn for a map 1600 wide
        return (
          700 +
          (560 - 700) * smooth((u - 150 * k) / (200 * k)) +
          (430 - 560) * smooth((u - 430 * k) / (200 * k)) +
          3 * Math.sin(x * 0.045) +
          2 * Math.sin(x * 0.11)
        );
      };
    case 'islands':
      // Island tops. Each island is a little higher toward the middle of the map; the centre one is a hill.
      return (x) => {
        const u = Math.abs(x - C) / C; // 0 middle .. 1 edges
        return (
          455 +
          70 * u * u -
          60 * bump(x, C, 140) +
          14 * Math.sin((x * TAU) / 380 + 0.8) +
          6 * Math.sin((x * TAU) / 150 + 2.1)
        );
      };
    case 'moon':
      // Grey plains pocked with craters: a bowl with a raised rim each.
      return (x) => {
        let y = 560 + 26 * Math.sin((x * TAU) / 1300 + 0.4) + 9 * Math.sin((x * TAU) / 420 + 1.3);
        for (const [at, r, d] of MOON_CRATERS) {
          const q = (x - at) / r;
          y += d * Math.exp(-q * q * 2.2) - d * 0.45 * Math.exp(-((Math.abs(q) - 1.05) ** 2) * 9);
        }
        return y - 70 * bump(x, C * 0.5, 260) - 70 * bump(x, C * 1.5, 260);
      };
    case 'junkyard':
      // City ground: flat lots with junk heaps, dropping to a riverbank in the middle.
      return (x) =>
        600 +
        8 * Math.sin((x * TAU) / 520 + 0.3) +
        4 * Math.sin((x * TAU) / 170) -
        38 * bump(x, 380, 70) -
        30 * bump(x, 1020, 60) -
        30 * bump(x, 2580, 60) -
        38 * bump(x, 3220, 70) -
        20 * bump(x, 1560, 90) -
        20 * bump(x, 2040, 90);
    case 'volcano':
      // The cone in the middle, lava basins either side, rocky ground toward the edges.
      return (x) => {
        const u = Math.abs(x - C);
        // Crater bowl at the summit, a long cone down to the plain, a lava basin each side.
        const cone = u < 90 ? 230 + 50 * (1 - (u / 90) ** 2) : 230 + 370 * smooth((u - 90) / 700);
        return (
          cone +
          110 * bump(u, 930, 110) -
          35 * smooth((u - 1150) / 300) +
          7 * Math.sin((x * TAU) / 230 + 1.7) +
          4 * Math.sin((x * TAU) / 97)
        );
      };
    case 'cove':
      // Sandy beaches falling to the bay in the middle, with a cliff and a fort mound near each end.
      return (x) => {
        const u = Math.abs(x - C);
        return (
          610 -
          130 * smooth((u - 320) / 900) +
          30 * smooth((u - 260) / 120) -
          60 * bump(u, 1500, 160) +
          9 * Math.sin((x * TAU) / 400 + 0.5) +
          4 * Math.sin((x * TAU) / 130)
        );
      };
    case 'graveyard':
      // Rolling moonlit hills: a hill each side, a hollow, then the crypt rise in the middle.
      return (x) =>
        560 -
        85 * bump(x, C * 0.42, 260) -
        85 * bump(x, C * 1.58, 260) +
        60 * bump(x, C * 0.78, 200) +
        60 * bump(x, C * 1.22, 200) -
        40 * bump(x, C, 220) +
        12 * Math.sin((x * TAU) / 300 + 0.9) +
        5 * Math.sin((x * TAU) / 120);
    case 'temple':
      // Jungle floor with a stepped temple pyramid in the middle (diggable stone steps).
      return (x) => {
        const u = Math.abs(x - C);
        let steps = 0;
        for (let k = 0; k < 4; k += 1) steps += 40 * smooth((330 - k * 80 - u) / 52);
        return 600 - steps + 10 * Math.sin((x * TAU) / 460 + 1.1) + 5 * Math.sin((x * TAU) / 150) - 40 * bump(x, 300, 140) - 40 * bump(x, WORLD.coreWidth - 300, 140);
      };
    case 'arctic': {
      // v1.5: snowy shores sloping up from a frozen lake in the middle, low drifts and a hill near each end.
      return (x) => {
        const u = Math.abs(x - C);
        return (
          642 -
          95 * smooth((u - 560) / 520) -
          45 * smooth((u - 1250) / 380) -
          40 * bump(u, 1700, 150) +
          (u > 560 ? 8 * Math.sin((x * TAU) / 340 + 0.4) + 3 * Math.sin((x * TAU) / 120) : 0) * smooth((u - 560) / 120)
        );
      };
    }
    case 'rooftops':
      // v1.5: street level. The buildings stand on it (see mapLayout).
      return (x) => 770 + 3 * Math.sin((x * TAU) / 260);
    // ---------------------------------------------------------------- v2.0
    case 'candy':
      // Rolling sugar hills: a big gumdrop hill on each side to hide behind, a hollow, and a low
      // rise in the middle where the gingerbread house stands.
      return (x) =>
        585 +
        34 * Math.sin((x * TAU) / 1000 + 0.9) +
        16 * Math.sin((x * TAU) / 360 + 1.4) +
        5 * Math.sin((x * TAU) / 130) -
        75 * bump(x, C * 0.48, 190) -
        75 * bump(x, C * 1.52, 190) +
        35 * bump(x, C * 0.8, 160) +
        35 * bump(x, C * 1.2, 160) -
        40 * bump(x, C, 230);
    case 'colosseum':
      // The arena floor: packed sand, nearly flat, with a low stone dais in the middle and the
      // ground rising toward the arena wall at each end.
      return (x) => {
        const u = Math.abs(x - C);
        return (
          612 +
          5 * Math.sin((x * TAU) / 420 + 0.7) +
          2.5 * Math.sin((x * TAU) / 150) -
          34 * smooth((150 - u) / 40) -
          60 * smooth((u - 1550) / 300)
        );
      };
    case 'lavalake':
      // A lake of lava in the middle with an obsidian island, then rock terraces climbing out of
      // it on both sides. The lava rises a step every round, eating the terraces from the bottom.
      return (x) => {
        const u = Math.abs(x - C);
        let y = 728;
        for (const at of [430, 630, 830, 1030, 1230]) y -= 52 * smooth((u - at) / 70);
        return (
          y -
          100 * bump(u, 0, 110) -
          55 * bump(u, 270, 45) +
          (u > 400 ? 5 * Math.sin((x * TAU) / 210 + 0.3) + 3 * Math.sin((x * TAU) / 77) : 6 * Math.sin((x * TAU) / 90))
        );
      };
    case 'storm':
      // Open grassy plains with long low hills: nowhere to hide from the sky.
      return (x) =>
        580 +
        45 * Math.sin((x * TAU) / 1100 + 0.3) +
        20 * Math.sin((x * TAU) / 420 + 1.7) +
        6 * Math.sin((x * TAU) / 140) -
        55 * bump(x, C, 260);
  }
}

/** Moon craters: where, how wide, how deep. */
const MOON_CRATERS: readonly [number, number, number][] = [
  [-520, 150, 46], [-150, 70, 20], [4120, 150, 46], [3760, 70, 20],
  [420, 120, 40], [1150, 170, 55], [1800, 110, 38], [2470, 170, 55], [3200, 120, 40], [2950, 60, 18], [660, 60, 18],
];

/** Integer-x heightmap for the playable width. Index = x. Gaps are VOID_Y, buildings and bridges stand on top. */
export function generateTerrain(mapId: MapId): number[] {
  const layout = layoutFor(mapId);
  const out: number[] = [];
  for (let x = 0; x <= WORLD.width; x += 1) out.push(Math.round(layout.initial(x) * 10) / 10);
  return out;
}

export function surfaceY(terrain: readonly number[], x: number): number {
  const last = terrain.length - 1;
  const cx = Math.min(last, Math.max(0, x));
  const i = Math.floor(cx);
  const j = Math.min(last, i + 1);
  return terrain[i]! + (terrain[j]! - terrain[i]!) * (cx - i);
}

/** dy/dx of the ground around x. Positive = ground falls to the right. */
export function surfaceSlope(terrain: readonly number[], x: number, span = 8): number {
  return (surfaceY(terrain, x + span) - surfaceY(terrain, x - span)) / (span * 2);
}

/**
 * Tilt for a tank resting on the ground at x, in radians. A side that hangs over a gap is ignored,
 * so a tank at the very edge of an island sits level instead of tipping into the sky.
 */
export function surfaceAngle(terrain: readonly number[], x: number): number {
  const mid = surfaceY(terrain, x);
  let a = surfaceY(terrain, x - 14);
  let b = surfaceY(terrain, x + 14);
  if (a - mid > 120) a = mid;
  if (b - mid > 120) b = mid;
  return Math.atan2(b - a, 28);
}

function flatSpot(terrain: readonly number[], mapId: MapId, x: number, lo: number, hi: number): number {
  const ok = (sx: number) => sx >= lo && sx <= hi && spawnSafe(mapId, terrain, sx);
  for (let d = 0; d <= 60; d += 2) {
    for (const sx of [x + d, x - d]) if (ok(sx) && Math.abs(surfaceSlope(terrain, sx, 14)) < 0.3) return sx;
  }
  // Fun maps: look further for safe ground (not over a gap, on a roof or in lava).
  // v2.0: far enough to get out of Lava Lake's wide lake.
  for (let d = 0; d <= 1500; d += 4) {
    for (const sx of [x + d, x - d]) if (ok(sx) && Math.abs(surfaceSlope(terrain, sx, 14)) < 0.45) return sx;
  }
  return Math.min(hi, Math.max(lo, x));
}

/**
 * X positions for each player, in the order given. Teams start on opposite sides,
 * teammates spread out; free-for-all spreads everyone across the map.
 */
export function spawnPositions(
  terrain: readonly number[],
  teams: readonly (TeamId | null)[],
  mode: GameMode,
  mapId: MapId = 'desert',
): number[] {
  const W = WORLD.width;
  const gap = MATCH.tankSpacing + 6;
  const placed: number[] = [];
  const out: number[] = new Array(teams.length).fill(0);
  const lo = MATCH.edgeMargin + 10;
  const hi = W - MATCH.edgeMargin - 10;

  const spread = (idx: number[], from: number, to: number) => {
    const sign = from < W / 2 ? 1 : -1;
    idx.forEach((playerIdx, k) => {
      const want = idx.length === 1 ? (from + to) / 2 : from + ((to - from) * k) / (idx.length - 1);
      let x = flatSpot(terrain, mapId, want, lo, hi);
      for (let tries = 0; tries < 200 && placed.some((p) => Math.abs(p - x) < gap); tries += 1) {
        // Slide along until clear, skipping anything unsafe; turn back at the edge.
        let nx = x + (sign * gap) / 2;
        if (nx < lo || nx > hi) nx = x - (sign * gap) / 2;
        x = nx;
        if (!spawnSafe(mapId, terrain, x)) x = flatSpot(terrain, mapId, x + (sign * gap) / 2, lo, hi);
      }
      placed.push(x);
      out[playerIdx] = x;
    });
  };

  if (mode === 'team') {
    // Spawns sit where they always did on the map's core; the new ground is behind them.
    const K = WORLD.coreWidth;
    spread(teams.flatMap((t, i) => (t === 'blue' ? [i] : [])), coreX(90), coreX(K * 0.3));
    spread(teams.flatMap((t, i) => (t === 'red' ? [i] : [])).reverse(), coreX(K - 90), coreX(K * 0.7));
  } else {
    spread(teams.map((_, i) => i), coreX(150), coreX(WORLD.coreWidth - 150));
  }
  return out;
}

/** Wind for a turn: the map scales it (the moon has none). */
export function mapWind(mapId: MapId, random: () => number): number {
  const k = MAPS[mapId].rules.wind;
  if (k <= 0) return 0;
  return Math.round((random() * 2 - 1) * MATCH.windMax * k);
}
