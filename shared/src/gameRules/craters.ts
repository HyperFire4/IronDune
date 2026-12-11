import { BEDROCK, WORLD } from '../constants';
import type { BlastEvent, Crater, MapId, MatchInit } from '../types';
import { VOID_Y, isVoid, layoutFor } from './mapLayout';

/** A span of world x positions, inclusive. */
export interface Span {
  from: number;
  to: number;
}

/** Highest a mound (volcano bomb) can build the ground. */
const MOUND_TOP = 160;

const round1 = (v: number) => Math.round(v * 10) / 10;

/** What a map adds to digging: island undersides to punch through, and standing buildings that do not dig. */
export interface DigRules {
  bottom: ((x: number) => number) | null;
  /** Structures already down (their ids). Standing ones keep their columns. */
  wrecked: readonly number[];
  mapId: MapId;
}

export function digRules(mapId: MapId, wrecked: readonly number[] = []): DigRules {
  return { mapId, bottom: layoutFor(mapId).bottom, wrecked };
}

const join = (a: Span | null, b: Span | null): Span | null =>
  !a ? b : !b ? a : { from: Math.min(a.from, b.from), to: Math.max(a.to, b.to) };

/**
 * Digs a smooth bowl into the heightmap. The surface drops by `depth` at the centre and meets the
 * old ground with no step at the rim, so tanks can always drive out. It digs relative to the
 * current surface, so a crater on a slope follows the slope instead of cutting a cliff.
 * A negative depth builds a mound instead (lava bombs). On a floating island, digging down to the
 * underside opens a hole to the sky.
 * Server and clients run this same function on the same numbers, and the results match exactly.
 * Returns the columns that changed, or null if nothing did.
 */
export function carveCrater(
  terrain: number[],
  c: Pick<Crater, 'x' | 'radius' | 'depth'>,
  rules?: DigRules,
): Span | null {
  if (!(c.radius > 0) || !c.depth || !Number.isFinite(c.depth)) return null; // some ammo digs nothing
  const floor = WORLD.height - BEDROCK;
  const lo = Math.max(0, Math.ceil(c.x - c.radius));
  const hi = Math.min(terrain.length - 1, Math.floor(c.x + c.radius));
  const standing = rules ? layoutFor(rules.mapId).structures.filter((s) => !rules.wrecked.includes(s.id)) : [];
  let from = Infinity;
  let to = -Infinity;
  for (let x = lo; x <= hi; x += 1) {
    if (isVoid(terrain[x]!)) continue;
    if (standing.some((s) => x >= s.from && x <= s.to)) continue;
    const u = (x - c.x) / c.radius;
    const w = 1 - u * u;
    const dig = c.depth * w * w;
    if (Math.abs(dig) < 0.05) continue;
    let next: number;
    if (dig < 0) next = round1(Math.max(MOUND_TOP, terrain[x]! + dig));
    else if (rules?.bottom) next = terrain[x]! + dig >= rules.bottom(x) - 4 ? VOID_Y : round1(terrain[x]! + dig);
    else next = round1(Math.min(floor, terrain[x]! + dig));
    if (next === terrain[x]) continue;
    terrain[x] = next;
    if (x < from) from = x;
    if (x > to) to = x;
  }
  return from === Infinity ? null : { from, to };
}

/** A structure collapses: its columns become rubble (or, for a bridge, nothing). */
export function wreckStructure(terrain: number[], mapId: MapId, id: number): Span | null {
  const s = layoutFor(mapId).structures.find((v) => v.id === id);
  if (!s) return null;
  for (let x = s.from; x <= s.to; x += 1) terrain[x] = round1(s.rubble(x));
  if (!s.topple) return { from: s.from, to: s.to };
  // v2.0: a pillar topples over and lies on the ground beside its stump.
  const t = s.topple;
  for (let x = Math.max(0, t.from); x <= Math.min(terrain.length - 1, t.to); x += 1) {
    if (isVoid(terrain[x]!)) continue;
    terrain[x] = round1(Math.max(MOUND_TOP, terrain[x]! - t.height(x)));
  }
  return { from: Math.min(s.from, t.from), to: Math.max(s.to, t.to) };
}

/** Applies one crater event, exactly as the server did: dig first, then any collapses. */
export function applyCrater(terrain: number[], c: Crater, rules: DigRules & { wrecked: number[] }): Span | null {
  let span = carveCrater(terrain, c, rules);
  for (const id of c.wreck ?? []) {
    if (rules.wrecked.includes(id)) continue;
    rules.wrecked.push(id);
    span = join(span, wreckStructure(terrain, rules.mapId, id));
  }
  return span;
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
  init.wrecked ??= [];
  const rules = { ...digRules(init.mapId, init.wrecked), wrecked: init.wrecked };
  const craters = blasts.flatMap((b) => (b.crater ? [b.crater] : [])).sort((a, b) => a.n - b.n);
  for (const c of craters) {
    if (c.n <= init.terrainVersion) continue;
    if (c.n !== init.terrainVersion + 1) {
      gap = true;
      break;
    }
    const span = applyCrater(init.terrain, c, rules);
    init.terrainVersion = c.n;
    dirty = join(dirty, span);
  }
  if (serverVersion > init.terrainVersion) gap = true;
  return { dirty, gap };
}
