import { MATCH, WORLD, terrainProfile, type MatchInit, type Span } from '@irondune/shared';
import { mix } from '../game/colors';
import { mulberry32 } from '../game/rng';
import type { MapArt } from './mapArt';

export const TERRAIN_CANVAS = {
  width: WORLD.width + WORLD.margin * 2,
  height: WORLD.height,
  /** Canvas x of world x = 0. */
  offsetX: WORLD.margin,
} as const;

interface SurfaceMark { i: number; r: number; coin: number; a: number; b: number }
interface Speck { x: number; y: number; w: number; h: number; alpha: number; c: 0 | 1 }

/**
 * Paints the battlefield as a lit slab: a receding top surface that tanks stand on, a sliced
 * front face with strata, a dark lip where they meet, and sun shading by slope.
 *
 * Everything is derived from the heightmap, so after a crater only the columns around it are
 * repainted. The random texture is generated once up front, so a repainted patch matches the
 * rest of the canvas exactly. Strata follow the ORIGINAL ground, not the current one, so a
 * crater cuts across the layers like a real hole would, and the charring in a crater is worked out
 * from how far the ground has dropped below its original height. Nothing about craters has to be
 * stored or sent for someone joining late to see them properly.
 */
export class TerrainPainter {
  private readonly cw = TERRAIN_CANVAS.width;
  private readonly ch = TERRAIN_CANVAS.height;
  private readonly offsetX = TERRAIN_CANVAS.offsetX;
  /** Original surface for every canvas column. Never changes. */
  private readonly S0: number[] = [];
  private readonly minS: number;
  private readonly marks: SurfaceMark[] = [];
  private readonly specks: Speck[] = [];

  constructor(private readonly init: MatchInit, private readonly art: MapArt) {
    const f = terrainProfile(init.mapId);
    const W = WORLD.width;
    for (let i = 0; i <= this.cw; i += 1) {
      const wx = i - this.offsetX;
      this.S0.push(wx >= 0 && wx <= W ? Math.round(f(wx) * 10) / 10 : f(wx));
    }
    this.minS = Math.min(...this.S0);
    const rnd = mulberry32(init.mapId.length * 7919 + 17);
    for (let n = 0; n < Math.round((420 * this.cw) / 2400); n += 1) {
      this.marks.push({ i: Math.floor(rnd() * this.cw), r: rnd(), coin: rnd(), a: rnd(), b: rnd() });
    }
    for (let n = 0; n < Math.round((2600 * this.cw) / 2400); n += 1) {
      this.specks.push({
        c: rnd() < 0.5 ? 0 : 1,
        alpha: 0.1 + rnd() * 0.22,
        x: rnd() * this.cw,
        y: this.minS + rnd() * (this.ch - this.minS),
        w: 1 + rnd() * 2.5,
        h: 1 + rnd() * 2,
      });
    }
  }

  /**
   * Canvas columns to repaint for a span of world x. Room on the left for the lip strokes, and more
   * on the right because a ripple mark rooted in the span can trail up to 40px past it.
   */
  region(span: Span): Span {
    return { from: Math.max(0, span.from + this.offsetX - 12), to: Math.min(this.cw, span.to + this.offsetX + 12 + 44) };
  }

  /** Paints everything, or only the given canvas columns. */
  paint(ctx: CanvasRenderingContext2D, region?: Span): void {
    const { cw, ch, offsetX, art, S0, minS } = this;
    const W = WORLD.width;
    const D = MATCH.groundBand;
    const step = 2;
    const soft = art.detail === 'sparkle' ? 0.5 : 1; // snow reads better with gentler shading
    const f = terrainProfile(this.init.mapId);

    // The clip is exactly the region. Paths run a little past it, so strokes join up at its edges
    // exactly as they do in a full paint.
    const c0 = region ? Math.max(0, region.from) : 0;
    const c1 = region ? Math.min(cw, region.to) : cw;
    const i0 = region ? Math.max(0, c0 - 8 - ((c0 - 8) % step)) : 0;
    const i1 = region ? Math.min(cw, c1 + 8 + ((c1 + 8) % step)) : cw;

    // Current surface height for every canvas column.
    const S: number[] = [];
    for (let i = 0; i <= cw; i += 1) {
      const wx = i - offsetX;
      S.push(wx >= 0 && wx <= W ? this.init.terrain[wx]! : f(wx));
    }
    const slopeAt = (i: number) => (S[Math.min(cw, i + 4)]! - S[Math.max(0, i - 4)]!) / 8;
    const tracePath = (dy: number, base = S) => {
      ctx.beginPath();
      ctx.moveTo(i0, base[i0]! + dy);
      for (let i = i0 + step; i <= i1; i += step) ctx.lineTo(i, base[i]! + dy);
    };

    ctx.save();
    ctx.beginPath();
    ctx.rect(c0, 0, c1 - c0, ch);
    ctx.clip();
    ctx.clearRect(c0, 0, c1 - c0, ch);

    // ---- 1. Top surface: banded from a hazy back edge to a bright front edge
    const BANDS = 14;
    for (let k = 0; k < BANDS; k += 1) {
      const t0 = k / BANDS;
      const t1 = (k + 1) / BANDS + 0.04;
      const tm = (t0 + t1) / 2;
      ctx.fillStyle = tm < 0.5 ? mix(art.top.back, art.top.mid, tm * 2) : mix(art.top.mid, art.top.front, (tm - 0.5) * 2);
      ctx.beginPath();
      ctx.moveTo(i0, S[i0]! - D * (1 - t0));
      for (let i = i0 + step; i <= i1; i += step) ctx.lineTo(i, S[i]! - D * (1 - t0));
      for (let i = i1; i >= i0; i -= step) ctx.lineTo(i, S[i]! - D * (1 - t1));
      ctx.closePath();
      ctx.fill();
    }
    // Sun from the upper left: slopes facing it glow, slopes facing away fall into shade.
    for (let i = i0; i < i1; i += step) {
      const s = slopeAt(i);
      const a = Math.min(art.detail === 'sparkle' ? 0.16 : 0.34, Math.abs(s) * (art.detail === 'sparkle' ? 0.16 : 0.3));
      if (a < 0.015) continue;
      ctx.fillStyle = s < 0 ? `rgba(255,238,196,${a})` : `rgba(24,12,2,${a * 1.15})`;
      ctx.fillRect(i, S[i]! - D, step, D + 1);
    }
    // Texture on the surface
    for (const m of this.marks) {
      if (m.i < i0 - 40 || m.i > i1 + 40) continue;
      const i = m.i;
      const y = S[i]! - D * m.r;
      if (art.detail === 'ripple') {
        ctx.strokeStyle = m.coin < 0.5 ? 'rgba(255,240,200,0.4)' : 'rgba(120,70,30,0.28)';
        ctx.lineWidth = 1.4;
        const len = 14 + m.a * 26;
        ctx.beginPath();
        ctx.moveTo(i, y);
        ctx.quadraticCurveTo(i + len / 2, y - 2.2, i + len, y + slopeAt(i) * len * 0.5);
        ctx.stroke();
      } else if (art.detail === 'sparkle') {
        ctx.fillStyle = m.coin < 0.6 ? 'rgba(255,255,255,0.85)' : 'rgba(120,150,175,0.35)';
        ctx.fillRect(i, y, 1.8, 1.8);
      } else {
        ctx.fillStyle = m.coin < 0.5 ? 'rgba(70,26,12,0.4)' : 'rgba(255,210,170,0.28)';
        ctx.beginPath();
        ctx.ellipse(i, y, 1.5 + m.a * 3.2, 1 + m.b * 1.6, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // Scorched earth: the further the ground has dropped below its original shape, the darker it is.
    for (let i = i0; i < i1; i += step) {
      const dropped = S[i]! - S0[i]!;
      if (dropped < 0.3) continue;
      ctx.fillStyle = `rgba(18,10,4,${Math.min(0.62, Math.sqrt(dropped / 40) * 0.55)})`;
      ctx.fillRect(i, S[i]! - D, step, D + 1);
    }
    // Bright far edge reads as the thickness of the ground
    tracePath(-D);
    ctx.strokeStyle = art.top.rim;
    ctx.globalAlpha = 0.6;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.globalAlpha = 1;

    // ---- 2. Front face: the sliced edge of the earth, with strata
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(i0, S[i0]!);
    for (let i = i0 + step; i <= i1; i += step) ctx.lineTo(i, S[i]!);
    ctx.lineTo(i1, ch);
    ctx.lineTo(i0, ch);
    ctx.closePath();
    ctx.clip();

    const grad = ctx.createLinearGradient(0, minS, 0, ch);
    art.strata.forEach((c, k) => grad.addColorStop((k / art.strata.length) * 0.85, c));
    grad.addColorStop(1, art.deep);
    ctx.fillStyle = grad;
    ctx.fillRect(i0, minS - 4, i1 - i0, ch - minS + 4);

    for (let k = 0; k < 10; k += 1) {
      const base = minS + ((k + 1) * (ch - minS)) / 11;
      ctx.beginPath();
      for (let i = i0; i <= i1; i += step) {
        const y = base + (S0[i]! - minS) * (0.62 - k * 0.055) + 7 * Math.sin(i / 85 + k * 1.7) + 3 * Math.sin(i / 23 + k);
        if (i === i0) ctx.moveTo(i, y);
        else ctx.lineTo(i, y);
      }
      ctx.strokeStyle = k % 2 ? `rgba(255,225,180,${0.16 * soft})` : `rgba(20,8,0,${0.24 * soft})`;
      ctx.lineWidth = 3 + (k % 3) * 1.5;
      ctx.stroke();
    }
    for (const sp of this.specks) {
      if (sp.x < i0 - 4 || sp.x > i1) continue;
      ctx.fillStyle = art.speck[sp.c];
      ctx.globalAlpha = sp.alpha;
      ctx.fillRect(sp.x, sp.y, sp.w, sp.h);
    }
    ctx.globalAlpha = 1;
    // Occlusion under the lip, so the surface seems to overhang the cut
    for (let t = 0; t < 14; t += 1) {
      tracePath(t + 1);
      ctx.strokeStyle = `rgba(0,0,0,${0.22 * soft * (1 - t / 14)})`;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.restore();

    // ---- 3. Lip where surface meets the cut
    tracePath(0);
    ctx.strokeStyle = art.top.lip;
    ctx.lineWidth = 3.2;
    ctx.stroke();
    tracePath(-1.6);
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // ---- 4. Outside the playable area: pushed back into shadow, fading in so there is no hard edge
    ctx.save();
    ctx.globalCompositeOperation = 'source-atop'; // tint only the ground, never the sky
    for (const side of [0, 1]) {
      const edge = side === 0 ? offsetX : offsetX + W;
      const g = ctx.createLinearGradient(edge, 0, edge + (side === 0 ? -160 : 160), 0);
      g.addColorStop(0, 'rgba(8,10,12,0)');
      g.addColorStop(1, 'rgba(8,10,12,0.5)');
      ctx.fillStyle = g;
      if (side === 0) ctx.fillRect(0, 0, edge, ch);
      else ctx.fillRect(edge, 0, cw - edge, ch);
    }
    ctx.restore();
    ctx.strokeStyle = 'rgba(232,121,43,0.55)';
    ctx.lineWidth = 2;
    ctx.setLineDash([10, 8]);
    for (const x of [offsetX, offsetX + W]) {
      ctx.beginPath();
      ctx.moveTo(x, S[x]! - D - 6);
      ctx.lineTo(x, S[x]! + 4);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.restore();
  }
}
