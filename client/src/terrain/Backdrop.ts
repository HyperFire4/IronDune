import * as THREE from 'three';
import { WORLD } from '@irondune/shared';
import { smoothstep } from '../game/noise';
import type { Quality } from '../game/quality';
import { GROUND_BACK, type Ground } from './Ground';
import type { MapArt } from './mapArt';

const X0 = -12000;
const X1 = WORLD.width + 12000;
const ROWS = [GROUND_BACK + 40, -1700, -1950, -2250, -2600, -3000, -3450, -3950, -4500, -5100, -5800, -6600, -7500, -8600, -10000, -12000, -15000, -19000];

/**
 * The land beyond the battlefield, out to the horizon: dunes, snowy peaks or red mesas.
 * Faceted (flat shaded) for a clean stylised look; fog fades it into the sky.
 */
export function makeBackdrop(ground: Ground, art: MapArt, quality: Quality): THREE.Mesh {
  const step = quality.level === 'high' ? 70 : 140;
  const cols = Math.floor((X1 - X0) / step) + 1;
  const rows = ROWS.length;
  const pos = new Float32Array(cols * rows * 3);
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const x = X0 + c * step;
      const z = ROWS[r]!;
      const i = (r * cols + c) * 3;
      pos[i] = x;
      pos[i + 1] = ground.backdropHeight(x, z) - (r === 0 ? 6 : 0);
      pos[i + 2] = z;
    }
  }
  const idx: number[] = [];
  for (let r = 0; r < rows - 1; r += 1) {
    for (let c = 0; c < cols - 1; c += 1) {
      const a = r * cols + c;
      idx.push(a, a + 1, a + cols + 1, a, a + cols + 1, a + cols);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setIndex(idx);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.computeVertexNormals();

  const near = new THREE.Color(art.backdrop.near);
  const far = new THREE.Color(art.backdrop.far);
  const flat = new THREE.Color(art.ground.far);
  const cap = new THREE.Color(art.backdrop.cap ?? art.backdrop.near);
  const band = new THREE.Color(art.strata[3] ?? art.backdrop.near);
  const normal = geo.getAttribute('normal') as THREE.BufferAttribute;
  const colors = new Float32Array(cols * rows * 3);
  const out = new THREE.Color();
  const H = art.backdrop.height;
  const base = -ground.averageSurface;
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const i = r * cols + c;
      const y = (pos[i * 3 + 1]! - base) / H;
      const ny = normal.getY(i);
      out.copy(flat).lerp(near, smoothstep(0.04, 0.3, y));
      out.lerp(far, smoothstep(-2000, -9000, ROWS[r]!) * 0.6);
      if (art.backdrop.style === 'mesas') {
        // Layered cliff walls on steep sides.
        const layer = Math.sin(pos[i * 3 + 1]! / 26) > 0.4 ? 1 : 0;
        out.lerp(band, (1 - smoothstep(0.5, 0.8, ny)) * layer * 0.5);
      }
      if (art.backdrop.cap) out.lerp(cap, smoothstep(0.5, 0.68, y) * smoothstep(0.45, 0.8, ny));
      out.multiplyScalar(0.92 + ((c * 7919 + r * 104729) % 97) / 97 * 0.12);
      colors[i * 3] = out.r;
      colors[i * 3 + 1] = out.g;
      colors[i * 3 + 2] = out.b;
    }
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    flatShading: art.backdrop.style !== 'dunes' && art.backdrop.style !== 'jungle',
    roughness: 1,
    metalness: 0,
  });
  return new THREE.Mesh(geo, mat);
}
