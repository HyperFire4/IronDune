import Phaser from 'phaser';
import { makeTexture } from '../entities/tankTextures';
import { mix } from '../game/colors';
import { mulberry32 } from '../game/rng';
import type { MapArt, RidgeLayer } from './mapArt';

export const RIDGE_TEX = 1024;

/** Seamlessly repeating mountain/dune/mesa silhouette. Uses whole-number harmonics so the edges match. */
export function makeRidgeTexture(scene: Phaser.Scene, key: string, layer: RidgeLayer, sky: MapArt['sky'], seed: number): void {
  const rnd = mulberry32(seed);
  const p1 = rnd() * 6.28, p2 = rnd() * 6.28, p3 = rnd() * 6.28;
  const base = 250;
  const yAt = (x: number): number => {
    const u = (x / RIDGE_TEX) * Math.PI * 2;
    switch (layer.style) {
      case 'dune':
        return base + layer.amp * (30 * Math.sin(u + p1) + 15 * Math.sin(3 * u + p2) + 6 * Math.sin(7 * u + p3));
      case 'peak': {
        // Triangle waves give straight, jagged mountain flanks; a little noise breaks them up.
        const tri = (v: number) => Math.abs(((v % 1) + 1) % 1 - 0.5) * 2;
        const x1 = x / RIDGE_TEX;
        return base + layer.amp * (125 * tri(2 * x1 + p1 / 6.28) + 36 * tri(5 * x1 + p2 / 6.28) + 3 * Math.sin(19 * u + p3) - 40);
      }
      case 'mesa': {
        const t = Math.max(-1, Math.min(1, 5 * Math.sin(2 * u + p1)));
        return base + layer.amp * (58 * (1 - (t + 1) / 2) + 4 * Math.sin(9 * u + p2));
      }
    }
  };
  makeTexture(scene, key, RIDGE_TEX, RIDGE_TEX, (c) => {
    const haze = sky[2];
    const g = c.createLinearGradient(0, base - 120, 0, RIDGE_TEX);
    g.addColorStop(0, mix(layer.color, haze, 0.6 - layer.factor * 0.6));
    g.addColorStop(0.35, layer.color);
    g.addColorStop(1, mix(layer.color, '#000000', 0.35));
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(0, RIDGE_TEX);
    for (let x = 0; x <= RIDGE_TEX; x += 4) c.lineTo(x, yAt(x));
    c.lineTo(RIDGE_TEX, RIDGE_TEX);
    c.closePath();
    c.fill();
    // lit upper edge
    c.beginPath();
    for (let x = 0; x <= RIDGE_TEX; x += 4) (x === 0 ? c.moveTo(x, yAt(x)) : c.lineTo(x, yAt(x)));
    c.strokeStyle = layer.style === 'peak' ? 'rgba(255,255,255,0.55)' : 'rgba(255,225,170,0.35)';
    c.lineWidth = 2.5;
    c.stroke();
    if (layer.style === 'mesa') {
      c.strokeStyle = 'rgba(40,10,0,0.18)';
      c.lineWidth = 3;
      for (let k = 1; k < 8; k += 1) { c.beginPath(); c.moveTo(0, base + 30 * k); c.lineTo(RIDGE_TEX, base + 30 * k + (k % 2) * 6); c.stroke(); }
    }
  });
}

/** Dark shapes that pass in front of the action, anchored below the playable area. */
export function makeForegroundTextures(scene: Phaser.Scene, art: MapArt, seed: number): string[] {
  const rnd = mulberry32(seed);
  const keys: string[] = [];
  const rim = 'rgba(245,154,77,0.28)';
  for (let v = 0; v < 3; v += 1) {
    const key = `fg-${v}`;
    keys.push(key);
    makeTexture(scene, key, 190, 300, (c) => {
      c.fillStyle = art.fg.color;
      c.strokeStyle = rim;
      c.lineWidth = 1.6;
      if (art.fg.kind === 'cactus') {
        const rr = (x: number, y: number, w: number, h: number, r: number) => { c.beginPath(); c.roundRect(x, y, w, h, r); c.fill(); };
        const tx = 80 + rnd() * 20, th = 190 + rnd() * 80;
        rr(tx, 300 - th, 30, th + 20, 15);
        rr(tx - 38, 300 - th * 0.62, 18, 62 + rnd() * 20, 9); rr(tx - 38, 300 - th * 0.62, 50, 16, 8);
        rr(tx + 50, 300 - th * 0.75, 18, 60 + rnd() * 24, 9); rr(tx + 18, 300 - th * 0.75 + 44, 50, 16, 8);
        c.beginPath(); c.moveTo(tx + 4, 300 - th + 6); c.lineTo(tx + 4, 300); c.stroke();
      } else if (art.fg.kind === 'pine') {
        const cx = 95, tiers = 5 + Math.floor(rnd() * 2);
        c.fillRect(cx - 7, 230, 14, 80);
        for (let t = 0; t < tiers; t += 1) {
          const y = 255 - t * 40, w = 82 - t * 11;
          c.beginPath(); c.moveTo(cx, y - 58); c.lineTo(cx + w, y); c.lineTo(cx - w, y); c.closePath(); c.fill();
          c.beginPath(); c.moveTo(cx, y - 58); c.lineTo(cx - w, y); c.stroke();
        }
      } else {
        c.beginPath(); c.moveTo(10, 310);
        let x = 10;
        while (x < 180) { x += 18 + rnd() * 26; c.lineTo(Math.min(x, 180), 310 - (60 + rnd() * 220) * (1 - Math.abs(x - 95) / 140)); }
        c.lineTo(185, 310); c.closePath(); c.fill();
        c.beginPath(); c.moveTo(10, 310); c.lineTo(60, 120); c.stroke();
      }
    });
  }
  return keys;
}
