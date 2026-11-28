import { MATCH, WORLD } from '../constants';
import type { GameMode, MapId, TeamId } from '../types';

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (v: number) => {
  const t = clamp01(v);
  return t * t * (3 - 2 * t);
};
const TAU = Math.PI * 2;

/**
 * Surface height (y grows downward) for any x, including the scenery outside the playable area.
 * Hand-authored per map. Ramps are kept gentle enough for tanks to climb.
 */
export function terrainProfile(mapId: MapId): (x: number) => number {
  switch (mapId) {
    case 'desert':
      return (x) =>
        560 + 50 * Math.sin((x * TAU) / 900 + 0.6) + 22 * Math.sin((x * TAU) / 330 + 2.0) + 7 * Math.sin((x * TAU) / 140);
    case 'snowfield':
      return (x) =>
        470 + 190 * Math.exp(-(((x - WORLD.width / 2) / 260) ** 2)) + 16 * Math.sin((x * TAU) / 260 + 1) + 7 * Math.sin((x * TAU) / 110);
    case 'canyon':
      return (x) => {
        const u = Math.abs(x - WORLD.width / 2);
        return (
          700 +
          (560 - 700) * smooth((u - 100) / 200) +
          (430 - 560) * smooth((u - 420) / 200) +
          3 * Math.sin(x * 0.045) +
          2 * Math.sin(x * 0.11)
        );
      };
  }
}

/** Integer-x heightmap for the playable width. Index = x. */
export function generateTerrain(mapId: MapId): number[] {
  const f = terrainProfile(mapId);
  const out: number[] = [];
  for (let x = 0; x <= WORLD.width; x += 1) out.push(Math.round(f(x) * 10) / 10);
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

/** Tilt for a tank resting on the ground at x, in radians. */
export function surfaceAngle(terrain: readonly number[], x: number): number {
  return Math.atan2(surfaceY(terrain, x + 14) - surfaceY(terrain, x - 14), 28);
}

function flatSpot(terrain: readonly number[], x: number, lo: number, hi: number): number {
  for (let d = 0; d <= 60; d += 2) {
    for (const sx of [x + d, x - d]) {
      if (sx >= lo && sx <= hi && Math.abs(surfaceSlope(terrain, sx, 14)) < 0.3) return sx;
    }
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
): number[] {
  const W = WORLD.width;
  const gap = MATCH.tankSpacing + 6;
  const placed: number[] = [];
  const out: number[] = new Array(teams.length).fill(0);

  const spread = (idx: number[], from: number, to: number) => {
    idx.forEach((playerIdx, k) => {
      const want = idx.length === 1 ? (from + to) / 2 : from + ((to - from) * k) / (idx.length - 1);
      let x = flatSpot(terrain, want, MATCH.edgeMargin + 10, W - MATCH.edgeMargin - 10);
      while (placed.some((p) => Math.abs(p - x) < gap)) x += from < W / 2 ? gap / 2 : -gap / 2;
      placed.push(x);
      out[playerIdx] = x;
    });
  };

  if (mode === 'team') {
    spread(teams.flatMap((t, i) => (t === 'blue' ? [i] : [])), 70, 560);
    spread(teams.flatMap((t, i) => (t === 'red' ? [i] : [])).reverse(), W - 70, W - 560);
  } else {
    spread(teams.map((_, i) => i), 110, W - 110);
  }
  return out;
}
