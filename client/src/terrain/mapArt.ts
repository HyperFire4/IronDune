import type { MapId } from '@irondune/shared';

/** How the far scenery is shaped. */
export type BackdropStyle = 'dunes' | 'peaks' | 'mesas' | 'islands' | 'craters' | 'city' | 'volcanic' | 'coast' | 'jungle';
/** Which 3D props are scattered around. */
export type PropKind =
  | 'cactus' | 'shrub' | 'rock' | 'pine' | 'snowrock' | 'hoodoo' | 'boulder' | 'deadtree'
  | 'bush' | 'roundtree' | 'flowers' | 'moonrock' | 'dish' | 'tire' | 'barrel' | 'scrapcar' | 'basalt' | 'charred'
  | 'palm' | 'tombstone' | 'fern' | 'jungletree' | 'grass' | 'fence'
  | 'crate' | 'cross' | 'pumpkin' | 'bigleaf' | 'haybale';
/** Big set pieces far behind the battlefield that give each map its character (see scenery.ts). */
export type Landmark =
  | 'arch' | 'ruins' | 'farDunes' | 'observatory' | 'frozenFalls' | 'farPeaks' | 'spires' | 'river' | 'farMesas'
  | 'skyIslands' | 'cloudSea' | 'earth' | 'moonBase' | 'farCraters' | 'skyline' | 'crane' | 'smokestacks'
  | 'farVolcano' | 'ashPlume' | 'lavaGlow'
  // Phase 11
  | 'sea' | 'galleon' | 'lighthouse' | 'church' | 'bigMoon' | 'ziggurat' | 'canopy' | 'ravineWater' | 'stormClouds' | 'windmill' | 'barn'
  // Phase 11b: fuller backgrounds
  | 'seaStacks' | 'harbor' | 'gulls' | 'sailboats'
  | 'deadForest' | 'graveRows' | 'manor' | 'graveFog' | 'bats' | 'lanterns'
  | 'jungleWall' | 'karstMist' | 'waterfall' | 'jungleRuins' | 'parrots'
  | 'pylons' | 'tornado' | 'treeLine' | 'farmstead';

/**
 * The look of one map. Colours are sRGB hex. Everything here is presentation only:
 * change it freely, the game plays the same.
 */
export interface MapArt {
  sky: {
    /** Straight up, upper sky, at the horizon. */
    zenith: string;
    upper: string;
    horizon: string;
    /** Colour of the sun's glow in the sky, and where it sits (x: -1 left .. 1 right, y: height 0..1). */
    sunGlow: string;
    sunAt: { x: number; y: number };
    /** 0..1: stars in the upper sky (night and space maps). */
    stars?: number;
    /** 0..1: thin streaky clouds painted high in the sky. */
    cirrus?: number;
    /** Colour of the sky below the horizon (seen past the edge of floating islands). */
    below?: string;
  };
  /** Far scenery fades to this colour with distance. Should match the sky near the horizon. */
  haze: string;
  light: {
    /** Key light (casts the shadows). Direction points from the ground toward the light. */
    sun: string;
    sunIntensity: number;
    sunDir: [number, number, number];
    /** A softer light from behind the scene that rims tanks and hills. */
    rim: string;
    rimIntensity: number;
    /** Sky and ground bounce light. */
    skyFill: string;
    groundFill: string;
    fillIntensity: number;
    exposure: number;
  };
  ground: {
    /** Flat ground, ground on slopes, ground high up, and the far plain. */
    flat: string;
    slope: string;
    crest: string;
    far: string;
    /** Burnt ground in craters. */
    scorch: string;
    /** Little bits on the surface. */
    detail: 'ripple' | 'sparkle' | 'pebble';
    roughness: number;
  };
  /** Layers on the cut face, top to bottom, then the darkest rock at the bottom. */
  strata: string[];
  deep: string;
  backdrop: { style: BackdropStyle; near: string; far: string; cap?: string; height: number };
  props: { kind: PropKind; weight: number }[];
  weather: 'sand' | 'snow' | 'dust' | 'ash' | 'motes' | 'rain' | 'none';
  /** Set pieces in the distance. */
  landmarks: Landmark[];
  clouds: { color: string; opacity: number };
  /** Dust kicked up by tanks and debris. */
  dust: string;
  rock: string;
}

export const MAP_ART: Record<MapId, MapArt> = {
  desert: {
    sky: { zenith: '#1f3552', upper: '#5b7d9c', horizon: '#f1c58c', sunGlow: '#ffd9a0', sunAt: { x: 0.55, y: 0.22 }, cirrus: 0.5 },
    haze: '#e8bf8f',
    light: {
      sun: '#ffe2b8', sunIntensity: 3.1, sunDir: [-0.55, 0.62, 0.56],
      rim: '#ffb46a', rimIntensity: 1.4,
      skyFill: '#a9c4dc', groundFill: '#b07a45', fillIntensity: 1.0,
      exposure: 1.0,
    },
    ground: { flat: '#e6b673', slope: '#cf9356', crest: '#f3cf92', far: '#d9a66c', scorch: '#2b1c12', detail: 'ripple', roughness: 0.95 },
    strata: ['#dca066', '#b9743f', '#e3b27a', '#a2603a', '#c98b55', '#7d4529'],
    deep: '#3a2318',
    backdrop: { style: 'dunes', near: '#d39a62', far: '#c99a7c', height: 340 },
    props: [{ kind: 'cactus', weight: 2 }, { kind: 'shrub', weight: 5 }, { kind: 'rock', weight: 4 }],
    weather: 'sand',
    landmarks: ['farDunes', 'arch', 'ruins'],
    clouds: { color: '#fff1dc', opacity: 0.55 },
    dust: '#f0c488',
    rock: '#a8774e',
  },
  snowfield: {
    sky: { zenith: '#20344d', upper: '#5f84a6', horizon: '#dbe7ef', sunGlow: '#f4f8ff', sunAt: { x: -0.5, y: 0.3 }, cirrus: 0.35 },
    haze: '#cfdde8',
    light: {
      sun: '#fff6ea', sunIntensity: 2.6, sunDir: [-0.5, 0.72, 0.48],
      rim: '#bcd6ff', rimIntensity: 1.2,
      skyFill: '#b9d2ea', groundFill: '#8ea4b6', fillIntensity: 1.15,
      exposure: 0.92,
    },
    ground: { flat: '#f2f6f9', slope: '#c9d8e3', crest: '#ffffff', far: '#e4edf3', scorch: '#2d3034', detail: 'sparkle', roughness: 0.8 },
    strata: ['#b4c6d3', '#8497a8', '#a3b4c2', '#6b7d8d', '#8c9dab', '#4f6070'],
    deep: '#1f2a33',
    backdrop: { style: 'peaks', near: '#7f93a6', far: '#a8bccc', cap: '#f6fafc', height: 1150 },
    props: [{ kind: 'pine', weight: 6 }, { kind: 'snowrock', weight: 3 }],
    weather: 'snow',
    landmarks: ['farPeaks', 'frozenFalls', 'observatory'],
    clouds: { color: '#ffffff', opacity: 0.6 },
    dust: '#eef5fa',
    rock: '#7c8a96',
  },
  canyon: {
    sky: { zenith: '#2b2a3f', upper: '#7a5e66', horizon: '#f3a96a', sunGlow: '#ffc58a', sunAt: { x: 0.35, y: 0.12 }, cirrus: 0.6, stars: 0.15 },
    haze: '#e19a68',
    light: {
      sun: '#ffd0a0', sunIntensity: 3.0, sunDir: [-0.6, 0.55, 0.58],
      rim: '#ff8f5a', rimIntensity: 1.6,
      skyFill: '#b39aa8', groundFill: '#a14f2c', fillIntensity: 0.95,
      exposure: 1.0,
    },
    ground: { flat: '#d4875a', slope: '#b4613b', crest: '#e7a273', far: '#c9784c', scorch: '#2a130c', detail: 'pebble', roughness: 0.92 },
    strata: ['#c76b3e', '#9b4a2b', '#d78a5a', '#843a24', '#b45f38', '#622b1c'],
    deep: '#2a110b',
    backdrop: { style: 'mesas', near: '#b25e38', far: '#c98a6c', height: 560 },
    props: [{ kind: 'hoodoo', weight: 3 }, { kind: 'boulder', weight: 4 }, { kind: 'deadtree', weight: 2 }],
    weather: 'dust',
    landmarks: ['farMesas', 'spires', 'arch', 'river'],
    clouds: { color: '#ffe0c4', opacity: 0.45 },
    dust: '#e8a878',
    rock: '#9a5233',
  },
  islands: {
    sky: { zenith: '#1a56a0', upper: '#5a9fdc', horizon: '#b9dcf3', sunGlow: '#fff0c8', sunAt: { x: 0.5, y: 0.38 }, cirrus: 0.5, below: '#9cc3e2' },
    haze: '#a9cde9',
    light: {
      sun: '#fff3dc', sunIntensity: 3.0, sunDir: [-0.5, 0.7, 0.5],
      rim: '#d6ecff', rimIntensity: 1.3,
      skyFill: '#b6d8f2', groundFill: '#6f8f4e', fillIntensity: 1.1,
      exposure: 1.0,
    },
    ground: { flat: '#7cb24a', slope: '#5d8d39', crest: '#9cc95c', far: '#86b65a', scorch: '#2c2418', detail: 'pebble', roughness: 0.9 },
    strata: ['#8b6a4a', '#74583e', '#9c7a58', '#5f4a39', '#7d6a5a', '#4e4038'],
    deep: '#2e2824',
    backdrop: { style: 'islands', near: '#6d9a4a', far: '#a9c8d8', height: 0 },
    props: [{ kind: 'roundtree', weight: 3 }, { kind: 'bush', weight: 5 }, { kind: 'flowers', weight: 5 }, { kind: 'rock', weight: 2 }],
    weather: 'motes',
    landmarks: ['cloudSea', 'skyIslands'],
    clouds: { color: '#ffffff', opacity: 0.5 },
    dust: '#d9d2bf',
    rock: '#8a7766',
  },
  moon: {
    sky: { zenith: '#010208', upper: '#03060f', horizon: '#141a2a', sunGlow: '#dfe6ff', sunAt: { x: 0.62, y: 0.42 }, stars: 1 },
    haze: '#11151f',
    light: {
      sun: '#ffffff', sunIntensity: 3.4, sunDir: [-0.6, 0.6, 0.55],
      rim: '#7fa8ff', rimIntensity: 1.6,
      skyFill: '#3a4660', groundFill: '#4a4a4a', fillIntensity: 0.7,
      exposure: 1.05,
    },
    ground: { flat: '#a9a8a3', slope: '#85847f', crest: '#c6c5bf', far: '#8c8b86', scorch: '#262626', detail: 'pebble', roughness: 1 },
    strata: ['#8e8d88', '#6f6e6a', '#9b9a95', '#5b5a57', '#7a7975', '#454543'],
    deep: '#1c1c1c',
    backdrop: { style: 'craters', near: '#8a8984', far: '#5a5c66', cap: '#b9b8b2', height: 620 },
    props: [{ kind: 'moonrock', weight: 6 }, { kind: 'dish', weight: 1 }],
    weather: 'none',
    landmarks: ['earth', 'farCraters', 'moonBase'],
    clouds: { color: '#ffffff', opacity: 0 },
    dust: '#bdbcb6',
    rock: '#7c7b77',
  },
  junkyard: {
    sky: { zenith: '#2b2645', upper: '#76587a', horizon: '#f2a86a', sunGlow: '#ffb070', sunAt: { x: 0.3, y: 0.1 }, cirrus: 0.7, stars: 0.2 },
    haze: '#c08f74',
    light: {
      sun: '#ffc796', sunIntensity: 2.8, sunDir: [-0.55, 0.55, 0.6],
      rim: '#ff9e6a', rimIntensity: 1.6,
      skyFill: '#9d8aa8', groundFill: '#6e5a4a', fillIntensity: 0.95,
      exposure: 1.0,
    },
    ground: { flat: '#8d7d69', slope: '#6d6053', crest: '#a39079', far: '#80705f', scorch: '#1f1a16', detail: 'pebble', roughness: 0.95 },
    strata: ['#7a6a5a', '#5e5249', '#8a7a68', '#4d443d', '#6b5d50', '#3a332e'],
    deep: '#1e1a17',
    backdrop: { style: 'city', near: '#6e5e55', far: '#9c7f78', height: 160 },
    props: [{ kind: 'tire', weight: 4 }, { kind: 'barrel', weight: 4 }, { kind: 'scrapcar', weight: 2 }, { kind: 'rock', weight: 2 }],
    weather: 'dust',
    landmarks: ['skyline', 'crane', 'smokestacks', 'river'],
    clouds: { color: '#ffd2b0', opacity: 0.5 },
    dust: '#c9ad8e',
    rock: '#6f6258',
  },
  volcano: {
    sky: { zenith: '#120a10', upper: '#3a1a1c', horizon: '#c4532b', sunGlow: '#ff7a3a', sunAt: { x: -0.4, y: 0.06 }, cirrus: 0.4, stars: 0.35 },
    haze: '#5c2a22',
    light: {
      sun: '#ffc9a8', sunIntensity: 2.3, sunDir: [-0.55, 0.6, 0.55],
      rim: '#ff6a2a', rimIntensity: 1.8,
      skyFill: '#6a4a4a', groundFill: '#4a2416', fillIntensity: 0.85,
      exposure: 1.0,
    },
    ground: { flat: '#4d4340', slope: '#38302e', crest: '#62564f', far: '#3f3634', scorch: '#120c0a', detail: 'pebble', roughness: 0.95 },
    strata: ['#45393a', '#2f2627', '#54443f', '#2a2020', '#4a3631', '#1c1515'],
    deep: '#120c0c',
    backdrop: { style: 'volcanic', near: '#3a302e', far: '#5a3a36', cap: '#6a4a40', height: 900 },
    props: [{ kind: 'basalt', weight: 4 }, { kind: 'charred', weight: 3 }, { kind: 'boulder', weight: 3 }],
    weather: 'ash',
    landmarks: ['farVolcano', 'ashPlume', 'lavaGlow'],
    clouds: { color: '#6a4a48', opacity: 0.55 },
    dust: '#6b5a54',
    rock: '#4a3e3a',
  },
  // ---------------------------------------------------------------- Phase 11
  cove: {
    sky: { zenith: '#1f6fb0', upper: '#5fb0e0', horizon: '#dff1f2', sunGlow: '#fff0c4', sunAt: { x: 0.5, y: 0.35 }, cirrus: 0.45 },
    haze: '#cfe8ee',
    light: {
      sun: '#fff1d6', sunIntensity: 3.0, sunDir: [-0.5, 0.7, 0.55],
      rim: '#ffd9a0', rimIntensity: 1.2,
      skyFill: '#a7d4ec', groundFill: '#c9ad7a', fillIntensity: 1.05,
      exposure: 1.02,
    },
    ground: { flat: '#e0c48a', slope: '#c9a86e', crest: '#efd9a4', far: '#d3b981', scorch: '#3a2c1c', detail: 'ripple', roughness: 0.95 },
    strata: ['#cfae72', '#b8955c', '#a07f4e', '#8a6c44', '#755a3a', '#5e4830'],
    deep: '#3a2c1e',
    backdrop: { style: 'coast', near: '#cdb07a', far: '#7c9a72', cap: '#5f8f4a', height: 420 },
    props: [{ kind: 'palm', weight: 5 }, { kind: 'rock', weight: 2 }, { kind: 'barrel', weight: 2 }, { kind: 'shrub', weight: 2 }, { kind: 'crate', weight: 2 }, { kind: 'grass', weight: 3 }],
    weather: 'none',
    landmarks: ['sea', 'galleon', 'lighthouse', 'seaStacks', 'harbor', 'sailboats', 'gulls'],
    clouds: { color: '#ffffff', opacity: 0.75 },
    dust: '#e5cfa0',
    rock: '#8a7a64',
  },
  graveyard: {
    sky: { zenith: '#070a16', upper: '#1a2140', horizon: '#4a5578', sunGlow: '#c8d8ff', sunAt: { x: -0.35, y: 0.3 }, stars: 0.9, cirrus: 0.3 },
    haze: '#2a3150',
    light: {
      sun: '#b9c8ff', sunIntensity: 1.6, sunDir: [0.45, 0.6, 0.6],
      rim: '#7dffa0', rimIntensity: 1.3,
      skyFill: '#3a4470', groundFill: '#1e2a22', fillIntensity: 0.85,
      exposure: 1.05,
    },
    ground: { flat: '#3f5038', slope: '#33402f', crest: '#4d6044', far: '#2f3b2c', scorch: '#0c0d0a', detail: 'pebble', roughness: 0.95 },
    strata: ['#4a4038', '#3a322c', '#544a40', '#2e2824', '#463c34', '#221e1a'],
    deep: '#141210',
    backdrop: { style: 'dunes', near: '#20263a', far: '#323a58', height: 700 },
    props: [{ kind: 'tombstone', weight: 6 }, { kind: 'cross', weight: 4 }, { kind: 'deadtree', weight: 3 }, { kind: 'fence', weight: 2 }, { kind: 'pumpkin', weight: 2 }, { kind: 'rock', weight: 1 }],
    weather: 'motes',
    landmarks: ['bigMoon', 'church', 'manor', 'deadForest', 'graveRows', 'lanterns', 'graveFog', 'bats'],
    clouds: { color: '#3a4060', opacity: 0.55 },
    dust: '#6a6a60',
    rock: '#55525a',
  },
  temple: {
    sky: { zenith: '#2a6f8f', upper: '#7cb9c8', horizon: '#e4efd2', sunGlow: '#fff2c0', sunAt: { x: 0.25, y: 0.4 }, cirrus: 0.3 },
    haze: '#b8d4b0',
    light: {
      sun: '#ffefc8', sunIntensity: 2.7, sunDir: [-0.45, 0.7, 0.55],
      rim: '#d8ffb0', rimIntensity: 1.1,
      skyFill: '#9cc7a8', groundFill: '#4a5a2a', fillIntensity: 1.0,
      exposure: 1.0,
    },
    ground: { flat: '#3f6328', slope: '#4f4a2e', crest: '#4d7530', far: '#2f5226', scorch: '#1d1a12', detail: 'pebble', roughness: 0.95 },
    strata: ['#5a4a32', '#6a6448', '#4a3e2a', '#6f6a4a', '#3e3424', '#2e2618'],
    deep: '#1a160e',
    backdrop: { style: 'jungle', near: '#24502a', far: '#3f6e52', cap: '#3a7a3c', height: 700 },
    props: [{ kind: 'bigleaf', weight: 6 }, { kind: 'fern', weight: 6 }, { kind: 'jungletree', weight: 5 }, { kind: 'palm', weight: 2 }, { kind: 'bush', weight: 3 }, { kind: 'boulder', weight: 1 }],
    weather: 'motes',
    landmarks: ['karstMist', 'ziggurat', 'jungleWall', 'waterfall', 'jungleRuins', 'parrots'],
    clouds: { color: '#f4f8f0', opacity: 0.6 },
    dust: '#a0946c',
    rock: '#7a7458',
  },
  storm: {
    sky: { zenith: '#1a1f2a', upper: '#3a4352', horizon: '#7d8896', sunGlow: '#c8d6e8', sunAt: { x: 0.3, y: 0.25 }, cirrus: 0.1 },
    haze: '#6a7584',
    light: {
      sun: '#d8e2f0', sunIntensity: 1.8, sunDir: [-0.4, 0.75, 0.5],
      rim: '#9fc4ff', rimIntensity: 1.4,
      skyFill: '#6a7890', groundFill: '#3a4a2a', fillIntensity: 1.05,
      exposure: 1.08,
    },
    ground: { flat: '#5f7a43', slope: '#4d6338', crest: '#6d8a4c', far: '#566e3e', scorch: '#16140f', detail: 'pebble', roughness: 0.95 },
    strata: ['#5a4a38', '#4a3c2e', '#64523e', '#3c3026', '#544436', '#2a221c'],
    deep: '#18140f',
    backdrop: { style: 'dunes', near: '#46583a', far: '#5a6676', height: 520 },
    props: [{ kind: 'grass', weight: 6 }, { kind: 'fence', weight: 3 }, { kind: 'roundtree', weight: 2 }, { kind: 'haybale', weight: 2 }, { kind: 'rock', weight: 1 }],
    weather: 'rain',
    landmarks: ['stormClouds', 'tornado', 'windmill', 'barn', 'farmstead', 'treeLine', 'pylons'],
    clouds: { color: '#5a6272', opacity: 0.85 },
    dust: '#7a7a6a',
    rock: '#5d5a52',
  },
};
