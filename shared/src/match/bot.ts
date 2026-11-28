import { MATCH } from '../constants';
import type { Match } from './Match';

/**
 * Placeholder opponent for Phase 3: wanders a little, pauses, ends its turn.
 * Phase 4 replaces the decision-making with aiming and firing. The plumbing stays.
 */
export class BotBrain {
  private turnKey = -1;
  private dir: -1 | 1 = 1;
  private driveFor = 0;
  private pause = 0;
  private lastCurrent: string | null = null;
  private turnsSeen = 0;

  constructor(private readonly random: () => number) {}

  update(match: Match, botId: string, dt: number): void {
    if (match.current !== botId) {
      this.lastCurrent = match.current;
      this.turnKey = -1;
      return;
    }
    if (this.turnKey !== this.turnsSeen || this.lastCurrent !== botId) {
      this.turnsSeen += 1;
      this.turnKey = this.turnsSeen;
      this.lastCurrent = botId;
      this.dir = this.random() < 0.5 ? -1 : 1;
      this.driveFor = (50 + this.random() * 150) / MATCH.moveSpeed;
      this.pause = 0.7 + this.random() * 0.9;
    }
    if (this.driveFor > 0) {
      match.setMove(botId, this.dir);
      this.driveFor -= dt;
      if (this.driveFor <= 0) match.setMove(botId, 0);
      return;
    }
    this.pause -= dt;
    if (this.pause <= 0) {
      match.endTurn(botId);
      this.turnKey = -1;
      this.lastCurrent = null;
    }
  }
}
