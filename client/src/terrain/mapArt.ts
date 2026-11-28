import type { MapId } from '@irondune/shared';

export interface RidgeLayer {
  color: string;
  /** Parallax: 0 = glued to the sky, 1 = moves with the battlefield. */
  factor: number;
  /** World y where the layer's silhouette base sits. */
  y: number;
  style: 'dune' | 'peak' | 'mesa';
  amp: number;
}

export interface MapArt {
  sky: [string, string, string, string];
  glow: string;
  top: { back: string; mid: string; front: string; rim: string; lip: string };
  strata: string[];
  deep: string;
  speck: [string, string];
  detail: 'ripple' | 'sparkle' | 'pebble';
  ridges: RidgeLayer[];
  fg: { kind: 'cactus' | 'pine' | 'spire'; color: string };
  dust: string;
}

export const MAP_ART: Record<MapId, MapArt> = {
  desert: {
    sky: ['#1d282c', '#4a5650', '#dd9150', '#f2b872'],
    glow: 'rgba(255,205,140,0.9)',
    top: { back: '#c9954f', mid: '#e0b068', front: '#efc886', rim: '#fbe3b0', lip: '#8a5530' },
    strata: ['#c0824a', '#af7442', '#9c6639', '#88582f', '#744a28'],
    deep: '#35201a',
    speck: ['#e6b27a', '#5a3820'],
    detail: 'ripple',
    ridges: [
      { color: '#c9946a', factor: 0.1, y: 290, style: 'dune', amp: 0.6 },
      { color: '#a96e47', factor: 0.24, y: 350, style: 'dune', amp: 0.6 },
      { color: '#80482e', factor: 0.42, y: 410, style: 'dune', amp: 0.55 },
    ],
    fg: { kind: 'cactus', color: '#150d09' },
    dust: '#f0c488',
  },
  snowfield: {
    sky: ['#212e38', '#52687a', '#a7bac8', '#dfe8ed'],
    glow: 'rgba(235,244,255,0.85)',
    top: { back: '#dbe6ec', mid: '#e8f0f4', front: '#f4f9fb', rim: '#ffffff', lip: '#a3b8c6' },
    strata: ['#b6c6d0', '#9cafbb', '#8294a0', '#697b87', '#556672'],
    deep: '#222e36',
    speck: ['#e6f0f5', '#4a5c68'],
    detail: 'sparkle',
    ridges: [
      { color: '#bccbd6', factor: 0.1, y: 200, style: 'peak', amp: 1.1 },
      { color: '#9aadbb', factor: 0.24, y: 290, style: 'peak', amp: 0.8 },
      { color: '#71879a', factor: 0.42, y: 370, style: 'peak', amp: 0.6 },
    ],
    fg: { kind: 'pine', color: '#0d171b' },
    dust: '#eef5fa',
  },
  canyon: {
    sky: ['#292623', '#5b4639', '#cd7a44', '#f0a966'],
    glow: 'rgba(255,190,130,0.85)',
    top: { back: '#bd6c40', mid: '#d4834f', front: '#e49c6a', rim: '#f6c299', lip: '#6e3322' },
    strata: ['#a9512f', '#933f27', '#7f3322', '#6c2a1d', '#5a2318'],
    deep: '#2a110b',
    speck: ['#dc8d60', '#4d1d12'],
    detail: 'pebble',
    ridges: [
      { color: '#bb7048', factor: 0.1, y: 250, style: 'mesa', amp: 0.9 },
      { color: '#954c30', factor: 0.24, y: 320, style: 'mesa', amp: 0.75 },
      { color: '#6f3623', factor: 0.42, y: 390, style: 'mesa', amp: 0.6 },
    ],
    fg: { kind: 'spire', color: '#160a06' },
    dust: '#e8a878',
  },
};
