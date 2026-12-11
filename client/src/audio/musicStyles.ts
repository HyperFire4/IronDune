import type { MapId } from '@irondune/shared';

/** The musical character of the menu and each battlefield: key, tempo, instruments, groove. */

export type Track = 'menu' | MapId;

export type Lead = 'pluck' | 'bell' | 'marimba' | 'square' | 'glass' | 'brass';

export interface Style {
  bpm: number;
  /** Root note as a MIDI number. */
  root: number;
  /** Scale steps in semitones from the root. */
  scale: number[];
  /** Chord roots for a four-bar loop, as scale degrees. */
  chords: number[];
  lead: Lead;
  /** Bass: 'pulse' plays eighths, 'walk' plays on the beat, 'drone' holds. */
  bass: 'pulse' | 'walk' | 'drone';
  /** 16 steps: k kick, s snare, h hat, t tom, . rest. Empty = no drums. */
  drums: string;
  /** How busy the melody is, 0..1. */
  busy: number;
  /** Pad brightness (lowpass cutoff). */
  pad: number;
  /** Echo amount. */
  echo: number;
}

const MINOR = [0, 2, 3, 5, 7, 8, 10];
const DORIAN = [0, 2, 3, 5, 7, 9, 10];
const PHRYGIAN_DOM = [0, 1, 4, 5, 7, 8, 10];
const LYDIAN = [0, 2, 4, 6, 7, 9, 11];
const PHRYGIAN = [0, 1, 3, 5, 7, 8, 10];

export const STYLES: Record<Track, Style> = {
  menu: { bpm: 92, root: 50, scale: MINOR, chords: [0, 5, 3, 4], lead: 'brass', bass: 'walk', drums: 'k...s..hk.k.s.hh', busy: 0.45, pad: 1400, echo: 0.25 },
  desert: { bpm: 96, root: 50, scale: PHRYGIAN_DOM, chords: [0, 1, 0, 6], lead: 'pluck', bass: 'pulse', drums: 'k..hk.t.k..hs.t.', busy: 0.55, pad: 1200, echo: 0.3 },
  snowfield: { bpm: 74, root: 57, scale: DORIAN, chords: [0, 3, 5, 4], lead: 'bell', bass: 'drone', drums: 'k.......s.......', busy: 0.35, pad: 2400, echo: 0.45 },
  canyon: { bpm: 100, root: 52, scale: MINOR, chords: [0, 6, 5, 6], lead: 'pluck', bass: 'walk', drums: 'k..hs..hk.khs..h', busy: 0.5, pad: 1100, echo: 0.35 },
  islands: { bpm: 100, root: 53, scale: LYDIAN, chords: [0, 1, 5, 4], lead: 'marimba', bass: 'walk', drums: 'k.h.s.h.k.hks.h.', busy: 0.6, pad: 2600, echo: 0.3 },
  moon: { bpm: 62, root: 48, scale: [0, 2, 3, 7, 8], chords: [0, 3, 2, 1], lead: 'glass', bass: 'drone', drums: '', busy: 0.3, pad: 1800, echo: 0.6 },
  junkyard: { bpm: 112, root: 43, scale: MINOR, chords: [0, 0, 5, 6], lead: 'square', bass: 'pulse', drums: 'k.hsk.hsk.hsk.ts', busy: 0.5, pad: 900, echo: 0.2 },
  volcano: { bpm: 84, root: 49, scale: PHRYGIAN, chords: [0, 1, 0, 6], lead: 'brass', bass: 'pulse', drums: 'k..tk.s.kk.ts.tt', busy: 0.4, pad: 800, echo: 0.3 },
  // Phase 11: a pirate jig, a spooky waltz-ish crawl, jungle drums and a driving storm.
  cove: { bpm: 118, root: 50, scale: DORIAN, chords: [0, 6, 5, 4], lead: 'pluck', bass: 'walk', drums: 'k.hhs.hhk.hhs.hk', busy: 0.65, pad: 1800, echo: 0.25 },
  graveyard: { bpm: 68, root: 45, scale: [0, 1, 3, 6, 7, 8, 11], chords: [0, 1, 5, 4], lead: 'glass', bass: 'drone', drums: 'k.......t...s...', busy: 0.3, pad: 900, echo: 0.6 },
  temple: { bpm: 104, root: 48, scale: [0, 3, 5, 7, 10], chords: [0, 3, 4, 3], lead: 'marimba', bass: 'pulse', drums: 'k.tt.kt.k.tts.tt', busy: 0.55, pad: 1500, echo: 0.3 },
  storm: { bpm: 128, root: 45, scale: MINOR, chords: [0, 5, 6, 4], lead: 'square', bass: 'pulse', drums: 'k.hsk.hsk.hsk.hs', busy: 0.5, pad: 1000, echo: 0.3 },
  // v1.5: icy bells over a slow pulse, and a late-night city groove.
  arctic: { bpm: 84, root: 54, scale: LYDIAN, chords: [0, 4, 5, 3], lead: 'bell', bass: 'drone', drums: 'k...t...k.s.t...', busy: 0.4, pad: 2800, echo: 0.55 },
  // v2.0: a bouncy candy-shop tune, a brassy march for the games, a heavy doom crawl by the lava.
  candy: { bpm: 122, root: 60, scale: [0, 2, 4, 5, 7, 9, 11], chords: [0, 5, 3, 4], lead: 'marimba', bass: 'walk', drums: 'k.h.s.hhk.h.s.h.', busy: 0.7, pad: 2800, echo: 0.25 },
  colosseum: { bpm: 100, root: 50, scale: MINOR, chords: [0, 5, 6, 4], lead: 'brass', bass: 'pulse', drums: 'k..tk.t.k..ts.tt', busy: 0.5, pad: 1500, echo: 0.3 },
  lavalake: { bpm: 76, root: 40, scale: PHRYGIAN, chords: [0, 1, 6, 0], lead: 'square', bass: 'drone', drums: 'k...t..kk...s.t.', busy: 0.35, pad: 700, echo: 0.4 },
  rooftops: { bpm: 108, root: 46, scale: DORIAN, chords: [0, 3, 6, 4], lead: 'glass', bass: 'walk', drums: 'k.hsk.hsk.h.s.hk', busy: 0.5, pad: 1300, echo: 0.35 },
};

