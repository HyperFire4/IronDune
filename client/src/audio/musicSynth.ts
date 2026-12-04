import type { Lead, Style } from './musicStyles';

/**
 * Writes a piece of music into an OfflineAudioContext, ahead of time.
 *
 * Phase 10: the music used to be played live, a few hundred oscillators and filters a minute
 * scheduled from the main thread. On phones that thread is busy drawing the 3D battle, so the audio
 * thread ran short and the soundtrack crackled. Now each tune is rendered once into a loop (a
 * second or two of work, off the main thread) and played back as one looping buffer, which costs
 * the phone almost nothing while you play.
 */

const midiHz = (m: number) => 440 * 2 ** ((m - 69) / 12);

export interface LoopPlan {
  /** Bars in the loop. The first quarter is groove only; the rest carries the melody. */
  bars: number;
  sampleRate: number;
}

/** Renders `bars` bars of a style into a seamless mono loop (the echo tail wraps to the start). */
export async function renderLoop(style: Style, plan: LoopPlan): Promise<AudioBuffer> {
  const stepLen = 60 / style.bpm / 4;
  const loopSec = plan.bars * 16 * stepLen;
  const tailSec = 2.5;
  const loopLen = Math.round(loopSec * plan.sampleRate);
  const ctx = makeOffline(loopLen + Math.round(tailSec * plan.sampleRate), plan.sampleRate);
  const synth = new Synth(ctx, style);
  synth.sequence(plan.bars, stepLen);
  const raw = await startRendering(ctx);
  return wrapTail(ctx, raw, loopLen);
}

/**
 * The "tension" layer: one bar of extra hi-hats, played on top of the loop with a gain that rises
 * as the battle heats up. Rendered once per style.
 */
export async function renderHeatLayer(style: Style, sampleRate: number): Promise<AudioBuffer | null> {
  if (!style.drums) return null;
  const stepLen = 60 / style.bpm / 4;
  const len = Math.round(16 * stepLen * sampleRate);
  const ctx = makeOffline(len + Math.round(0.1 * sampleRate), sampleRate);
  const synth = new Synth(ctx, style);
  for (let step = 0; step < 16; step += 1) {
    const ch = style.drums[step];
    if (ch === '.' && step % 2 === 0) synth.hat(step * stepLen, 0.045);
    if (ch === 's') synth.noise(step * stepLen, 0.12, 'bandpass', 2200, 0.06);
  }
  return wrapTail(ctx, await startRendering(ctx), len);
}

function makeOffline(length: number, sampleRate: number): OfflineAudioContext {
  const W = window as unknown as { OfflineAudioContext?: typeof OfflineAudioContext; webkitOfflineAudioContext?: typeof OfflineAudioContext };
  const Ctor = W.OfflineAudioContext ?? W.webkitOfflineAudioContext;
  if (!Ctor) throw new Error('no offline audio');
  return new Ctor(1, length, sampleRate);
}

/** Old Safari only has the callback form of startRendering. */
function startRendering(ctx: OfflineAudioContext): Promise<AudioBuffer> {
  return new Promise((resolve, reject) => {
    ctx.oncomplete = (e) => resolve(e.renderedBuffer);
    try {
      const p = ctx.startRendering() as Promise<AudioBuffer> | undefined;
      if (p && typeof p.then === 'function') p.then(resolve, reject);
    } catch (err) {
      reject(err);
    }
  });
}

/** Folds whatever rings past the end of the loop back onto its start, so the loop has no seam. */
function wrapTail(ctx: BaseAudioContext, raw: AudioBuffer, loopLen: number): AudioBuffer {
  const src = raw.getChannelData(0);
  const out = ctx.createBuffer(1, loopLen, raw.sampleRate);
  const d = out.getChannelData(0);
  d.set(src.subarray(0, loopLen));
  for (let i = loopLen; i < src.length; i += 1) d[(i - loopLen) % loopLen]! += src[i]!;
  // Gentle safety: keep peaks under full scale so playback can never clip.
  let peak = 0;
  for (let i = 0; i < d.length; i += 1) peak = Math.max(peak, Math.abs(d[i]!));
  if (peak > 0.9) for (let i = 0; i < d.length; i += 1) d[i]! *= 0.9 / peak;
  return out;
}

/** The instruments. Same sounds as the Phase 9 live sequencer, now aimed at an offline context. */
class Synth {
  private readonly out: GainNode;
  private readonly echoIn: GainNode;
  private readonly noiseBuf: AudioBuffer;
  private motif: (number | null)[] = [];

  constructor(private readonly ctx: BaseAudioContext, private readonly st: Style) {
    this.out = ctx.createGain();
    this.out.connect(ctx.destination);
    // A tempo-synced echo gives the sparse tunes some space without a reverb.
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
    const len = ctx.sampleRate * 2;
    this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const nd = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i += 1) nd[i] = Math.random() * 2 - 1;
  }

  /** The whole loop: the first quarter of the bars is chords and groove, then two melodies. */
  sequence(bars: number, stepLen: number): void {
    const st = this.st;
    const intro = Math.max(1, Math.round(bars / 4));
    const half = intro + Math.ceil((bars - intro) / 2);
    for (let bar = 0; bar < bars; bar += 1) {
      if (bar === intro || bar === half) this.newMotif();
      const chord = st.chords[bar % st.chords.length]!;
      const melody = bar >= intro;
      for (let step = 0; step < 16; step += 1) {
        const t = (bar * 16 + step) * stepLen;
        this.playStep(chord, step, t, stepLen, melody, bar);
      }
    }
  }

  private note(degree: number, octave = 0): number {
    const st = this.st;
    const n = st.scale.length;
    const oct = Math.floor(degree / n) + octave;
    const d = ((degree % n) + n) % n;
    return midiHz(st.root + st.scale[d]! + 12 * oct);
  }

  /** A new 2-bar melody shaped like a phrase: mostly steps, an occasional leap, ends near home. */
  private newMotif(): void {
    const m: (number | null)[] = [];
    let d = 2 + Math.floor(Math.random() * 3);
    for (let i = 0; i < 32; i += 1) {
      const strong = i % 4 === 0;
      const play = Math.random() < (strong ? 0.5 + this.st.busy * 0.4 : this.st.busy * 0.45);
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

  private playStep(chord: number, step: number, t: number, len: number, melody: boolean, bar: number): void {
    const st = this.st;
    if (step === 0) this.pad(chord, t, len * 16);

    if (st.bass === 'drone') {
      if (step === 0) this.bassNote(this.note(chord, -2), t, len * 15, 0.22);
    } else if (st.bass === 'walk') {
      if (step % 4 === 0) {
        const walk = [0, 2, 4, 2][step / 4]!;
        this.bassNote(this.note(chord + (step === 0 ? 0 : walk), -2), t, len * 3.2, 0.24);
      }
    } else if (step % 2 === 0) {
      this.bassNote(this.note(chord, -2), t, len * 1.6, step % 8 === 0 ? 0.26 : 0.17);
    }

    if (st.drums) {
      const ch = st.drums[step]!;
      if (ch === 'k') this.kick(t);
      else if (ch === 's' && melody) this.snare(t);
      else if (ch === 's') this.hat(t, 0.05);
      else if (ch === 't') this.tom(t, step);
      else if (ch === 'h') this.hat(t, 0.04);
    }

    if (melody && this.motif.length) {
      const d = this.motif[(bar % 2) * 16 + step];
      if (d !== null && d !== undefined) this.lead(st.lead, this.note(d + chord, 1), t, len * (Math.random() < 0.3 ? 3 : 1.6));
    }
  }

  private voice(gain: number, t: number, attack: number, hold: number, release: number): GainNode {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + attack);
    g.gain.setValueAtTime(gain, t + attack + hold);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + hold + release);
    g.connect(this.out);
    g.connect(this.echoIn);
    return g;
  }

  private osc(type: OscillatorType, f: number, t: number, end: number, dest: AudioNode, detune = 0): OscillatorNode {
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.value = f;
    o.detune.value = detune;
    o.connect(dest);
    o.start(t);
    o.stop(end + 0.05);
    return o;
  }

  private pad(chord: number, t: number, dur: number): void {
    const st = this.st;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(st.pad * 0.6, t);
    lp.frequency.linearRampToValueAtTime(st.pad, t + dur * 0.5);
    lp.frequency.linearRampToValueAtTime(st.pad * 0.6, t + dur);
    const g = this.voice(0.045, t, dur * 0.3, dur * 0.4, dur * 0.4);
    lp.connect(g);
    for (const [deg, det] of [[0, -6], [2, 5], [4, -3]] as const) this.osc('sawtooth', this.note(chord + deg, -1), t, t + dur * 1.1, lp, det);
  }

  private bassNote(f: number, t: number, dur: number, gain: number): void {
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(600, t);
    lp.frequency.exponentialRampToValueAtTime(180, t + Math.min(dur, 0.4));
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    lp.connect(g).connect(this.out);
    this.osc('triangle', f, t, t + dur, lp);
    this.osc('sawtooth', f, t, t + dur, lp, 4);
  }

  private lead(kind: Lead, f: number, t: number, dur: number): void {
    const ctx = this.ctx;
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
        this.osc('sine', f, t, t + 1.7, this.voice(0.06, t, 0.004, 0, 1.6));
        this.osc('sine', f * 2.76, t, t + 0.6, this.voice(0.02, t, 0.002, 0, 0.5));
        break;
      }
      case 'marimba': {
        this.osc('sine', f, t, t + 0.4, this.voice(0.09, t, 0.002, 0, 0.35));
        this.osc('sine', f * 4, t, t + 0.1, this.voice(0.03, t, 0.001, 0, 0.08));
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

  private kick(t: number): void {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.4, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
    g.connect(this.out);
    const o = this.osc('sine', 120, t, t + 0.32, g);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
  }

  noise(t: number, dur: number, type: BiquadFilterType, f: number, gain: number, echo = false): void {
    const s = this.ctx.createBufferSource();
    s.buffer = this.noiseBuf;
    const fl = this.ctx.createBiquadFilter();
    fl.type = type;
    fl.frequency.value = f;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(fl).connect(g).connect(this.out);
    if (echo) g.connect(this.echoIn);
    s.start(t, Math.random() * 1.5);
    s.stop(t + dur + 0.02);
  }

  private snare(t: number): void {
    this.noise(t, 0.18, 'bandpass', 1800, 0.18, true);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.12, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
    g.connect(this.out);
    this.osc('triangle', 190, t, t + 0.12, g);
  }

  hat(t: number, gain: number): void {
    this.noise(t, 0.05, 'highpass', 7000, gain);
  }

  private tom(t: number, step: number): void {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.22, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
    g.connect(this.out);
    const f = step > 10 ? 95 : 130;
    const o = this.osc('sine', f, t, t + 0.36, g);
    o.frequency.exponentialRampToValueAtTime(f * 0.6, t + 0.3);
  }
}
