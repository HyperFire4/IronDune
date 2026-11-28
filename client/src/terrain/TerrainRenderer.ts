import { MATCH, WORLD, terrainProfile, type MatchInit } from '@irondune/shared';
import { mix } from '../game/colors';
import { mulberry32 } from '../game/rng';
import type { MapArt } from './mapArt';

export const TERRAIN_CANVAS = {
  width: WORLD.width + WORLD.margin * 2,
  height: WORLD.height,
  /** Canvas x of world x = 0. */
  offsetX: WORLD.margin,
} as const;

/**
 * Paints the battlefield as a lit slab: a receding top surface that tanks stand on, a sliced
 * front face with strata, a dark lip where they meet, and sun shading by slope.
 * Everything is derived from the heightmap, so Phase 6 can repaint after craters by calling this again.
 */
export function renderTerrain(ctx: CanvasRenderingContext2D, init: MatchInit, art: MapArt): void {
  const { width: cw, height: ch, offsetX } = TERRAIN_CANVAS;
  const W = WORLD.width;
  const D = MATCH.groundBand;
  const step = 2;
  const soft = art.detail === 'sparkle' ? 0.5 : 1; // snow reads better with gentler shading
  const rnd = mulberry32(init.mapId.length * 7919 + 17);
  const f = terrainProfile(init.mapId);

  // Surface height for every canvas column. Playable area comes from the server's data,
  // the scenery outside it from the same profile function.
  const S: number[] = [];
  for (let i = 0; i <= cw; i += 1) {
    const wx = i - offsetX;
    S.push(wx >= 0 && wx <= W ? init.terrain[wx]! : f(wx));
  }
  const minS = Math.min(...S);
  const slopeAt = (i: number) => (S[Math.min(cw, i + 4)]! - S[Math.max(0, i - 4)]!) / 8;
  const tracePath = (dy: number) => {
    ctx.beginPath();
    ctx.moveTo(0, S[0]! + dy);
    for (let i = step; i <= cw; i += step) ctx.lineTo(i, S[i]! + dy);
  };

  ctx.clearRect(0, 0, cw, ch);

  // ---- 1. Top surface: banded from a hazy back edge to a bright front edge
  const BANDS = 14;
  for (let k = 0; k < BANDS; k += 1) {
    const t0 = k / BANDS;
    const t1 = (k + 1) / BANDS + 0.04;
    const tm = (t0 + t1) / 2;
    ctx.fillStyle = tm < 0.5 ? mix(art.top.back, art.top.mid, tm * 2) : mix(art.top.mid, art.top.front, (tm - 0.5) * 2);
    ctx.beginPath();
    ctx.moveTo(0, S[0]! - D * (1 - t0));
    for (let i = step; i <= cw; i += step) ctx.lineTo(i, S[i]! - D * (1 - t0));
    for (let i = cw; i >= 0; i -= step) ctx.lineTo(i, S[i]! - D * (1 - t1));
    ctx.closePath();
    ctx.fill();
  }
  // Sun from the upper left: slopes facing it glow, slopes facing away fall into shade.
  for (let i = 0; i < cw; i += step) {
    const s = slopeAt(i);
    const a = Math.min(art.detail === 'sparkle' ? 0.16 : 0.34, Math.abs(s) * (art.detail === 'sparkle' ? 0.16 : 0.3));
    if (a < 0.015) continue;
    ctx.fillStyle = s < 0 ? `rgba(255,238,196,${a})` : `rgba(24,12,2,${a * 1.15})`;
    ctx.fillRect(i, S[i]! - D, step, D + 1);
  }
  // Texture on the surface
  for (let n = 0; n < 420; n += 1) {
    const i = Math.floor(rnd() * cw);
    const y = S[i]! - D * rnd();
    if (art.detail === 'ripple') {
      ctx.strokeStyle = rnd() < 0.5 ? 'rgba(255,240,200,0.4)' : 'rgba(120,70,30,0.28)';
      ctx.lineWidth = 1.4;
      const len = 14 + rnd() * 26;
      ctx.beginPath();
      ctx.moveTo(i, y);
      ctx.quadraticCurveTo(i + len / 2, y - 2.2, i + len, y + slopeAt(i) * len * 0.5);
      ctx.stroke();
    } else if (art.detail === 'sparkle') {
      ctx.fillStyle = rnd() < 0.6 ? 'rgba(255,255,255,0.85)' : 'rgba(120,150,175,0.35)';
      ctx.fillRect(i, y, 1.8, 1.8);
    } else {
      ctx.fillStyle = rnd() < 0.5 ? 'rgba(70,26,12,0.4)' : 'rgba(255,210,170,0.28)';
      ctx.beginPath();
      ctx.ellipse(i, y, 1.5 + rnd() * 3.2, 1 + rnd() * 1.6, 0, 0, Math.PI * 2);
      ctx.fill();
    }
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
  ctx.moveTo(0, S[0]!);
  for (let i = step; i <= cw; i += step) ctx.lineTo(i, S[i]!);
  ctx.lineTo(cw, ch);
  ctx.lineTo(0, ch);
  ctx.closePath();
  ctx.clip();

  const grad = ctx.createLinearGradient(0, minS, 0, ch);
  art.strata.forEach((c, k) => grad.addColorStop((k / art.strata.length) * 0.85, c));
  grad.addColorStop(1, art.deep);
  ctx.fillStyle = grad;
  ctx.fillRect(0, minS - 4, cw, ch - minS + 4);

  for (let k = 0; k < 10; k += 1) {
    const base = minS + ((k + 1) * (ch - minS)) / 11;
    ctx.beginPath();
    for (let i = 0; i <= cw; i += step) {
      const y = base + (S[i]! - minS) * (0.62 - k * 0.055) + 7 * Math.sin(i / 85 + k * 1.7) + 3 * Math.sin(i / 23 + k);
      if (i === 0) ctx.moveTo(i, y);
      else ctx.lineTo(i, y);
    }
    ctx.strokeStyle = k % 2 ? `rgba(255,225,180,${0.16 * soft})` : `rgba(20,8,0,${0.24 * soft})`;
    ctx.lineWidth = 3 + (k % 3) * 1.5;
    ctx.stroke();
  }
  for (let n = 0; n < 2600; n += 1) {
    ctx.fillStyle = rnd() < 0.5 ? art.speck[0] : art.speck[1];
    ctx.globalAlpha = 0.1 + rnd() * 0.22;
    ctx.fillRect(rnd() * cw, minS + rnd() * (ch - minS), 1 + rnd() * 2.5, 1 + rnd() * 2);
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
}
