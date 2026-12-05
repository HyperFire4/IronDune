import * as THREE from 'three';
import { mulberry32 } from '../game/rng';
import { canvasTexture } from './textures';

/**
 * v1.5 City Rooftops: night-time building faces. Two textures that tile together: the wall with
 * its windows (dark, a few lit warm or cool), and the same windows alone, glowing, for the
 * emissive map, so lit windows shine at night and fade into the haze far away.
 * One tile is CELLS x CELLS windows; `cell` world units per window when mapped with boxUV.
 */
const CELLS = 8;
const PX = 64;

export interface WindowSet {
  map: THREE.CanvasTexture;
  glow: THREE.CanvasTexture;
}

const cache = new Map<string, WindowSet>();

/**
 * `wall` is the facade colour, `lit` how many windows are on (0..1). Cached by its arguments, so
 * every building of a kind shares one pair of textures.
 */
export function windowTextures(wall: string, lit: number, seed = 1): WindowSet {
  const key = `${wall}:${lit}:${seed}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const W = CELLS * PX;
  const on: (string | null)[] = [];
  const rnd = mulberry32(seed * 977 + 13);
  for (let i = 0; i < CELLS * CELLS; i += 1) {
    const r = rnd();
    on.push(r < lit * 0.75 ? (rnd() < 0.8 ? '#ffd58a' : '#fff2cf') : r < lit ? '#9fd8ff' : null);
  }
  const map = canvasTexture(W, W, (c) => {
    c.fillStyle = wall;
    c.fillRect(0, 0, W, W);
    // Grime and panel seams.
    const g = mulberry32(seed + 5);
    for (let i = 0; i < 400; i += 1) {
      c.fillStyle = `rgba(${g() < 0.5 ? '0,0,0' : '255,255,255'},${0.03 + g() * 0.05})`;
      c.fillRect(g() * W, g() * W, 4 + g() * 30, 2 + g() * 10);
    }
    for (let y = 0; y < CELLS; y += 1) {
      c.fillStyle = 'rgba(0,0,0,0.25)';
      c.fillRect(0, y * PX + PX - 5, W, 5);
      for (let x = 0; x < CELLS; x += 1) {
        const lamp = on[y * CELLS + x];
        c.fillStyle = lamp ?? (g() < 0.5 ? '#151a26' : '#1d2433');
        c.fillRect(x * PX + 12, y * PX + 12, PX - 24, PX - 22);
        if (lamp) {
          // A blind half down, or a silhouette, now and then.
          if (g() < 0.3) {
            c.fillStyle = 'rgba(60,40,20,0.45)';
            c.fillRect(x * PX + 12, y * PX + 12, PX - 24, (PX - 22) * (0.2 + g() * 0.4));
          }
        } else {
          c.fillStyle = 'rgba(120,150,200,0.12)';
          c.fillRect(x * PX + 14, y * PX + 14, (PX - 28) * 0.4, PX - 26);
        }
        c.fillStyle = 'rgba(0,0,0,0.35)';
        c.fillRect(x * PX + 10, y * PX + PX - 12, PX - 20, 3);
      }
    }
  });
  const glow = canvasTexture(W, W, (c) => {
    c.fillStyle = '#000';
    c.fillRect(0, 0, W, W);
    for (let y = 0; y < CELLS; y += 1) {
      for (let x = 0; x < CELLS; x += 1) {
        const lamp = on[y * CELLS + x];
        if (!lamp) continue;
        c.fillStyle = lamp;
        c.fillRect(x * PX + 12, y * PX + 12, PX - 24, PX - 22);
      }
    }
  });
  for (const t of [map, glow]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
  }
  const set = { map, glow };
  cache.set(key, set);
  return set;
}

/**
 * A box whose texture coordinates are in world units / `cell` windows, so windows keep their size
 * whatever the box size. Roof and floor map to one corner of the tile (plain wall). `ou, ov`
 * shift the pattern, so neighbours do not look identical.
 */
export function boxUV(w: number, h: number, d: number, cell: number, ou = 0, ov = 0): THREE.BoxGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  const k = 1 / (cell * CELLS);
  // Faces in order: +x, -x, +y, -y, +z, -z; four corners each.
  const sizes: [number, number][] = [[d, h], [d, h], [0, 0], [0, 0], [w, h], [w, h]];
  for (let f = 0; f < 6; f += 1) {
    const [su, sv] = sizes[f]!;
    for (let i = 0; i < 4; i += 1) {
      const j = f * 4 + i;
      if (su === 0) {
        uv.setXY(j, 0.001, 0.001);
      } else {
        uv.setXY(j, uv.getX(j) * su * k + ou, uv.getY(j) * sv * k + ov);
      }
    }
  }
  return g;
}

/** A neon sign: glowing text on a dark board, as a texture. */
export function neonTexture(text: string, color: string, w = 512, h = 160): THREE.CanvasTexture {
  return canvasTexture(w, h, (c) => {
    c.fillStyle = 'rgba(10,8,20,0.85)';
    c.fillRect(0, 0, w, h);
    c.strokeStyle = color;
    c.lineWidth = 6;
    c.shadowColor = color;
    c.shadowBlur = 24;
    c.strokeRect(10, 10, w - 20, h - 20);
    c.font = `900 ${Math.round(h * 0.55)}px system-ui, sans-serif`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = '#ffffff';
    c.fillText(text, w / 2, h / 2 + 4);
    c.shadowBlur = 40;
    c.fillStyle = color;
    c.globalAlpha = 0.85;
    c.fillText(text, w / 2, h / 2 + 4);
  });
}
