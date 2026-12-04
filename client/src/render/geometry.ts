import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export interface Place {
  x?: number; y?: number; z?: number;
  rx?: number; ry?: number; rz?: number;
  sx?: number; sy?: number; sz?: number;
}

/**
 * One coloured piece of a model, moved into place. Pieces are merged into one mesh per material,
 * with the colour stored on the vertices, so a whole model costs only a few draw calls.
 */
export function part(geo: THREE.BufferGeometry, color: string | THREE.Color, at: Place = {}): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (g !== geo) geo.dispose();
  g.deleteAttribute('uv');
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(at.x ?? 0, at.y ?? 0, at.z ?? 0),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(at.rx ?? 0, at.ry ?? 0, at.rz ?? 0)),
    new THREE.Vector3(at.sx ?? 1, at.sy ?? 1, at.sz ?? 1),
  );
  g.applyMatrix4(m);
  const c = color instanceof THREE.Color ? color : new THREE.Color(color);
  const n = g.getAttribute('position').count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i += 1) {
    arr[i * 3] = c.r;
    arr[i * 3 + 1] = c.g;
    arr[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
}

/** Moves every corner a little, the same way wherever it is shared, so rocks look chiselled but stay closed. */
export function jitter(g: THREE.BufferGeometry, amount: number, seed: number): THREE.BufferGeometry {
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i += 1) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const h = Math.sin(Math.round(x * 10) * 12.9898 + Math.round(y * 10) * 78.233 + Math.round(z * 10) * 37.719 + seed) * 43758.5453;
    const r = (h - Math.floor(h)) * 2 - 1;
    const h2 = Math.sin(r * 91.7 + seed) * 1531.3;
    const r2 = (h2 - Math.floor(h2)) * 2 - 1;
    p.setXYZ(i, x + r * amount, y + r2 * amount * 0.6, z + r * r2 * amount);
  }
  g.computeVertexNormals();
  return g;
}

/** Merges pieces made with `part` into one geometry. */
export function merged(parts: THREE.BufferGeometry[], smooth = false): THREE.BufferGeometry {
  const g = mergeGeometries(parts)!;
  for (const p of parts) p.dispose();
  if (smooth) g.computeVertexNormals();
  return g;
}
