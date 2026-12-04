import type { MapId } from '@irondune/shared';

/** How the far scenery is shaped. */
export type BackdropStyle = 'dunes' | 'peaks' | 'mesas';
/** Which 3D props are scattered around. */
export type PropKind = 'cactus' | 'shrub' | 'rock' | 'pine' | 'snowrock' | 'hoodoo' | 'boulder' | 'deadtree';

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
  weather: 'sand' | 'snow' | 'dust';
  clouds: { color: string; opacity: number };
  /** Dust kicked up by tanks and debris. */
  dust: string;
  rock: string;
}

export const MAP_ART: Record<MapId, MapArt> = {
  desert: {
    sky: { zenith: '#1f3552', upper: '#5b7d9c', horizon: '#f1c58c', sunGlow: '#ffd9a0', sunAt: { x: 0.55, y: 0.22 } },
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
    clouds: { color: '#fff1dc', opacity: 0.55 },
    dust: '#f0c488',
    rock: '#a8774e',
  },
  snowfield: {
    sky: { zenith: '#20344d', upper: '#5f84a6', horizon: '#dbe7ef', sunGlow: '#f4f8ff', sunAt: { x: -0.5, y: 0.3 } },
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
    clouds: { color: '#ffffff', opacity: 0.6 },
    dust: '#eef5fa',
    rock: '#7c8a96',
  },
  canyon: {
    sky: { zenith: '#2b2a3f', upper: '#7a5e66', horizon: '#f3a96a', sunGlow: '#ffc58a', sunAt: { x: 0.35, y: 0.12 } },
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
    clouds: { color: '#ffe0c4', opacity: 0.45 },
    dust: '#e8a878',
    rock: '#9a5233',
  },
};
