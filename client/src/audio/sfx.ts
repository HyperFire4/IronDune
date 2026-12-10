import { audio } from './engine';

/**
 * Every sound effect in the game, built from oscillators and noise on the fly.
 *
 * Positional sounds take `pan` (-1 left .. 1 right, where the thing is on screen) and `near`
 * (1 = in the middle of the view, 0 = far off screen), so far-away blasts are quieter and duller.
 * Nothing here throws or plays before the player has clicked once (browsers need that).
 */

export interface Place {
  pan?: number;
  near?: number;
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const rand = (a: number, b: number) => a + Math.random() * (b - a);

/** Per-sound limiter, so ten bomblets at once do not become a wall of noise. */
const lastAt = new Map<string, number>();
function allow(key: string, gapMs: number): boolean {
  const now = performance.now();
  // Phones get fewer overlapping copies: each sound is a handful of audio nodes.
  if (now - (lastAt.get(key) ?? -1e9) < gapMs * (audio.lite ? 2.5 : 1)) return false;
  lastAt.set(key, now);
  return true;
}

/** The output of one sound: panner + distance filter + gain, into the effects bus. */
/** Start times of recent sounds, for the overall budget below. */
let recent: number[] = [];

function out(place: Place = {}, volume = 1, reverb = 0.2): { node: GainNode; t: number; ctx: AudioContext } | null {
  if (!audio.ready) return null;
  // Overall budget: a volcano eruption or an airstrike can ask for dozens of sounds at once.
  // Past the budget the extra ones are skipped; nobody can hear the tenth explosion anyway.
  const now = performance.now();
  recent = recent.filter((r) => now - r < 400);
  if (recent.length >= (audio.lite ? 7 : 14)) return null;
  recent.push(now);
  const ctx = audio.ctx!;
  const near = clamp(place.near ?? 1, 0, 1);
  const g = ctx.createGain();
  g.gain.value = volume * (0.35 + 0.65 * near);
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 1800 + 16000 * near * near;
  g.connect(lp);
  let tail: AudioNode = lp;
  if (ctx.createStereoPanner) {
    const p = ctx.createStereoPanner();
    p.pan.value = clamp((place.pan ?? 0) * 0.8, -1, 1);
    tail.connect(p);
    tail = p;
  }
  tail.connect(audio.sfx);
  if (reverb > 0) {
    const r = ctx.createGain();
    r.gain.value = reverb * (1.3 - near * 0.6);
    tail.connect(r).connect(audio.reverbSend);
  }
  return { node: g, t: ctx.currentTime + 0.005, ctx };
}

function env(g: AudioParam, t: number, peak: number, attack: number, decay: number): void {
  g.setValueAtTime(0.0001, t);
  g.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack);
  g.exponentialRampToValueAtTime(0.0001, t + attack + decay);
}

function noiseSrc(ctx: AudioContext, t: number, dur: number, brown = false): AudioBufferSourceNode {
  const s = ctx.createBufferSource();
  s.buffer = brown ? audio.brown() : audio.noise();
  s.loop = true;
  s.playbackRate.value = rand(0.9, 1.1);
  s.start(t, Math.random() * 1.5);
  s.stop(t + dur + 0.05);
  return s;
}

function tone(ctx: AudioContext, dest: AudioNode, type: OscillatorType, f0: number, f1: number, t: number, dur: number, peak: number, attack = 0.005): void {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
  const g = ctx.createGain();
  env(g.gain, t, peak, attack, dur);
  o.connect(g).connect(dest);
  o.start(t);
  o.stop(t + attack + dur + 0.05);
}

/** Filtered noise burst. */
function burst(ctx: AudioContext, dest: AudioNode, t: number, dur: number, peak: number, filter: BiquadFilterType, f0: number, f1: number, q = 0.8, brown = false, attack = 0.004): void {
  const s = noiseSrc(ctx, t, attack + dur, brown);
  const f = ctx.createBiquadFilter();
  f.type = filter;
  f.Q.value = q;
  f.frequency.setValueAtTime(f0, t);
  f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + attack + dur);
  const g = ctx.createGain();
  env(g.gain, t, peak, attack, dur);
  s.connect(f).connect(g).connect(dest);
}

// ------------------------------------------------------------------ weapons

/** The main gun. `heavy` for the nuke launcher. */
export function cannon(place: Place, heavy = false): void {
  if (!allow('cannon', 90)) return;
  const o = out(place, heavy ? 1.1 : 0.9, 0.25);
  if (!o) return;
  const { ctx, node, t } = o;
  burst(ctx, node, t, 0.08, 1.2, 'highpass', 2500, 800, 0.7); // the crack
  burst(ctx, node, t, heavy ? 0.9 : 0.55, 1.4, 'lowpass', 1400, 120, 0.9, true); // the boom
  tone(ctx, node, 'sine', heavy ? 90 : 120, 38, t, heavy ? 0.5 : 0.3, 1.1); // the punch
  tone(ctx, node, 'triangle', 220, 70, t, 0.12, 0.35);
}

/** An explosion. `size` 0.5 small .. 1 a standard shell .. 3 the nuke. */
export function explosion(size: number, place: Place, nuke = false): void {
  const key = size < 0.8 ? 'boom-small' : 'boom';
  if (!allow(key, size < 0.8 ? 60 : 40)) return;
  const s = clamp(size, 0.3, 3);
  const o = out(place, nuke ? 0.85 : clamp(0.7 + s * 0.3, 0.6, 1.2), 0.3);
  if (!o) return;
  const { ctx, node, t } = o;
  const len = 0.5 + s * 0.55;
  burst(ctx, node, t, 0.05 + s * 0.03, 1.3, 'bandpass', 3200, 900, 0.6); // the snap
  burst(ctx, node, t, len, 1.6, 'lowpass', 2200 / Math.sqrt(s), 90, 0.7, true, 0.006); // the body
  burst(ctx, node, t + 0.02, len * 0.7, 0.6, 'bandpass', 600, 160, 1.2); // the crunch
  tone(ctx, node, 'sine', 70 + 40 / s, 28, t, 0.35 + s * 0.25, 1.4); // sub thump
  // Debris pattering down after a big one.
  if (s >= 0.9) {
    const bits = Math.round(3 + s * 3);
    for (let i = 0; i < bits; i += 1) burst(ctx, node, t + rand(0.25, 0.6 + s * 0.3), 0.05, 0.18, 'bandpass', rand(1500, 4000), 900, 2);
  }
  if (nuke) {
    tone(ctx, node, 'sine', 45, 22, t, 3.5, 1.5, 0.02);
    burst(ctx, node, t + 0.1, 4.2, 1.2, 'lowpass', 900, 60, 0.5, true, 0.2);
    burst(ctx, node, t + 0.3, 3.0, 0.4, 'highpass', 1200, 400, 0.5, false, 0.4); // the roar of the wind
  }
  audio.duckMusic(clamp(0.25 + s * 0.2, 0.2, 0.85), 1 + s);
}

/** A shell skipping off the ground (bouncer). */
export function bounce(place: Place): void {
  if (!allow('bounce', 80)) return;
  const o = out(place, 1.3);
  if (!o) return;
  const { ctx, node, t } = o;
  burst(ctx, node, t, 0.18, 1, 'lowpass', 900, 120, 1, true);
  tone(ctx, node, 'triangle', 300, 120, t, 0.15, 0.5);
  tone(ctx, node, 'square', 1200, 700, t, 0.05, 0.08);
}

/** Cluster splitting at the top of its arc. */
export function split(place: Place): void {
  if (!allow('split', 120)) return;
  const o = out(place, 0.7);
  if (!o) return;
  const { ctx, node, t } = o;
  burst(ctx, node, t, 0.12, 1, 'bandpass', 2400, 1200, 1.5);
  for (let i = 0; i < 3; i += 1) tone(ctx, node, 'square', 900 + i * 220, 500, t + i * 0.03, 0.05, 0.08);
}

/** The whistle of a falling bomb (airstrike, lava bombs). */
export function whistle(place: Place, seconds = 1.1): void {
  if (!allow('whistle', 150)) return;
  const o = out(place, 0.8, 0.15);
  if (!o) return;
  const { ctx, node, t } = o;
  const f0 = rand(1900, 2300);
  tone(ctx, node, 'sine', f0, f0 * 0.45, t, seconds, 0.25, 0.15);
}

/** The airstrike marker flare and the planes' drone. */
export function airstrike(place: Place): void {
  const o = out(place, 1.1, 0.4);
  if (!o) return;
  const { ctx, node, t } = o;
  burst(ctx, node, t, 0.3, 0.5, 'highpass', 4000, 2000, 0.5); // flare fizz
  // Two propellers passing overhead.
  for (const f of [86, 91]) {
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(f * 1.1, t);
    osc.frequency.linearRampToValueAtTime(f * 0.85, t + 2.4);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 500;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.18, t + 1.1);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 2.6);
    osc.connect(lp).connect(g).connect(node);
    osc.start(t);
    osc.stop(t + 2.7);
  }
}

// ------------------------------------------------------------------ tanks

/** Shell hitting a tank's armour: a heavy metallic clang. */
export function armorHit(place: Place, heavy: boolean): void {
  if (!allow('armor', 70)) return;
  const o = out(place, heavy ? 0.8 : 0.6, 0.35);
  if (!o) return;
  const { ctx, node, t } = o;
  // Inharmonic partials make it sound like steel rather than a bell.
  for (const [f, a] of [[230, 0.5], [397, 0.35], [612, 0.25], [1043, 0.15]] as const) tone(ctx, node, 'sine', f, f * 0.96, t, heavy ? 0.7 : 0.45, a);
  burst(ctx, node, t, 0.06, 0.6, 'highpass', 3000, 1500, 0.7);
}

/** A tank cooking off when it is destroyed. */
export function tankDestroyed(place: Place): void {
  const o = out(place, 1.6, 0.35);
  if (!o) return;
  const { ctx, node, t } = o;
  for (let i = 0; i < 4; i += 1) burst(ctx, node, t + 0.25 + i * rand(0.12, 0.22), 0.25, 0.5, 'lowpass', 1500, 200, 0.8, true);
  burst(ctx, node, t + 0.15, 0.6, 0.4, 'bandpass', 2600, 700, 1.4); // the turret popping
  tone(ctx, node, 'square', 300, 90, t + 0.15, 0.35, 0.12);
}

/** A tank going over the edge: a falling whistle and a distant crunch. */
export function fall(place: Place): void {
  const o = out(place, 1.3, 0.5);
  if (!o) return;
  const { ctx, node, t } = o;
  tone(ctx, node, 'triangle', 900, 120, t, 1.2, 0.3, 0.05);
  burst(ctx, node, t + 1.3, 0.5, 0.4, 'lowpass', 600, 80, 0.8, true);
}

/** Tank sitting in lava: a hiss and crackle. */
export function sizzle(place: Place): void {
  const o = out(place, 0.8, 0.2);
  if (!o) return;
  const { ctx, node, t } = o;
  burst(ctx, node, t, 1.1, 0.7, 'highpass', 5000, 2500, 0.5, false, 0.02);
  for (let i = 0; i < 8; i += 1) burst(ctx, node, t + rand(0, 0.9), 0.02, 0.5, 'bandpass', rand(2000, 5000), 1500, 3);
}

/**
 * The engine sound of whichever tank is driving: one looping voice that rises with speed.
 * Call `setEngine(level, place)` every frame; 0 lets it idle away to silence.
 */
let engine: { osc: OscillatorNode; sub: OscillatorNode; rumble: AudioBufferSourceNode; gain: GainNode; pan: StereoPannerNode | null; lp: BiquadFilterNode } | null = null;
let engineLevel = 0;
export function setEngine(level: number, place: Place = {}): void {
  if (!audio.ready) return;
  const ctx = audio.ctx!;
  if (!engine && level <= 0.01) return;
  if (!engine) {
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = 38;
    const sub = ctx.createOscillator();
    sub.type = 'square';
    sub.frequency.value = 19;
    const rumble = ctx.createBufferSource();
    rumble.buffer = audio.brown();
    rumble.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 300;
    lp.Q.value = 2;
    const subG = ctx.createGain();
    subG.gain.value = 0.5;
    const rumG = ctx.createGain();
    rumG.gain.value = 0.8;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    osc.connect(lp);
    sub.connect(subG).connect(lp);
    rumble.connect(rumG).connect(lp);
    lp.connect(gain);
    let pan: StereoPannerNode | null = null;
    if (ctx.createStereoPanner) {
      pan = ctx.createStereoPanner();
      gain.connect(pan).connect(audio.sfx);
    } else gain.connect(audio.sfx);
    osc.start();
    sub.start();
    rumble.start();
    engine = { osc, sub, rumble, gain, pan, lp };
  }
  const t = ctx.currentTime;
  engineLevel += (level - engineLevel) * 0.15;
  const near = clamp(place.near ?? 1, 0, 1);
  engine.gain.gain.setTargetAtTime(engineLevel * 0.22 * (0.4 + 0.6 * near), t, 0.08);
  engine.osc.frequency.setTargetAtTime(36 + engineLevel * 26, t, 0.15);
  engine.sub.frequency.setTargetAtTime(18 + engineLevel * 13, t, 0.15);
  engine.lp.frequency.setTargetAtTime(220 + engineLevel * 500, t, 0.15);
  engine.pan?.pan.setTargetAtTime(clamp((place.pan ?? 0) * 0.7, -1, 1), t, 0.1);
  if (level <= 0.01 && engineLevel < 0.01) stopEngine();
}

export function stopEngine(): void {
  if (!engine || !audio.ctx) return;
  const e = engine;
  engine = null;
  engineLevel = 0;
  const t = audio.ctx.currentTime;
  e.gain.gain.setTargetAtTime(0, t, 0.05);
  for (const s of [e.osc, e.sub, e.rumble]) s.stop(t + 0.3);
}

// ------------------------------------------------------------------ the map

/** A tower or bridge giving way: groaning steel, then a long crash. */
export function collapse(place: Place, tower: boolean): void {
  const o = out(place, 1, 0.45);
  if (!o) return;
  const { ctx, node, t } = o;
  tone(ctx, node, 'sawtooth', 70, 40, t, 0.9, 0.12, 0.2); // groan
  tone(ctx, node, 'sine', 180, 120, t + 0.05, 0.8, 0.1, 0.25);
  burst(ctx, node, t + 0.4, tower ? 2.4 : 1.6, 1.2, 'lowpass', 1600, 80, 0.7, true, 0.05);
  for (let i = 0; i < 10; i += 1) burst(ctx, node, t + 0.5 + rand(0, 1.6), 0.08, 0.25, 'bandpass', rand(900, 3500), 600, 3);
  audio.duckMusic(0.5, 2);
}

// ------------------------------------------------------------------ v1.5

/** A Flamer shell lands: a whoosh of fire catching. */
export function ignite(place: Place): void {
  const o = out(place, 0.9, 0.3);
  if (!o) return;
  const { ctx, node, t } = o;
  burst(ctx, node, t, 0.7, 0.8, 'bandpass', 600, 2400, 0.7, false, 0.08);
  burst(ctx, node, t + 0.1, 1.2, 0.4, 'lowpass', 900, 200, 0.6, true, 0.1);
  for (let i = 0; i < 6; i += 1) burst(ctx, node, t + 0.2 + rand(0, 0.9), 0.02, 0.4, 'bandpass', rand(1800, 4200), 1500, 3);
}

/** A Driller shell burrowing: a grinding rumble under the ground. */
export function drill(place: Place): void {
  if (!allow('drill', 400)) return;
  const o = out(place, 0.8, 0.25);
  if (!o) return;
  const { ctx, node, t } = o;
  burst(ctx, node, t, 0.5, 0.7, 'lowpass', 380, 160, 1.2, true, 0.03);
  tone(ctx, node, 'sawtooth', 70, 55, t, 0.45, 0.12, 0.02);
}

/** Lake ice taking a heavy hit: a sharp crack and a ringing groan through the ice. */
export function iceCrack(place: Place): void {
  if (!allow('iceCrack', 150)) return;
  const o = out(place, 1, 0.4);
  if (!o) return;
  const { ctx, node, t } = o;
  burst(ctx, node, t, 0.06, 1, 'highpass', 4000, 2200, 0.7);
  tone(ctx, node, 'sine', 2400, 600, t, 0.6, 0.12, 0.002);
  tone(ctx, node, 'sine', 1300, 420, t + 0.03, 0.9, 0.08, 0.002);
}

/** Something heavy falling into icy water. */
export function splash(place: Place): void {
  const o = out(place, 1, 0.4);
  if (!o) return;
  const { ctx, node, t } = o;
  burst(ctx, node, t, 0.9, 0.9, 'lowpass', 2600, 300, 0.7, false, 0.01);
  burst(ctx, node, t + 0.05, 1.4, 0.4, 'highpass', 3000, 1500, 0.5, false, 0.1);
}

/** The volcano erupting: deep rumble building to a blast. */
export function eruption(place: Place): void {
  const o = out(place, 1.1, 0.5);
  if (!o) return;
  const { ctx, node, t } = o;
  burst(ctx, node, t, 3.4, 1.1, 'lowpass', 300, 60, 0.6, true, 0.6);
  tone(ctx, node, 'sine', 40, 26, t, 3.2, 1, 0.5);
  burst(ctx, node, t + 0.7, 1.6, 1.4, 'lowpass', 1800, 100, 0.7, true, 0.01);
  for (let i = 0; i < 6; i += 1) burst(ctx, node, t + 0.8 + rand(0, 1.2), 0.15, 0.4, 'bandpass', rand(500, 1500), 300, 1.5);
  audio.duckMusic(0.7, 3);
}

// ------------------------------------------------------------------ interface

export function click(): void {
  if (!allow('click', 40)) return;
  const o = out({}, 0.35, 0);
  if (!o) return;
  const { ctx, node, t } = o;
  tone(ctx, node, 'square', 1500, 900, t, 0.03, 0.12, 0.001);
  burst(ctx, node, t, 0.02, 0.15, 'highpass', 4000, 3000, 0.5);
}

/** Your turn. A bright two-note call. */
export function yourTurn(): void {
  const o = out({}, 1, 0.25);
  if (!o) return;
  const { ctx, node, t } = o;
  tone(ctx, node, 'triangle', 587, 587, t, 0.18, 0.4);
  tone(ctx, node, 'triangle', 880, 880, t + 0.12, 0.35, 0.4);
  tone(ctx, node, 'sine', 1760, 1760, t + 0.12, 0.3, 0.08);
}

/** Someone else's turn begins: a quiet low tick. */
export function otherTurn(): void {
  const o = out({}, 0.6, 0.1);
  if (!o) return;
  tone(o.ctx, o.node, 'triangle', 330, 330, o.t, 0.15, 0.35);
}

/** The last seconds of the turn timer. */
export function tick(urgent: boolean): void {
  const o = out({}, urgent ? 1 : 0.7, 0);
  if (!o) return;
  tone(o.ctx, o.node, 'square', urgent ? 1320 : 990, urgent ? 1320 : 990, o.t, 0.04, 0.2, 0.001);
}

/** v1.4 match clock: a two-note chime when 1 minute and 30 seconds are left. */
export function clockWarning(): void {
  const o = out({}, 1.1, 0.25);
  if (!o) return;
  const { ctx, node, t } = o;
  tone(ctx, node, 'triangle', 880, 880, t, 0.22, 0.35);
  tone(ctx, node, 'triangle', 660, 660, t + 0.2, 0.32, 0.35);
}

/** A beep for each of the last seconds on the match clock, higher and louder at the very end. */
export function clockBeep(sec: number): void {
  const urgent = sec <= 3;
  const o = out({}, urgent ? 1.2 : 0.9, 0);
  if (!o) return;
  const f = urgent ? 1480 : 1175;
  tone(o.ctx, o.node, 'square', f, f, o.t, urgent ? 0.14 : 0.09, 0.22, 0.002);
}

/** Time is up: a falling alarm. */
export function timeUp(): void {
  const o = out({}, 1.3, 0.35);
  if (!o) return;
  const { ctx, node, t } = o;
  for (let k = 0; k < 3; k += 1) tone(ctx, node, 'sawtooth', 1100, 520, t + k * 0.32, 0.3, 0.22);
  tone(ctx, node, 'sine', 110, 70, t, 1.1, 0.5);
}

/** Overtime: health draining away, a low buzz. */
export function drain(): void {
  if (!allow('drain', 300)) return;
  const o = out({}, 0.45, 0.1);
  if (!o) return;
  tone(o.ctx, o.node, 'sawtooth', 160, 120, o.t, 0.25, 0.18);
}

// ------------------------------------------------------------------ v1.9 supply drops

/** A crate is dropped: a far-off plane drone and the snap of a parachute opening. */
export function supplyDrop(place: Place): void {
  const o = out(place, 0.8, 0.35);
  if (!o) return;
  const { ctx, node, t } = o;
  tone(ctx, node, 'sawtooth', 92, 84, t, 1.2, 0.08, 0.3);
  tone(ctx, node, 'sawtooth', 138, 126, t, 1.2, 0.05, 0.3);
  burst(ctx, node, t + 0.55, 0.12, 0.6, 'bandpass', 900, 500, 1.2); // whump of the canopy
}

/** A crate lands: a dull wooden thud. */
export function crateLand(place: Place): void {
  if (!allow('crateLand', 120)) return;
  const o = out(place, 0.9, 0.15);
  if (!o) return;
  const { ctx, node, t } = o;
  tone(ctx, node, 'sine', 140, 60, t, 0.18, 0.6, 0.002);
  burst(ctx, node, t, 0.12, 0.5, 'lowpass', 700, 200, 0.7, true);
}

/** Something good came out of a crate: a bright rising chime. */
export function pickup(place: Place): void {
  if (!allow('pickup', 100)) return;
  const o = out(place, 1, 0.3);
  if (!o) return;
  const { ctx, node, t } = o;
  burst(ctx, node, t, 0.06, 0.4, 'bandpass', 1400, 800, 2); // the lid
  [660, 880, 1320].forEach((f, i) => tone(ctx, node, 'triangle', f, f, t + 0.06 + i * 0.07, 0.22, 0.3));
}

/** A crate shield stops a hit: a ringing clang. */
export function blocked(place: Place): void {
  const o = out(place, 1, 0.3);
  if (!o) return;
  const { ctx, node, t } = o;
  tone(ctx, node, 'triangle', 1250, 1150, t, 0.5, 0.35, 0.002);
  tone(ctx, node, 'sine', 2480, 2300, t, 0.35, 0.15, 0.002);
  burst(ctx, node, t, 0.05, 0.4, 'highpass', 3000, 2000, 0.6);
}

/** Changing shell type. */
export function select(): void {
  if (!allow('select', 40)) return;
  const o = out({}, 0.35, 0);
  if (!o) return;
  const { ctx, node, t } = o;
  burst(ctx, node, t, 0.05, 0.5, 'bandpass', 1800, 900, 2); // the breech
  tone(ctx, node, 'square', 220, 160, t + 0.04, 0.06, 0.15);
}

/** A rising fanfare. */
export function victory(): void {
  const o = out({}, 1.4, 0.4);
  if (!o) return;
  const { ctx, node, t } = o;
  const notes = [392, 523, 659, 784, 659, 784, 1047];
  const times = [0, 0.14, 0.28, 0.42, 0.62, 0.74, 0.9];
  notes.forEach((f, i) => {
    const d = i === notes.length - 1 ? 1.2 : 0.18;
    tone(ctx, node, 'sawtooth', f, f, t + times[i]!, d, 0.12, 0.01);
    tone(ctx, node, 'triangle', f, f, t + times[i]!, d, 0.25, 0.01);
  });
  tone(ctx, node, 'triangle', 131, 131, t + 0.9, 1.3, 0.35, 0.01);
  audio.duckMusic(0.8, 3);
}

/** A slow, falling phrase. */
export function defeat(): void {
  const o = out({}, 1.4, 0.45);
  if (!o) return;
  const { ctx, node, t } = o;
  const notes = [392, 370, 349, 262];
  notes.forEach((f, i) => {
    const d = i === notes.length - 1 ? 1.5 : 0.36;
    tone(ctx, node, 'sawtooth', f, f * (i === 3 ? 0.98 : 1), t + i * 0.38, d, 0.1, 0.02);
    tone(ctx, node, 'triangle', f / 2, f / 2, t + i * 0.38, d, 0.25, 0.02);
  });
  audio.duckMusic(0.8, 3);
}
