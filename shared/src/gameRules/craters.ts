import { BEDROCK, WORLD } from '../constants';
import type { BlastEvent, Crater, MatchInit } from '../types';

/** A span of world x positions, inclusive. */
export interface Span {
  from: number;
  to: number;
}

const round1 = (v: number) => Math.round(v * 10) / 10;

/**
 * Digs a smooth bowl into the heightmap. The surface drops by `depth` at the centre and meets the
 * old ground with no step at the rim, so tanks can always drive out. It digs relative to the
 * current surface, so a crater on a slope follows the slope instead of cutting a cliff.
 * Server and clients run this same function on the same numbers, and the results match exactly.
 * Returns the columns that changed, or null if nothing did.
 */
export function carveCrater(terrain: number[], c: Pick<Crater, 'x' | 'radius' | 'depth'>): Span | null {
  if (!(c.radius > 0) || !(c.depth > 0)) return null; // some ammo digs nothing
  const floor = WORLD.height - BEDROCK;
  const lo = Math.max(0, Math.ceil(c.x - c.radius));
  const hi = Math.min(terrain.length - 1, Math.floor(c.x + c.radius));
  let from = Infinity;
  let to = -Infinity;
  for (let x = lo; x <= hi; x += 1) {
    const u = (x - c.x) / c.radius;
    const w = 1 - u * u;
    const dig = c.depth * w * w;
    if (dig < 0.05) continue;
    const next = round1(Math.min(floor, terrain[x]! + dig));
    if (next === terrain[x]) continue;
    terrain[x] = next;
    if (x < from) from = x;
    if (x > to) to = x;
  }
  return from === Infinity ? null : { from, to };
}

export interface CraterSync {
  /** The columns that changed, for the renderer to repaint. */
  dirty: Span | null;
  /** True if this client has missed a crater and should ask the server for the whole terrain again. */
  gap: boolean;
}

/**
 * Brings a client's terrain up to date from the blasts in a snapshot. Craters are applied once and
 * in order: ones the terrain already has are skipped (so replays and late joins are harmless), and
 * a missing one is reported instead of being papered over.
 */
export function syncCraters(init: MatchInit, blasts: readonly BlastEvent[], serverVersion: number): CraterSync {
  let dirty: Span | null = null;
  let gap = false;
  const craters = blasts.flatMap((b) => (b.crater ? [b.crater] : [])).sort((a, b) => a.n - b.n);
  for (const c of craters) {
    if (c.n <= init.terrainVersion) continue;
    if (c.n !== init.terrainVersion + 1) {
      gap = true;
      break;
    }
    const span = carveCrater(init.terrain, c);
    init.terrainVersion = c.n;
    if (span) dirty = dirty ? { from: Math.min(dirty.from, span.from), to: Math.max(dirty.to, span.to) } : span;
  }
  if (serverVersion > init.terrainVersion) gap = true;
  return { dirty, gap };
}
