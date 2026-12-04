import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { jitter, merged as mergeParts, part } from '../render/geometry';
import { WORLD } from '@irondune/shared';
import { mulberry32 } from '../game/rng';
import { FRONT_Z, PLAY_HALF_DEPTH } from '../game/space';
import type { Quality } from '../game/quality';
import { GROUND_X0, GROUND_X1, type Ground } from './Ground';
import type { MapArt, PropKind } from './mapArt';

type Part = THREE.BufferGeometry;

function merged(parts: Part[]): THREE.BufferGeometry {
  const g = mergeParts(parts);
  g.computeVertexNormals();
  return g;
}

function build(kind: PropKind, art: MapArt): THREE.BufferGeometry {
  const rock = art.rock;
  switch (kind) {
    case 'cactus': {
      const green = '#5f8f47';
      const dark = '#4b7639';
      return merged([
        part(new THREE.CylinderGeometry(7, 8.5, 100, 9), green, { y: 50 }),
        part(new THREE.SphereGeometry(7, 9, 5, 0, Math.PI * 2, 0, Math.PI / 2), green, { y: 100 }),
        part(new THREE.CylinderGeometry(4.6, 4.6, 18, 7), dark, { x: -12, y: 44, rz: Math.PI / 2 }),
        part(new THREE.CylinderGeometry(4.6, 4.6, 30, 7), dark, { x: -21, y: 58 }),
        part(new THREE.SphereGeometry(4.6, 7, 4, 0, Math.PI * 2, 0, Math.PI / 2), dark, { x: -21, y: 73 }),
        part(new THREE.CylinderGeometry(4.2, 4.2, 16, 7), dark, { x: 11, y: 62, rz: Math.PI / 2 }),
        part(new THREE.CylinderGeometry(4.2, 4.2, 22, 7), dark, { x: 19, y: 72 }),
        part(new THREE.SphereGeometry(4.2, 7, 4, 0, Math.PI * 2, 0, Math.PI / 2), dark, { x: 19, y: 83 }),
      ]);
    }
    case 'shrub':
      return merged([
        jitter(part(new THREE.IcosahedronGeometry(11, 0), '#8f8a4c', { y: 6, sy: 0.65 }), 1.5, 1),
        jitter(part(new THREE.IcosahedronGeometry(8, 0), '#6f6b38', { x: 9, y: 5, z: 3, sy: 0.7 }), 1.2, 2),
        jitter(part(new THREE.IcosahedronGeometry(7, 0), '#a39a58', { x: -8, y: 4, z: -2, sy: 0.7 }), 1.2, 3),
      ]);
    case 'rock':
      return merged([jitter(part(new THREE.DodecahedronGeometry(14, 0), rock, { y: 5, sx: 1.4, sy: 0.75 }), 2.5, 4)]);
    case 'boulder':
      return merged([
        jitter(part(new THREE.DodecahedronGeometry(24, 1), rock, { y: 12, sx: 1.25, sy: 0.85 }), 3.5, 5),
        jitter(part(new THREE.DodecahedronGeometry(11, 0), rock, { x: 26, y: 3, z: 8, sy: 0.7 }), 2, 6),
      ]);
    case 'snowrock':
      return merged([
        jitter(part(new THREE.DodecahedronGeometry(16, 0), '#7c8a96', { y: 6, sx: 1.35, sy: 0.8 }), 2.5, 7),
        jitter(part(new THREE.DodecahedronGeometry(14, 0), '#f4f8fb', { y: 13, sx: 1.25, sy: 0.32 }), 1.5, 8),
      ]);
    case 'pine': {
      const needles = '#2f5d48';
      const snow = '#f2f7fa';
      const tiers = [
        { r: 34, h: 46, y: 42 },
        { r: 28, h: 40, y: 68 },
        { r: 21, h: 34, y: 92 },
        { r: 13, h: 28, y: 114 },
      ];
      return merged([
        part(new THREE.CylinderGeometry(3, 4.5, 34, 6), '#5a4030', { y: 17 }),
        ...tiers.flatMap((t) => [
          part(new THREE.ConeGeometry(t.r, t.h, 8), needles, { y: t.y }),
          part(new THREE.ConeGeometry(t.r * 0.72, t.h * 0.42, 8), snow, { y: t.y + t.h * 0.33 }),
        ]),
      ]);
    }
    case 'hoodoo': {
      const band = '#d58e5c';
      return merged([
        jitter(part(new THREE.CylinderGeometry(11, 17, 50, 7), rock, { y: 25 }), 1.5, 9),
        jitter(part(new THREE.CylinderGeometry(8, 11, 36, 7), band, { y: 68 }), 1.2, 10),
        jitter(part(new THREE.CylinderGeometry(7, 8, 22, 7), rock, { y: 95 }), 1, 11),
        jitter(part(new THREE.DodecahedronGeometry(17, 0), '#7d3f27', { y: 112, sy: 0.45 }), 2, 12),
      ]);
    }
    case 'deadtree': {
      const wood = '#7d6b5b';
      return merged([
        part(new THREE.CylinderGeometry(2.4, 4.6, 64, 6), wood, { y: 32, rz: 0.08 }),
        part(new THREE.CylinderGeometry(1.2, 2.2, 30, 5), wood, { x: 9, y: 52, rz: -0.9 }),
        part(new THREE.CylinderGeometry(1, 2, 24, 5), wood, { x: -8, y: 44, rz: 0.95, ry: 0.6 }),
        part(new THREE.CylinderGeometry(0.8, 1.6, 18, 5), wood, { x: 2, y: 70, z: 5, rx: 0.7 }),
      ]);
    }
  }
}

/** Small things that may sit just behind the battle line; tall ones stay further back so they never hide a tank. */
const SMALL: Record<PropKind, boolean> = {
  cactus: false, shrub: true, rock: true, pine: false, snowrock: true, hoodoo: false, boulder: false, deadtree: false,
};

/** Scatters the map's props around the battlefield. One instanced mesh (one draw call) per kind. */
export function makeProps(ground: Ground, art: MapArt, quality: Quality): THREE.Group {
  const group = new THREE.Group();
  const rnd = mulberry32(4242);
  const total = Math.round(300 * quality.propDensity);
  const weightSum = art.props.reduce((a, p) => a + p.weight, 0);
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9, metalness: 0 });
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const tint = new THREE.Color();
  for (const p of art.props) {
    const count = Math.round((total * p.weight) / weightSum);
    if (count < 1) continue;
    const mesh = new THREE.InstancedMesh(build(p.kind, art), mat, count);
    for (let i = 0; i < count; i += 1) {
      const small = SMALL[p.kind];
      const near = small ? 1 - rnd() ** 0.7 : rnd() ** 1.4;
      const z = small ? -PLAY_HALF_DEPTH - 22 - near * 420 : -260 - near * 1100;
      const x = GROUND_X0 + 150 + rnd() * (GROUND_X1 - GROUND_X0 - 300);
      const s = (small ? 0.55 + rnd() * 0.7 : 0.5 + rnd() * 0.45) * (1 + Math.max(0, -z - 500) / 1100);
      e.set((rnd() - 0.5) * 0.12, rnd() * Math.PI * 2, (rnd() - 0.5) * 0.12);
      q.setFromEuler(e);
      m.compose(new THREE.Vector3(x, ground.heightAt(x, z) - 2 * s, z), q, new THREE.Vector3(s, s * (0.85 + rnd() * 0.3), s));
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, tint.setScalar(0.85 + rnd() * 0.25));
    }
    mesh.castShadow = quality.shadows;
    mesh.receiveShadow = quality.shadows;
    group.add(mesh);
  }
  group.add(makeBoundary(ground));
  return group;
}

/** Striped posts with pennants at both edges of the playable area. */
function makeBoundary(ground: Ground): THREE.Group {
  const g = new THREE.Group();
  const stripes: Part[] = [];
  for (let k = 0; k < 6; k += 1) {
    stripes.push(part(new THREE.CylinderGeometry(2.6, 2.6, 11, 8), k % 2 ? '#1c1f22' : '#e8792b', { y: 5.5 + k * 11 }));
  }
  stripes.push(part(new THREE.SphereGeometry(3.6, 8, 6), '#f5c542', { y: 68 }));
  const post = mergeGeometries(stripes)!;
  const flag = new THREE.BufferGeometry();
  flag.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 64, 0, 0, 46, 0, 26, 55, 0]), 3));
  flag.computeVertexNormals();
  const postMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 });
  const flagMat = new THREE.MeshStandardMaterial({ color: '#e8792b', side: THREE.DoubleSide, roughness: 0.8, emissive: '#5a2408' });
  for (const x of [0, WORLD.width]) {
    for (const z of [-PLAY_HALF_DEPTH - 10, FRONT_Z - 6]) {
      const p = new THREE.Mesh(post, postMat);
      p.position.set(x, ground.heightAt(x, z) - 1, z);
      p.castShadow = true;
      const f = new THREE.Mesh(flag, flagMat);
      f.scale.x = x === 0 ? -1 : 1;
      p.add(f);
      g.add(p);
    }
  }
  return g;
}
