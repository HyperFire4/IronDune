import type { Career } from './career';

/**
 * A rank for the service record and the dog tag on the home screen (v1.6). Only for fun: it is
 * worked out from the record on this device and changes nothing in a match.
 */
export interface Rank {
  /** 0 = Recruit ... 9 = General */
  level: number;
  name: string;
  /** Merit points so far, and the points the next rank needs (null at the top). */
  points: number;
  next: number | null;
  nextName: string | null;
}

const RANKS: readonly [name: string, points: number][] = [
  ['Recruit', 0],
  ['Private', 4],
  ['Corporal', 12],
  ['Sergeant', 28],
  ['Staff Sergeant', 50],
  ['Lieutenant', 80],
  ['Captain', 125],
  ['Major', 185],
  ['Colonel', 270],
  ['General', 400],
];

/** One point a match played, three a win, one a kill. */
export const meritPoints = (c: Pick<Career, 'matches' | 'wins' | 'kills'>): number => c.matches + c.wins * 3 + c.kills;

export function rankFor(c: Pick<Career, 'matches' | 'wins' | 'kills'>): Rank {
  const points = meritPoints(c);
  let level = 0;
  for (let i = 0; i < RANKS.length; i += 1) if (points >= RANKS[i]![1]) level = i;
  const nxt = RANKS[level + 1];
  return { level, name: RANKS[level]![0], points, next: nxt ? nxt[1] : null, nextName: nxt ? nxt[0] : null };
}

/** How far through the current rank, 0..1 (1 at the top rank). */
export function rankProgress(r: Rank): number {
  if (r.next === null) return 1;
  const from = RANKS[r.level]![1];
  return Math.max(0, Math.min(1, (r.points - from) / (r.next - from)));
}
