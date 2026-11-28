import { TEAM_IDS } from '../constants';
import type { GameMode, TeamId } from '../types';

export interface TurnEntry {
  id: string;
  team: TeamId | null;
}

/**
 * Decides who acts next.
 *  - Free-for-All: fixed order, cycling.
 *  - Team: strictly alternates between teams; each team cycles through its own members,
 *    so uneven teams (2v3) still alternate correctly.
 * Eliminated players are skipped via the `isAlive` callback.
 */
export class TurnQueue {
  private readonly lanes: TurnEntry[][];
  private readonly pointers: number[];
  private nextLane = 0;

  constructor(entries: readonly TurnEntry[], mode: GameMode) {
    this.lanes =
      mode === 'team'
        ? TEAM_IDS.map((t) => entries.filter((e) => e.team === t)).filter((l) => l.length > 0)
        : [[...entries]];
    this.pointers = this.lanes.map(() => 0);
  }

  next(isAlive: (id: string) => boolean = () => true): TurnEntry | null {
    for (let a = 0; a < this.lanes.length; a += 1) {
      const laneIdx = (this.nextLane + a) % this.lanes.length;
      const lane = this.lanes[laneIdx]!;
      for (let i = 0; i < lane.length; i += 1) {
        const idx = (this.pointers[laneIdx]! + i) % lane.length;
        const entry = lane[idx]!;
        if (isAlive(entry.id)) {
          this.pointers[laneIdx] = (idx + 1) % lane.length;
          this.nextLane = (laneIdx + 1) % this.lanes.length;
          return entry;
        }
      }
    }
    return null;
  }
}

/** The first `count` turns if nobody is eliminated. Handy for the lobby and tests. */
export function previewTurnOrder(
  entries: readonly TurnEntry[],
  mode: GameMode,
  count: number,
): TurnEntry[] {
  const q = new TurnQueue(entries, mode);
  const out: TurnEntry[] = [];
  for (let i = 0; i < count; i += 1) {
    const e = q.next();
    if (!e) break;
    out.push(e);
  }
  return out;
}
