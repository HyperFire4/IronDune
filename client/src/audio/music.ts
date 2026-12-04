import { audio } from './engine';
import { renderHeatLayer, renderLoop } from './musicSynth';
import { STYLES, type Track } from './musicStyles';

export type { Track } from './musicStyles';

/**
 * Background music. Each battlefield and the menu has its own tune (see musicStyles.ts). A tune is
 * rendered ahead of time into a loop (musicSynth.ts) and then played as one looping buffer, so the
 * music costs almost nothing while you play and cannot stutter when the phone is busy drawing.
 *
 * Every time a tune is rendered it gets fresh melodies, so it still changes from match to match.
 * Phones (and Low graphics) get a shorter, lighter loop at a lower sample rate.
 */

interface Rendered {
  loop: AudioBuffer;
  heat: AudioBuffer | null;
}

const KEEP = 3;

class Music {
  private track: Track | null = null;
  private out: GainNode | null = null;
  private heatGain: GainNode | null = null;
  private sources: AudioBufferSourceNode[] = [];
  private heat = 0;
  private quiet = false;
  /** Bumps on every change, so a slow render for an old track never starts playing. */
  private token = 0;
  private readonly cache = new Map<Track, Promise<Rendered>>();

  constructor() {
    audio.onReady(() => {
      if (this.track && !this.out) void this.begin();
    });
  }

  /** Change the tune. Same track = keep playing. null = fade out. */
  play(track: Track | null): void {
    if (track === this.track) return;
    this.track = track;
    this.token += 1;
    this.stopVoices();
    if (track && audio.ready) void this.begin();
  }

  /** Start rendering a tune before it is needed (the lobby does this for the chosen map). */
  prepare(track: Track): void {
    if (audio.ready) void this.get(track).catch(() => undefined);
  }

  /** Softer music for a while (results screen, waiting). */
  setQuiet(q: boolean): void {
    this.quiet = q;
    if (this.out && audio.ctx) this.out.gain.setTargetAtTime(q ? 0.45 : 1, audio.ctx.currentTime, 0.8);
  }

  /** 0..1: battle tension. Brings in extra percussion. */
  setHeat(h: number): void {
    this.heat = Math.max(0, Math.min(1, h));
    if (this.heatGain && audio.ctx) this.heatGain.gain.setTargetAtTime(this.heatLevel(), audio.ctx.currentTime, 1.5);
  }

  private heatLevel(): number {
    return Math.max(0, (this.heat - 0.3) / 0.7);
  }

  private get(track: Track): Promise<Rendered> {
    let p = this.cache.get(track);
    if (!p) {
      const style = STYLES[track];
      const lite = audio.lite;
      const sampleRate = lite ? 24000 : 32000; // plenty for this music, and quicker to render
      p = (async () => ({
        loop: await renderLoop(style, { bars: lite ? 8 : 16, sampleRate }),
        heat: await renderHeatLayer(style, sampleRate),
      }))();
      this.cache.set(track, p);
      p.catch(() => this.cache.delete(track));
      // Keep memory in check: drop the oldest tunes (Map keeps insertion order).
      while (this.cache.size > KEEP) {
        const oldest = [...this.cache.keys()].find((k) => k !== track && k !== this.track);
        if (!oldest) break;
        this.cache.delete(oldest);
      }
    }
    return p;
  }

  private async begin(): Promise<void> {
    const token = this.token;
    const track = this.track!;
    let r: Rendered;
    try {
      r = await this.get(track);
    } catch {
      return; // very old browser without offline audio: no music, effects still work
    }
    const ctx = audio.ctx;
    if (!ctx || token !== this.token || this.out) return;
    const t = ctx.currentTime + 0.05;
    this.out = ctx.createGain();
    this.out.gain.setValueAtTime(0.0001, t);
    this.out.gain.exponentialRampToValueAtTime(this.quiet ? 0.45 : 1, t + 2.5);
    this.out.connect(audio.music);
    const loop = ctx.createBufferSource();
    loop.buffer = r.loop;
    loop.loop = true;
    loop.connect(this.out);
    loop.start(t);
    this.sources = [loop];
    if (r.heat) {
      this.heatGain = ctx.createGain();
      this.heatGain.gain.value = this.heatLevel();
      this.heatGain.connect(this.out);
      const hl = ctx.createBufferSource();
      hl.buffer = r.heat;
      hl.loop = true;
      hl.connect(this.heatGain);
      hl.start(t);
      this.sources.push(hl);
    }
  }

  private stopVoices(): void {
    const o = this.out;
    const srcs = this.sources;
    if (o && audio.ctx) {
      const t = audio.ctx.currentTime;
      o.gain.cancelScheduledValues(t);
      o.gain.setValueAtTime(Math.max(0.0001, o.gain.value), t);
      o.gain.linearRampToValueAtTime(0, t + 1.2);
      for (const s of srcs) {
        try {
          s.stop(t + 1.3);
        } catch {
          /* already stopped */
        }
      }
      window.setTimeout(() => o.disconnect(), 1500);
    }
    this.out = null;
    this.heatGain = null;
    this.sources = [];
  }
}

export const music = new Music();
