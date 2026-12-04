import { getSettings, subscribeSettings } from '../state/settings';

/**
 * The sound system's plumbing: one AudioContext, a music bus and an effects bus, a gentle
 * limiter on the master so big explosions never clip, and a shared reverb for space.
 * Every sound in the game is made here from oscillators and noise; there are no audio files.
 *
 * Browsers only allow sound after the player has touched or clicked the page, so the context is
 * created on the first gesture (see unlock()).
 */
export class AudioEngine {
  ctx: AudioContext | null = null;
  master!: GainNode;
  music!: GainNode;
  sfx!: GainNode;
  /** Music is ducked under big explosions through this. */
  duck!: GainNode;
  reverb!: ConvolverNode;
  private reverbIn!: GainNode;
  private noiseBuf: AudioBuffer | null = null;
  private brownBuf: AudioBuffer | null = null;
  private readonly readyListeners = new Set<() => void>();

  constructor() {
    subscribeSettings(() => this.apply());
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (!this.ctx) return;
        if (document.hidden) void this.ctx.suspend();
        else void this.ctx.resume();
      });
    }
  }

  get ready(): boolean {
    return this.ctx !== null && this.ctx.state === 'running';
  }

  /** Call from a user gesture. Safe to call often. */
  unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      try {
        this.ctx = new Ctor({ latencyHint: 'interactive' });
      } catch {
        return;
      }
      this.build();
    }
    if (this.ctx.state === 'suspended' && !document.hidden) {
      void this.ctx.resume().then(() => this.readyListeners.forEach((l) => l()));
    } else {
      this.readyListeners.forEach((l) => l());
    }
  }

  onReady(l: () => void): () => void {
    this.readyListeners.add(l);
    return () => this.readyListeners.delete(l);
  }

  private build(): void {
    const ctx = this.ctx!;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -10;
    limiter.knee.value = 8;
    limiter.ratio.value = 6;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.25;
    this.master = ctx.createGain();
    this.master.connect(limiter).connect(ctx.destination);
    this.duck = ctx.createGain();
    this.music = ctx.createGain();
    this.music.connect(this.duck).connect(this.master);
    this.sfx = ctx.createGain();
    this.sfx.connect(this.master);
    this.reverb = ctx.createConvolver();
    this.reverb.buffer = this.impulse(2.4, 2.6);
    this.reverbIn = ctx.createGain();
    this.reverbIn.gain.value = 0.35;
    this.reverbIn.connect(this.reverb).connect(this.sfx);
    this.apply();
  }

  /** Sends to the shared reverb (effects bus). */
  get reverbSend(): AudioNode {
    return this.reverbIn;
  }

  apply(): void {
    if (!this.ctx) return;
    const s = getSettings();
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(s.muted ? 0 : s.volume, t, 0.05);
    this.music.gain.setTargetAtTime(s.musicVolume * 1.0, t, 0.1);
    this.sfx.gain.setTargetAtTime(s.sfxVolume, t, 0.05);
  }

  /** Lowers the music for a moment (under an explosion), then lets it back up. */
  duckMusic(amount: number, seconds: number): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const g = this.duck.gain;
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(1 - amount, t + 0.03);
    g.setTargetAtTime(1, t + 0.1, seconds / 3);
  }

  /** Two seconds of white noise, made once and shared. */
  noise(): AudioBuffer {
    if (this.noiseBuf) return this.noiseBuf;
    const ctx = this.ctx!;
    const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i += 1) d[i] = Math.random() * 2 - 1;
    return (this.noiseBuf = buf);
  }

  /** Deep, rumbly noise for explosions and earthquakes. */
  brown(): AudioBuffer {
    if (this.brownBuf) return this.brownBuf;
    const ctx = this.ctx!;
    const buf = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < d.length; i += 1) {
      last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
      d[i] = last * 3.5;
    }
    return (this.brownBuf = buf);
  }

  /** A synthetic room: decaying stereo noise. */
  private impulse(seconds: number, decay: number): AudioBuffer {
    const ctx = this.ctx!;
    const len = Math.round(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch += 1) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i += 1) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** decay;
    }
    return buf;
  }
}

export const audio = new AudioEngine();
