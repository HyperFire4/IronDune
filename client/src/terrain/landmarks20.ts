import type { SceneryApi } from './landmarks11';
import type { Landmark, MapArt } from './mapArt';
import { buildArena } from './landmarks20arena';
import { buildCandy } from './landmarks20candy';
import { buildLava } from './landmarks20lava';

/** v2.0 background set pieces: Candy Land, Ancient Colosseum and Lava Lake. */
const CANDY = new Set<Landmark>(['rainbow', 'candyCastle', 'iceCreamPeaks', 'chocolateFalls', 'lollipopForest', 'cottonClouds', 'gingerVillage', 'candyBalloons', 'giantCanes']);
const ARENA = new Set<Landmark>(['arenaStands', 'velarium', 'emperorBox', 'arenaBanners', 'braziers', 'arenaStatues', 'romanCity', 'aqueduct', 'eagles']);
const LAVA = new Set<Landmark>(['lavaFalls', 'obsidianSpires', 'forgeFortress', 'dragonBones', 'lavaGeysers', 'brokenBridge', 'emberSky']);

export const isLandmark20 = (k: Landmark): boolean => CANDY.has(k) || ARENA.has(k) || LAVA.has(k);

export function buildLandmark20(kind: Landmark, s: SceneryApi, art: MapArt, hi: boolean): void {
  if (CANDY.has(kind)) buildCandy(kind, s, hi, art.haze);
  else if (ARENA.has(kind)) buildArena(kind, s, hi);
  else buildLava(kind, s, hi);
}
