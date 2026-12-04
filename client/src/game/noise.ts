import { mulberry32 } from './rng';

/** Smooth, seeded 2D value noise in roughly -1..1, plus fractal and ridged versions for scenery. */
export class Noise2D {
  private readonly perm: Uint16Array;
  private readonly vals: Float32Array;

  constructor(seed: number) {
    const rnd = mulberry32(seed);
    this.perm = new Uint16Array(512);
    this.vals = new Float32Array(256);
    const p = Array.from({ length: 256 }, (_, i) => i);
    for (let i = 255; i > 0; i -= 1) {
      const j = Math.floor(rnd() * (i + 1));
      [p[i], p[j]] = [p[j]!, p[i]!];
    }
    for (let i = 0; i < 512; i += 1) this.perm[i] = p[i & 255]!;
    for (let i = 0; i < 256; i += 1) this.vals[i] = rnd() * 2 - 1;
  }

  private v(ix: number, iy: number): number {
    return this.vals[this.perm[(this.perm[ix & 255]! + iy) & 511]! & 255]!;
  }

  /** `period` (lattice cells) makes the noise repeat, for seamless textures. */
  noise(x: number, y: number, period = 0): number {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const ux = fx * fx * (3 - 2 * fx);
    const uy = fy * fy * (3 - 2 * fy);
    const w = (i: number) => (period > 0 ? ((i % period) + period) % period : i);
    const a = this.v(w(ix), w(iy));
    const b = this.v(w(ix + 1), w(iy));
    const c = this.v(w(ix), w(iy + 1));
    const d = this.v(w(ix + 1), w(iy + 1));
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
  }

  fbm(x: number, y: number, octaves = 4, period = 0): number {
    let sum = 0;
    let amp = 0.5;
    let f = 1;
    for (let o = 0; o < octaves; o += 1) {
      sum += this.noise(x * f, y * f, period * f) * amp;
      f *= period > 0 ? 2 : 2.03;
      amp *= 0.5;
    }
    return sum;
  }

  /** 0..1, sharp crests: mountain ranges. */
  ridged(x: number, y: number, octaves = 5): number {
    let sum = 0;
    let amp = 0.5;
    let f = 1;
    let weight = 1;
    for (let o = 0; o < octaves; o += 1) {
      let n = 1 - Math.abs(this.noise(x * f, y * f));
      n *= n * weight;
      weight = Math.min(1, n * 1.6);
      sum += n * amp;
      f *= 2.1;
      amp *= 0.5;
    }
    return sum;
  }
}

export const smoothstep = (a: number, b: number, v: number): number => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
