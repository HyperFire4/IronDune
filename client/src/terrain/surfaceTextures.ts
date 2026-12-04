import * as THREE from 'three';
import { mix, shade } from '../game/colors';
import { Noise2D } from '../game/noise';
import { mulberry32 } from '../game/rng';
import { canvasTexture, normalMapFromHeights } from '../render/textures';
import type { MapArt } from './mapArt';

const SIZE = 256;

/**
 * Seamless detail for the ground's top: a light/dark pattern (multiplied over the ground colour)
 * and a matching bump (normal) map. Ripples for sand, glints for snow, pebbles for rock.
 */
export function groundDetail(art: MapArt, withNormals: boolean): { map: THREE.Texture; normalMap: THREE.Texture | null } {
  const n = new Noise2D(77);
  const rnd = mulberry32(5);
  const h = new Float32Array(SIZE * SIZE);
  const kind = art.ground.detail;
  for (let y = 0; y < SIZE; y += 1) {
    for (let x = 0; x < SIZE; x += 1) {
      const u = x / SIZE;
      const v = y / SIZE;
      let val = n.fbm(u * 8, v * 8, 4, 8) * 0.6;
      if (kind === 'ripple') {
        // Wind ripples: wavy lines running along the battlefield.
        val += Math.sin((v * 14 + n.fbm(u * 4, v * 4, 3, 4) * 1.6) * Math.PI * 2) * 0.32;
      }
      h[y * SIZE + x] = val;
    }
  }
  if (kind === 'pebble') {
    for (let k = 0; k < 520; k += 1) {
      const cx = rnd() * SIZE;
      const cy = rnd() * SIZE;
      const r = 1.5 + rnd() * 4.5;
      for (let y = -6; y <= 6; y += 1) {
        for (let x = -6; x <= 6; x += 1) {
          const d = Math.hypot(x, y) / r;
          if (d >= 1) continue;
          const i = (((Math.round(cy) + y + SIZE) % SIZE) * SIZE) + ((Math.round(cx) + x + SIZE) % SIZE);
          h[i] = Math.max(h[i]!, 0.5 * Math.sqrt(1 - d * d));
        }
      }
    }
  }
  const map = canvasTexture(SIZE, SIZE, (c) => {
    const img = c.createImageData(SIZE, SIZE);
    for (let i = 0; i < SIZE * SIZE; i += 1) {
      let g = 0.86 + h[i]! * 0.16;
      if (kind === 'sparkle' && rnd() < 0.004) g = 1;
      if (kind === 'sparkle') g = 0.92 + h[i]! * 0.07;
      const b = Math.round(Math.min(1, Math.max(0, g)) * 255);
      img.data[i * 4] = b;
      img.data[i * 4 + 1] = b;
      img.data[i * 4 + 2] = Math.min(255, b + (kind === 'sparkle' ? 6 : 0));
      img.data[i * 4 + 3] = 255;
    }
    c.putImageData(img, 0, 0);
  });
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  const normalMap = withNormals ? normalMapFromHeights(h, SIZE, kind === 'ripple' ? 2.2 : kind === 'pebble' ? 3 : 1.4) : null;
  return { map, normalMap };
}

/**
 * The cut face: layered rock, wavy bands, specks and cracks. Repeats sideways.
 * Bands are painted top to bottom in `art.strata` order, then fade into `art.deep`.
 */
export function strataTexture(art: MapArt, withNormals: boolean): { map: THREE.Texture; normalMap: THREE.Texture | null } {
  const W = 512;
  const H = 512;
  const n = new Noise2D(31);
  const rnd = mulberry32(17);
  const heights = new Float32Array(W * H);
  const map = canvasTexture(W, H, (c) => {
    const img = c.createImageData(W, H);
    const bands = art.strata.length;
    const rgb = (hex: string) => {
      const col = new THREE.Color(hex);
      return [col.r, col.g, col.b] as const;
    };
    const cols = art.strata.map((s) => rgb(s));
    for (let y = 0; y < H; y += 1) {
      for (let x = 0; x < W; x += 1) {
        const u = x / W;
        const wob = n.fbm(u * 6, y / 90, 3, 6) * 0.05 + Math.sin(u * Math.PI * 2 * 2 + y / 60) * 0.008;
        const t = Math.min(0.9999, Math.max(0, y / H + wob));
        const bi = Math.floor(t * bands);
        const frac = t * bands - bi;
        const a = cols[bi]!;
        const b = cols[Math.min(bands - 1, bi + 1)]!;
        const k = frac > 0.86 ? (frac - 0.86) / 0.14 : 0;
        const grain = n.fbm(u * 64, y / 8, 3, 64) * 0.16 + (rnd() - 0.5) * 0.06;
        // a thin dark seam between layers
        const seam = frac < 0.05 ? 0.78 : 1;
        const i = y * W + x;
        heights[i] = grain + (frac < 0.05 ? -0.25 : 0) + (1 - frac) * 0.12;
        for (let ch = 0; ch < 3; ch += 1) {
          const v = (a[ch]! + (b[ch]! - a[ch]!) * k) * (1 + grain) * seam;
          img.data[i * 4 + ch] = Math.round(Math.min(1, Math.max(0, v)) ** (1 / 2.2) * 255);
        }
        img.data[i * 4 + 3] = 255;
      }
    }
    c.putImageData(img, 0, 0);
    // Embedded stones
    for (let k = 0; k < 140; k += 1) {
      const x = rnd() * W;
      const y = rnd() * H;
      const r = 2 + rnd() * 6;
      c.fillStyle = rnd() < 0.5 ? shade(art.strata[2]!, -0.35) : mix(art.strata[0]!, '#ffffff', 0.15);
      c.globalAlpha = 0.55;
      c.beginPath();
      c.ellipse(x, y, r, r * 0.7, rnd() * 3, 0, Math.PI * 2);
      c.fill();
      for (let yy = -8; yy <= 8; yy += 1) {
        for (let xx = -8; xx <= 8; xx += 1) {
          const d = Math.hypot(xx, yy / 0.7) / r;
          if (d < 1) heights[((Math.round(y) + yy + H) % H) * W + ((Math.round(x) + xx + W) % W)] += 0.3 * Math.sqrt(1 - d * d);
        }
      }
    }
    c.globalAlpha = 1;
  });
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  const normalMap = withNormals ? normalMapFromHeights(heights, W, 2.4) : null;
  return { map, normalMap };
}
