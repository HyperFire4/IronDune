import { DROPS, DROP_RATES, DROP_SHELLS, DROP_WEIGHTS, MATCH, WORLD, type DropKind, type DropRate } from '../constants';
import { isVoid, playSpan } from '../gameRules/mapLayout';
import { surfaceY } from '../gameRules/terrain';
import type { CrateState, MapId, PickupEvent, TankState } from '../types';

/** A crate as the match keeps it: what is inside is known here and never sent until it opens. */
export interface Crate extends CrateState {
  kind: DropKind;
}

interface KeptPickup extends PickupEvent {
  age: number;
}

/**
 * v1.9 supply drops: when crates come down, where they land, and what is in them.
 * The Match decides what opening one does (it owns damage and explosions); this keeps the crates.
 */
export class SupplyDrops {
  crates: Crate[] = [];
  private pickups: KeptPickup[] = [];
  private nextId = 1;
  private nextPickup = 1;
  private turnsSince = 0;
  private readonly rounds: number;

  constructor(
    rate: DropRate | undefined,
    private readonly terrain: number[],
    private readonly mapId: MapId,
    private readonly random: () => number,
  ) {
    this.rounds = DROP_RATES[rate ?? 'off'].rounds;
  }

  get enabled(): boolean {
    return this.rounds > 0;
  }

  /**
   * A new turn started. Every few rounds (a round = each living tank has had a turn) a crate comes
   * down. `blocked(x)` says where one must not land (lava). Returns the new crate, if any.
   */
  onTurn(tanks: readonly TankState[], blocked: (x: number) => boolean): Crate | null {
    if (!this.enabled) return null;
    this.turnsSince += 1;
    const alive = tanks.filter((t) => t.alive);
    if (alive.length < 2) return null;
    if (this.turnsSince < this.rounds * Math.max(2, alive.length)) return null;
    if (this.crates.length >= DROPS.maxOnField) return null;
    const x = this.pickSpot(alive, blocked);
    if (x === null) return null;
    this.turnsSince = 0;
    const crate: Crate = { id: this.nextId++, x, y: surfaceY(this.terrain, x), landsIn: DROPS.fallTime, kind: this.roll() };
    this.crates.push(crate);
    return crate;
  }

  /** Somewhere on solid ground near the fight, clear of tanks and other crates. */
  private pickSpot(alive: readonly TankState[], blocked: (x: number) => boolean): number | null {
    const [spanLo, spanHi] = playSpan(this.mapId);
    const xs = alive.map((t) => t.x);
    const lo = Math.max(spanLo + MATCH.edgeMargin + 60, Math.min(...xs) - DROPS.spread);
    const hi = Math.min(spanHi - MATCH.edgeMargin - 60, Math.max(...xs) + DROPS.spread);
    if (hi <= lo) return null;
    // Half the crates land within a turn's drive of someone (go and get it, or block it); the rest
    // anywhere near the fight, where shooting them open is the way.
    const near = this.random() < DROPS.nearChance ? alive[Math.floor(this.random() * alive.length)]! : null;
    for (let tries = 0; tries < 40; tries += 1) {
      const x = near && tries < 20
        ? Math.round(near.x + (this.random() < 0.5 ? -1 : 1) * (DROPS.near[0] + this.random() * (DROPS.near[1] - DROPS.near[0])))
        : Math.round(lo + this.random() * (hi - lo));
      if (x < lo || x > hi) continue;
      if (!this.solid(x)) continue;
      if (blocked(x)) continue;
      // Relax the spacing a little on later tries, so a crowded map still gets its crate.
      const k = tries < 25 ? 1 : 0.6;
      if (alive.some((t) => Math.abs(t.x - x) < DROPS.tankGap * k)) continue;
      if (this.crates.some((c) => Math.abs(c.x - x) < DROPS.crateGap * k)) continue;
      return x;
    }
    return null;
  }

  /** Ground under x and a little either side (not right at the edge of an island or a riverbank). */
  private solid(x: number): boolean {
    for (const dx of [-24, 0, 24]) {
      const c = Math.round(Math.min(WORLD.width, Math.max(0, x + dx)));
      if (isVoid(this.terrain[c]!)) return false;
    }
    return true;
  }

  private roll(): DropKind {
    const kinds = Object.keys(DROP_WEIGHTS) as DropKind[];
    const total = kinds.reduce((n, k) => n + DROP_WEIGHTS[k], 0);
    let r = this.random() * total;
    for (const k of kinds) {
      r -= DROP_WEIGHTS[k];
      if (r < 0) return k;
    }
    return 'repair';
  }

  /** What a Rare shell crate holds: 1 Nuke or 2 Airstrikes. */
  rollShell(): { ammo: (typeof DROP_SHELLS)[number]['ammo']; count: number } {
    return DROP_SHELLS[Math.floor(this.random() * DROP_SHELLS.length)] ?? DROP_SHELLS[0]!;
  }

  /** Crates float down. Returns true when one landed (worth a snapshot). */
  tick(dt: number): boolean {
    let landed = false;
    for (const c of this.crates) {
      if (c.landsIn <= 0) continue;
      c.landsIn = Math.max(0, c.landsIn - dt);
      if (c.landsIn === 0) landed = true;
    }
    for (const p of this.pickups) p.age += dt;
    this.pickups = this.pickups.filter((p) => p.age < 3);
    return landed;
  }

  /** Where the crate's middle is right now (it may still be in the air). */
  centre(c: Crate): { x: number; y: number } {
    const ground = surfaceY(this.terrain, c.x);
    return { x: c.x, y: ground - DROPS.size / 2 - DROPS.fallHeight * (c.landsIn / DROPS.fallTime) };
  }

  /** A landed crate this tank is touching. */
  touching(t: { x: number; alive: boolean }): Crate | undefined {
    if (!t.alive) return undefined;
    return this.crates.find((c) => c.landsIn <= 0 && Math.abs(c.x - t.x) < DROPS.reach);
  }

  /** Crates a blast at (x, y) reaches. */
  inBlast(x: number, y: number, radius: number): Crate[] {
    if (radius <= 0) return [];
    return this.crates.filter((c) => {
      const p = this.centre(c);
      return Math.hypot(p.x - x, p.y - y) < radius * DROPS.blastReach + DROPS.size / 2;
    });
  }

  /** The ground moved: crates follow it, and any left over a gap, or in lava, are lost. */
  settle(lost: (x: number) => boolean): void {
    this.crates = this.crates.filter((c) => {
      if (!this.solid(c.x) || lost(c.x)) return false;
      c.y = surfaceY(this.terrain, c.x);
      return true;
    });
  }

  /** Takes a crate off the field and records what came out of it. */
  open(c: Crate, event: Omit<PickupEvent, 'id' | 'crateId' | 'x' | 'y' | 'kind'>): PickupEvent {
    this.crates = this.crates.filter((o) => o !== c);
    const p: KeptPickup = {
      id: this.nextPickup++,
      crateId: c.id,
      x: Math.round(c.x * 10) / 10,
      y: Math.round(this.centre(c).y * 10) / 10,
      kind: c.kind,
      ...event,
      age: 0,
    };
    this.pickups.push(p);
    return p;
  }

  /** Drop all crates (match over). */
  clear(): void {
    this.crates = [];
  }

  viewCrates(): CrateState[] {
    return this.crates.map((c) => ({
      id: c.id,
      x: c.x,
      y: Math.round(c.y * 10) / 10,
      landsIn: Math.round(c.landsIn * 100) / 100,
    }));
  }

  viewPickups(): PickupEvent[] {
    return this.pickups.map(({ age: _age, ...p }) => p);
  }
}
