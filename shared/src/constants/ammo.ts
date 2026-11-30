export type AmmoId = 'standard' | 'nuke';

export interface AmmoSpec {
  id: AmmoId;
  name: string;
  /** Damage at the centre of a tank. Full damage inside coreRadius, fading to zero at blastRadius. */
  damage: number;
  coreRadius: number;
  blastRadius: number;
  /**
   * The hole a ground hit leaves, in world units: how wide it is (radius) and how deep at the centre (depth).
   * Keep depth about half the radius or less so tanks can still climb out (see MATCH.maxClimb).
   */
  crater: { radius: number; depth: number };
}

/**
 * Everything that makes one kind of shell different from another. Damage and crater size both
 * come from here, so adding ammo means adding a row. Players can only fire 'standard' until the
 * ammo picker arrives; 'nuke' is here so the engine, and the tests, cover a very different crater.
 */
export const AMMO: Record<AmmoId, AmmoSpec> = {
  standard: {
    id: 'standard',
    name: 'Standard shell',
    damage: 35,
    coreRadius: 28,
    blastRadius: 76,
    crater: { radius: 64, depth: 32 },
  },
  nuke: {
    id: 'nuke',
    name: 'Nuke',
    damage: 100,
    coreRadius: 90,
    blastRadius: 230,
    crater: { radius: 210, depth: 105 },
  },
};

export const AMMO_IDS = Object.keys(AMMO) as AmmoId[];

/** An air burst smaller than this fraction of a full ground hit leaves no crater. */
export const CRATER_MIN_SCALE = 0.35;
/** The ground never digs deeper than this many units above the bottom of the world. */
export const BEDROCK = 60;
