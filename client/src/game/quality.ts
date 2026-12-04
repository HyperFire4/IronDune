import type { GraphicsQuality } from '../state/settings';

/** Everything that changes between the Low and High graphics settings. */
export interface Quality {
  level: 'high' | 'low';
  /** Cap on the screen's pixel ratio. Phones have 3x screens; drawing every pixel costs a lot. */
  pixelRatio: number;
  antialias: boolean;
  /** Real shadow maps (tanks, props and shells cast shadows). Low uses soft blob shadows only. */
  shadows: boolean;
  shadowMapSize: number;
  /** Glow around explosions, muzzle flashes and shells. */
  bloom: boolean;
  /** Ground mesh column width in world units. Smaller is smoother craters and more triangles. */
  groundStep: number;
  /** 0..1, how many rocks, trees and cacti are scattered around. */
  propDensity: number;
  clouds: number;
  weather: number;
  maxParticles: number;
  /** Flashing point lights for explosions. */
  blastLights: number;
  /** Chosen by Auto: may drop to Low by itself if the game runs slowly. */
  auto?: boolean;
}

export const QUALITY: Record<'high' | 'low', Quality> = {
  high: {
    level: 'high',
    pixelRatio: 2,
    antialias: true,
    shadows: true,
    shadowMapSize: 2048,
    bloom: true,
    groundStep: 4,
    propDensity: 1,
    clouds: 12,
    weather: 900,
    maxParticles: 4000,
    blastLights: 2,
  },
  low: {
    level: 'low',
    pixelRatio: 1.25,
    antialias: true,
    shadows: false,
    shadowMapSize: 1024,
    bloom: false,
    groundStep: 8,
    propDensity: 0.4,
    clouds: 5,
    weather: 260,
    maxParticles: 1500,
    blastLights: 1,
  },
};

const SLOW_KEY = 'irondune.autoLow';

/** Auto found this device too slow for High: use Low for the rest of this visit. */
export function markSlowDevice(): void {
  try {
    sessionStorage.setItem(SLOW_KEY, '1');
  } catch {
    /* private mode */
  }
}

const slowDevice = (): boolean => {
  try {
    return sessionStorage.getItem(SLOW_KEY) === '1';
  } catch {
    return false;
  }
};

/**
 * Auto: Low on phones and tablets (touch screens), and on any device that already struggled on High
 * this visit; High on computers. Phones can still choose High in Settings, where they draw at most
 * 1.5 pixels per screen pixel. (Phase 8.1: phones used to start on High and drop to Low after a few
 * slow seconds, which looked like a laggy start and a sudden "refresh".)
 */
export function resolveQuality(setting: GraphicsQuality): Quality {
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  let level: 'high' | 'low';
  if (setting === 'high' || setting === 'low') level = setting;
  else {
    level = slowDevice() || coarse ? 'low' : 'high';
  }
  const q = QUALITY[level];
  return { ...q, auto: setting === 'auto', pixelRatio: coarse && level === 'high' ? 1.5 : q.pixelRatio };
}
