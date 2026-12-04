import type { MapId } from '@irondune/shared';
import { audio } from './engine';

/**
 * Background music, written live by a small sequencer: each battlefield has its own key, tempo,
 * instruments and drum groove, and the melody is made up fresh every few bars from that map's
 * scale, so it never loops the same way twice. The menu has its own marching theme.
 *
 * Every note is a couple of oscillators that stop by themselves; it costs very little.
 */

export type Track = 'menu' | MapId;

type Lead = 'pluck' | 'bell' | 'marimba' | 'square' | 'glass' | 'brass';

interface Style {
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

const STYLES: Record<Track, Style> = {
  menu: { bpm: 92, root: 50, scale: MINOR, chords: [0, 5, 3, 4], lead: 'brass', bass: 'walk', drums: 'k...s..hk.k.s.hh', busy: 0.45, pad: 1400, echo: 0.25 },
  desert: { bpm: 96, root: 50, scale: PHRYGIAN_DOM, chords: [0, 1, 0, 6], lead: 'pluck', bass: 'pulse', drums: 'k..hk.t.k..hs.t.', busy: 0.55, pad: 1200, echo: 0.3 },
  snowfield: { bpm: 74, root: 57, scale: DORIAN, chords: [0, 3, 5, 4], lead: 'bell', bass: 'drone', drums: 'k.......s.......', busy: 0.35, pad: 2400, echo: 0.45 },
  canyon: { bpm: 100, root: 52, scale: MINOR, chords: [0, 6, 5, 6], lead: 'pluck', bass: 'walk', drums: 'k..hs..hk.khs..h', busy: 0.5, pad: 1100, echo: 0.35 },
  islands: { bpm: 100, root: 53, scale: LYDIAN, chords: [0, 1, 5, 4], lead: 'marimba', bass: 'walk', drums: 'k.h.s.h.k.hks.h.', busy: 0.6, pad: 2600, echo: 0.3 },
  moon: { bpm: 62, root: 48, scale: [0, 2, 3, 7, 8], chords: [0, 3, 2, 1], lead: 'glass', bass: 'drone', drums: '', busy: 0.3, pad: 1800, echo: 0.6 },
  junkyard: { bpm: 112, root: 43, scale: MINOR, chords: [0, 0, 5, 6], lead: 'square', bass: 'pulse', drums: 'k.hsk.hsk.hsk.ts', busy: 0.5, pad: 900, echo: 0.2 },
  volcano: { bpm: 84, root: 49, scale: PHRYGIAN, chords: [0, 1, 0, 6], lead: 'brass', bass: 'pulse', drums: 'k..tk.s.kk.ts.tt', busy: 0.4, pad: 800, echo: 0.3 },
};

const midiHz = (m: number) => 440 * 2 ** ((m - 69) / 12);

class Music {
  private track: Track | null = null;
  private out: GainNode | null = null;
  private echoIn: GainNode | null = null;
  private timer = 0;
  private nextAt = 0;
  private step = 0;
  private bar = 0;
  private motif: (number | null)[] = [];
  /** 0..1: battle tension. Adds drive to the drums. */
  private heat = 0;
  private quiet = false;

  constructor() {
    audio.onReady(() => {
      if (this.track && !this.timer) this.begin();
    });
  }

  /** Change the tune. Same track = keep playing. null = fade out. */
  play(track: Track | null): void {
    if (track === this.track) return;
    this.track = track;
    this.stopVoices();
    if (track && audio.ready) this.begin();
  }

  /** Softer, thinner music for a while (results screen, waiting). */
  setQuiet(q: boolean): void {
    this.quiet = q;
    if (this.out && audio.ctx) this.out.gain.setTargetAtTime(q ? 0.45 : 1, audio.ctx.currentTime, 0.8);
  }

  setHeat(h: number): void {
    this.heat = Math.max(0, Math.min(1, h));
  }

  private begin(): void {
    const ctx = audio.ctx!;
    const st = STYLES[this.track!];
    this.out = ctx.createGain();
    this.out.gain.setValueAtTime(0.0001, ctx.currentTime);
    this.out.gain.exponentialRampToValueAtTime(this.quiet ? 0.45 : 1, ctx.currentTime + 2.5);
    this.out.connect(audio.music);
    // A tempo-synced echo gives the sparse tunes some space without a second reverb.
    const delay = ctx.createDelay(2);
    delay.delayTime.value = (60 / st.bpm) * 0.75;
    const fb = ctx.createGain();
    fb.gain.value = 0.32;
    const tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.value = 2400;
    this.echoIn = ctx.createGain();
    this.echoIn.gain.value = st.echo;
    this.echoIn.connect(delay).connect(tone).connect(fb).connect(delay);
    tone.connect(this.out);
    this.step = 0;
    this.bar = 0;
    this.motif = [];
    this.nextAt = ctx.currentTime + 0.15;
    this.timer = window.setInterval(() => this.schedule(), 90);
    this.schedule();
  }

  private stopVoices(): void {
    if (this.timer) window.clearInterval(this.timer);
    this.timer = 0;
    const o = this.out;
    if (o && audio.ctx) {
      const t = audio.ctx.currentTime;
      o.gain.cancelScheduledValues(t);
      o.gain.setValueAtTime(o.gain.value, t);
      o.gain.linearRampToValueAtTime(0, t + 1.2);
      window.setTimeout(() => o.disconnect(), 1500);
    }
    this.out = null;
    this.echoIn = null;
  }

  /** Book every note that falls in the next third of a second. */
  private schedule(): void {
    const ctx = audio.ctx;
    if (!ctx || !this.out || !this.track) return;
    if (ctx.state !== 'running') {
      this.nextAt = ctx.currentTime + 0.1;
      return;
    }
    if (this.nextAt < ctx.currentTime - 0.5) this.nextAt = ctx.currentTime + 0.05; // after a stall
    const st = STYLES[this.track];
    const stepLen = 60 / st.bpm / 4;
    while (this.nextAt < ctx.currentTime + 0.35) {
      this.playStep(st, this.step, this.nextAt, stepLen);
      this.nextAt += stepLen;
      this.step += 1;
      if (this.step === 16) {
        this.step = 0;
        this.bar += 1;
      }
    }
  }

  private note(st: Style, degree: number, octave = 0): number {
    const n = st.scale.length;
    const oct = Math.floor(degree / n) + octave;
    const d = ((degree % n) + n) % n;
    return midiHz(st.root + st.scale[d]! + 12 * oct);
  }

  /** A new 2-bar melody shaped like a phrase: mostly steps, an occasional leap, ends near home. */
  private newMotif(st: Style): void {
    const m: (number | null)[] = [];
    let d = 2 + Math.floor(Math.random() * 3);
    for (let i = 0; i < 32; i += 1) {
      const strong = i % 4 === 0;
      const play = Math.random() < (strong ? 0.5 + st.busy * 0.4 : st.busy * 0.45);
      if (!play) {
        m.push(null);
        continue;
      }
      const r = Math.random();
      d += r < 0.35 ? 1 : r < 0.7 ? -1 : r < 0.85 ? 2 : -2;
      d = Math.max(-1, Math.min(9, d));
      m.push(d);
    }
    m[28] = null;
    m[30] = 0;
    m[31] = null;
    this.motif = m;
  }

  private playStep(st: Style, step: number, t: number, len: number): void {
    const ctx = audio.ctx!;
    const chord = st.chords[this.bar % st.chords.length]!;
    // Every 8 bars: new melody. Some bars rest so it breathes.
    if (this.bar % 8 === 0 && step === 0) this.newMotif(st);
    const section = Math.floor(this.bar / 8) % 4;

    if (step === 0) this.pad(ctx, st, chord, t, len * 16);

    // Bass
    if (st.bass === 'drone') {
      if (step === 0) this.bassNote(ctx, this.note(st, chord, -2), t, len * 15, 0.22);
    } else if (st.bass === 'walk') {
      if (step % 4 === 0) {
        const walk = [0, 2, 4, 2][step / 4]!;
        this.bassNote(ctx, this.note(st, chord + (step === 0 ? 0 : walk), -2), t, len * 3.2, 0.24);
      }
    } else if (step % 2 === 0) {
      this.bassNote(ctx, this.note(st, chord, -2), t, len * 1.6, step % 8 === 0 ? 0.26 : 0.17);
    }

    // Drums (the first section of each 32 bars is calmer)
    if (st.drums) {
      const ch = st.drums[step]!;
      const full = section !== 0 || this.heat > 0.5;
      if (ch === 'k') this.kick(ctx, t);
      else if (ch === 's' && full) this.snare(ctx, t);
      else if (ch === 's') this.hat(ctx, t, 0.05);
      else if (ch === 't') this.tom(ctx, t, step);
      else if (ch === 'h') this.hat(ctx, t, 0.04);
      if (ch === '.' && full && step % 2 === 0 && this.heat > 0.3) this.hat(ctx, t, 0.02 + 0.02 * this.heat);
    }

    // Melody: plays in sections 1-3; section 0 is chords and groove only.
    if (section !== 0 && this.motif.length) {
      const idx = (this.bar % 2) * 16 + step;
      const d = this.motif[idx];
      if (d !== null && d !== undefined) {
        // Follow the chord, so the tune fits the harmony as it moves.
        const f = this.note(st, d + chord, 1);
        this.lead(ctx, st.lead, f, t, len * (Math.random() < 0.3 ? 3 : 1.6));
      }
    }
  }

  private voice(gain: number, t: number, attack: number, hold: number, release: number): GainNode {
    const ctx = audio.ctx!;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + attack);
    g.gain.setValueAtTime(gain, t + attack + hold);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + hold + release);
    g.connect(this.out!);
    if (this.echoIn) g.connect(this.echoIn);
    return g;
  }

  private osc(type: OscillatorType, f: number, t: number, end: number, dest: AudioNode, detune = 0): OscillatorNode {
    const o = audio.ctx!.createOscillator();
    o.type = type;
    o.frequency.value = f;
    o.detune.value = detune;
    o.connect(dest);
    o.start(t);
    o.stop(end + 0.05);
    return o;
  }

  private pad(ctx: AudioContext, st: Style, chord: number, t: number, dur: number): void {
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(st.pad * 0.6, t);
    lp.frequency.linearRampToValueAtTime(st.pad, t + dur * 0.5);
    lp.frequency.linearRampToValueAtTime(st.pad * 0.6, t + dur);
    const g = this.voice(0.045, t, dur * 0.3, dur * 0.4, dur * 0.4);
    lp.connect(g);
    for (const [deg, det] of [[0, -6], [2, 5], [4, -3]] as const) this.osc('sawtooth', this.note(st, chord + deg, -1), t, t + dur * 1.1, lp, det);
  }

  private bassNote(ctx: AudioContext, f: number, t: number, dur: number, gain: number): void {
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(600, t);
    lp.frequency.exponentialRampToValueAtTime(180, t + Math.min(dur, 0.4));
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    lp.connect(g).connect(this.out!);
    this.osc('triangle', f, t, t + dur, lp);
    this.osc('sawtooth', f, t, t + dur, lp, 4);
  }

  private lead(ctx: AudioContext, kind: Lead, f: number, t: number, dur: number): void {
    switch (kind) {
      case 'pluck': {
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(4000, t);
        lp.frequency.exponentialRampToValueAtTime(500, t + 0.3);
        lp.connect(this.voice(0.07, t, 0.003, 0, dur + 0.2));
        this.osc('sawtooth', f, t, t + dur + 0.25, lp);
        break;
      }
      case 'bell': {
        const g = this.voice(0.06, t, 0.004, 0, 1.6);
        this.osc('sine', f, t, t + 1.7, g);
        const g2 = this.voice(0.02, t, 0.002, 0, 0.5);
        this.osc('sine', f * 2.76, t, t + 0.6, g2);
        break;
      }
      case 'marimba': {
        const g = this.voice(0.09, t, 0.002, 0, 0.35);
        this.osc('sine', f, t, t + 0.4, g);
        const g2 = this.voice(0.03, t, 0.001, 0, 0.08);
        this.osc('sine', f * 4, t, t + 0.1, g2);
        break;
      }
      case 'square': {
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 1600;
        lp.connect(this.voice(0.035, t, 0.005, dur * 0.5, dur * 0.5));
        this.osc('square', f, t, t + dur + 0.05, lp);
        break;
      }
      case 'glass': {
        const g = this.voice(0.045, t, 0.05, dur, 1.4);
        this.osc('sine', f, t, t + dur + 1.5, g);
        this.osc('sine', f * 1.5, t, t + dur + 1.5, g, 7);
        break;
      }
      case 'brass': {
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(700, t);
        lp.frequency.linearRampToValueAtTime(2200, t + 0.08);
        lp.frequency.linearRampToValueAtTime(1300, t + dur);
        lp.connect(this.voice(0.05, t, 0.03, dur * 0.6, dur * 0.5));
        this.osc('sawtooth', f, t, t + dur * 1.2, lp);
        this.osc('sawtooth', f, t, t + dur * 1.2, lp, 9);
        break;
      }
    }
  }

  private kick(ctx: AudioContext, t: number): void {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.4, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
    g.connect(this.out!);
    const o = this.osc('sine', 120, t, t + 0.32, g);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
  }

  private noise(ctx: AudioContext, t: number, dur: number, type: BiquadFilterType, f: number, gain: number, echo = false): void {
    const s = ctx.createBufferSource();
    s.buffer = audio.noise();
    const fl = ctx.createBiquadFilter();
    fl.type = type;
    fl.frequency.value = f;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(fl).connect(g).connect(this.out!);
    if (echo && this.echoIn) g.connect(this.echoIn);
    s.start(t, Math.random() * 1.5);
    s.stop(t + dur + 0.02);
  }

  private snare(ctx: AudioContext, t: number): void {
    this.noise(ctx, t, 0.18, 'bandpass', 1800, 0.18, true);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.12, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
    g.connect(this.out!);
    this.osc('triangle', 190, t, t + 0.12, g);
  }

  private hat(ctx: AudioContext, t: number, gain: number): void {
    this.noise(ctx, t, 0.05, 'highpass', 7000, gain);
  }

  private tom(ctx: AudioContext, t: number, step: number): void {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.22, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
    g.connect(this.out!);
    const f = step > 10 ? 95 : 130;
    const o = this.osc('sine', f, t, t + 0.36, g);
    o.frequency.exponentialRampToValueAtTime(f * 0.6, t + 0.3);
  }
}

export const music = new Music();
