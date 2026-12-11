import * as THREE from 'three';
import { MAPS, WORLD } from '@irondune/shared';
import { mulberry32 } from '../game/rng';
import { WALK_OFFSET } from '../game/space';
import { jitter, merged, part } from '../render/geometry';
import type { SceneryApi } from './landmarks11';
import type { Landmark } from './mapArt';

/**
 * v2.0 Lava Lake set pieces: a burning sky, black cliffs with lava pouring down them, a dark
 * fortress with glowing forges on a crag, obsidian spires standing in the lake, a broken stone
 * bridge and the bones of a giant beast half sunk in the lava. (The lake itself, its geysers and
 * bubbles belong to the lava, see lava.ts, because they rise with it.)
 */
const CX = WORLD.width / 2;
const up = (yDown: number) => -(yDown - WALK_OFFSET);
/** Where the lava starts (three.js y). Things standing in the lake reach well below it. */
const LAVA_UP = up(MAPS.lavalake.rules.lava?.startY ?? 700);
const rockMat = (fog = true) => new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9, metalness: 0, fog });
const glassMat = () => new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.22, metalness: 0.35 });

/** Molten rock pouring down: bright streaks that scroll downward, cooler at the edges. */
function fallMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float vnoise(vec2 p) {
        vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
      }
      void main() {
        vec2 q = vec2(vUv.x * 6.0, vUv.y * 3.0 + uTime * 0.9);
        float n = vnoise(q) * 0.6 + vnoise(q * 2.3) * 0.4;
        float edge = smoothstep(0.0, 0.25, vUv.x) * smoothstep(1.0, 0.75, vUv.x);
        vec3 hot = mix(vec3(1.0, 0.35, 0.05), vec3(1.0, 0.85, 0.4), smoothstep(0.45, 0.8, n));
        vec3 col = mix(vec3(0.2, 0.05, 0.02), hot * 2.0, edge * (0.55 + n * 0.6));
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
    side: THREE.DoubleSide,
  });
}

export function buildLava(kind: Landmark, s: SceneryApi, hi: boolean): void {
  const rnd = mulberry32(kind.length * 7333 + 9);
  const base = -s.groundRef.averageSurface;
  switch (kind) {
    case 'emberSky': {
      // The whole horizon glows red from the lava, with a dark pall of smoke above.
      for (const [x, size, o] of [[-6000, 14000, 0.22], [CX, 18000, 0.26], [11000, 15000, 0.2]] as const) {
        s.glowSprite(x, base + 200, -22000, size, '#ff4a12', o);
      }
      for (const [x, z] of [[-2200, -14000], [3800, -16000], [9400, -13000]] as const) {
        s.chimneySmoke(x, base + 900, z, '#2a1a18', 1300);
      }
      break;
    }
    case 'lavaFalls': {
      // Tall black cliffs with lava pouring down their faces into the lake.
      const mat = fallMaterial();
      const spots: [number, number, number][] = [[-1600, -3600, 1.1], [1500, -4800, 1.3], [4700, -3900, 1.0], [7600, -5200, 1.25]];
      const rock: THREE.BufferGeometry[] = [];
      for (const [x, z, k] of spots) {
        const h = 900 * k;
        const yb = LAVA_UP - 260;
        rock.push(jitter(part(new THREE.CylinderGeometry(320 * k, 520 * k, h + 260, 7, 4), '#1e1716', { x, y: yb + (h + 260) / 2, z }), 50 * k, x));
        rock.push(jitter(part(new THREE.DodecahedronGeometry(260 * k, 1), '#2a201e', { x: x + 260 * k, y: yb + h * 0.55, z: z + 60, sy: 1.6 }), 30 * k, x + 1));
        const fall = new THREE.Mesh(new THREE.PlaneGeometry(120 * k, h + 40), mat);
        fall.position.set(x - 40 * k, yb + 260 + h / 2 - 40, z + 330 * k);
        fall.rotation.x = -0.08;
        s.group.add(fall);
        s.glowSprite(x - 40 * k, LAVA_UP + 10, z + 360 * k, 520 * k, '#ff6a1a', 0.3);
        s.glowSprite(x - 40 * k, yb + h + 230, z + 340 * k, 160 * k, '#ffb040', 0.25);
        s.chimneySmoke(x - 40 * k, LAVA_UP + 20, z + 380 * k, '#6a5a58', 160 * k);
      }
      s.group.add(new THREE.Mesh(merged(rock, true), rockMat()));
      s.movers.push((t) => {
        mat.uniforms.uTime!.value = t;
      });
      break;
    }
    case 'obsidianSpires': {
      // Glassy black spires standing in the lake, lit orange from below.
      const g: THREE.BufferGeometry[] = [];
      const n = hi ? 18 : 11;
      for (let i = 0; i < n; i += 1) {
        const x = -1800 + rnd() * (WORLD.width + 3600);
        const z = -1700 - rnd() * 3400;
        const h = 260 + rnd() * 760;
        const r = 50 + rnd() * 90;
        const y = LAVA_UP - 120;
        g.push(jitter(part(new THREE.ConeGeometry(r, h, 5, 3), rnd() < 0.5 ? '#141218' : '#201a26', { x, y: y + h / 2, z, rz: (rnd() - 0.5) * 0.25 }), r * 0.12, i));
        if (rnd() < 0.6) g.push(jitter(part(new THREE.ConeGeometry(r * 0.55, h * 0.5, 5, 2), '#1a1620', { x: x + r * 0.9, y: y + h * 0.25, z: z + 10, rz: -0.35 }), r * 0.08, i + 50));
        if (i % 3 === 0) s.glowSprite(x, LAVA_UP + 10, z + 20, r * 5, '#ff5a14', 0.35);
      }
      s.group.add(new THREE.Mesh(merged(g, true), glassMat()));
      break;
    }
    case 'forgeFortress': {
      // A dark fortress on a crag: walls and spiked towers, forges glowing in every window.
      const x0 = CX - 3100;
      const z0 = -5200;
      const yb = LAVA_UP - 200;
      const rock: THREE.BufferGeometry[] = [jitter(part(new THREE.CylinderGeometry(700, 1200, 1100, 9, 4), '#1c1514', { y: 550 }), 70, 7)];
      const top = 1100;
      const keep: THREE.BufferGeometry[] = [];
      const lit: THREE.BufferGeometry[] = [];
      keep.push(part(new THREE.BoxGeometry(900, 260, 500), '#2a2426', { y: top + 130 }));
      for (let k = -4; k <= 4; k += 1) keep.push(part(new THREE.BoxGeometry(60, 60, 520), '#2e282a', { x: k * 110, y: top + 290 }));
      const tower = (x: number, z: number, r: number, h: number) => {
        keep.push(part(new THREE.CylinderGeometry(r, r * 1.15, h, 8), '#26201f', { x, y: top + h / 2, z }));
        keep.push(part(new THREE.ConeGeometry(r * 1.35, h * 0.55, 8), '#151213', { x, y: top + h + h * 0.27, z }));
        for (let w = 0; w < 4; w += 1) lit.push(part(new THREE.BoxGeometry(r * 0.3, r * 0.5, 6), '#ff8a2a', { x, y: top + h * (0.3 + w * 0.17), z: z + r * 1.05 }));
        // Spikes round the roof edge.
        for (let k = 0; k < 6; k += 1) {
          const a = (k / 6) * Math.PI * 2;
          keep.push(part(new THREE.ConeGeometry(r * 0.12, r * 0.6, 4), '#151213', { x: x + Math.cos(a) * r * 1.2, y: top + h + r * 0.2, z: z + Math.sin(a) * r * 1.2, rx: Math.sin(a) * 0.6, rz: -Math.cos(a) * 0.6 }));
        }
      };
      tower(-470, 120, 120, 700);
      tower(470, 120, 120, 640);
      tower(-120, -180, 160, 1050);
      tower(300, -220, 100, 820);
      // The great forge doors.
      lit.push(part(new THREE.BoxGeometry(180, 200, 6), '#ffb04a', { y: top + 100, z: 252 }));
      for (let w = -3; w <= 3; w += 1) if (w) lit.push(part(new THREE.BoxGeometry(40, 60, 6), '#ff7a1e', { x: w * 110, y: top + 160, z: 252 }));
      const rockMesh = new THREE.Mesh(merged(rock, true), rockMat());
      const keepMesh = new THREE.Mesh(merged(keep, true), rockMat());
      const litMesh = new THREE.Mesh(merged(lit), new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }));
      for (const m of [rockMesh, keepMesh, litMesh]) {
        m.position.set(x0, yb, z0);
        s.group.add(m);
      }
      s.chimneySmoke(x0 - 120, yb + top + 1700, z0 - 180, '#1e1414', 420);
      s.glowSprite(x0 - 120, yb + top + 1650, z0 - 170, 700, '#ff6a1a', 0.35);
      s.glowSprite(x0, yb + top + 100, z0 + 300, 900, '#ff8a2a', 0.3);
      s.beacon(x0 - 120, yb + top + 1640, z0 - 150, '#ff3a1a');
      break;
    }
    case 'brokenBridge': {
      // An ancient stone bridge out over the lake, its middle arch long since fallen in.
      const g: THREE.BufferGeometry[] = [];
      const z = -2100;
      const deck = LAVA_UP + 260;
      const piers = [-1900, -1450, -1000, -300, 150];
      for (const [i, px] of piers.entries()) {
        const x = CX + px;
        g.push(jitter(part(new THREE.BoxGeometry(90, 560, 140), '#3a302c', { x, y: deck - 280 + 10, z }), 6, i));
        if (i < piers.length - 1 && i !== 2) {
          const nx = CX + piers[i + 1]!;
          const span = nx - x;
          g.push(part(new THREE.BoxGeometry(span, 46, 150), '#4a3e38', { x: x + span / 2, y: deck + 20, z }));
          g.push(part(new THREE.CylinderGeometry(span / 2 - 40, span / 2 - 40, 140, 16, 1, true, -Math.PI / 2, Math.PI), '#3a302c', { x: x + span / 2, y: deck - 10, z, rx: Math.PI / 2 }));
          for (let k = 0; k < 5; k += 1) g.push(part(new THREE.BoxGeometry(20, 40, 20), '#4a3e38', { x: x + (k + 0.5) * (span / 5), y: deck + 63, z: z + 70 }));
        }
      }
      // Broken stubs reaching out over the gap, and a block fallen in the lava.
      g.push(part(new THREE.BoxGeometry(190, 46, 150), '#4a3e38', { x: CX - 1000 + 95, y: deck + 20, z, rz: -0.12 }));
      g.push(part(new THREE.BoxGeometry(150, 46, 150), '#4a3e38', { x: CX - 300 - 75, y: deck + 14, z, rz: 0.15 }));
      g.push(jitter(part(new THREE.BoxGeometry(160, 90, 150), '#3a302c', { x: CX - 650, y: LAVA_UP + 10, z: z + 40, rz: 0.5 }), 8, 9));
      s.group.add(new THREE.Mesh(merged(g, true), rockMat()));
      // Lanterns of hellfire on the piers.
      for (const px of [-1900, -1450, 150]) s.glowSprite(CX + px, deck + 72, z + 80, 70, '#ff9a3a', 0.55);
      break;
    }
    case 'dragonBones': {
      // The skeleton of some giant beast, half sunk in the lava: a horned skull and great ribs.
      const g: THREE.BufferGeometry[] = [];
      const bone = '#d8ccb0';
      const x0 = CX + 1750;
      const z0 = -2700;
      const y0 = LAVA_UP - 30;
      for (let k = 0; k < 7; k += 1) {
        const r = 260 - Math.abs(k - 2.5) * 30;
        g.push(part(new THREE.TorusGeometry(r, 16, 6, 16, Math.PI * 0.85), bone, { x: x0 - k * 120, y: y0, z: z0, ry: Math.PI / 2, rz: 0.15 }));
        g.push(part(new THREE.BoxGeometry(46, 40, 50), '#c8bca0', { x: x0 - k * 120, y: y0 + r + 10, z: z0 }));
      }
      // Skull, jaw and horns.
      const sx = x0 + 330;
      g.push(jitter(part(new THREE.SphereGeometry(150, 10, 8), bone, { x: sx, y: y0 + 160, z: z0, sx: 1.6, sy: 0.9 }), 10, 1));
      g.push(jitter(part(new THREE.BoxGeometry(260, 50, 150), '#c8bca0', { x: sx + 160, y: y0 + 40, z: z0, rz: -0.35 }), 6, 2));
      g.push(part(new THREE.SphereGeometry(36, 8, 6), '#1a0e0a', { x: sx + 80, y: y0 + 200, z: z0 + 110 }));
      for (const dz of [-1, 1]) g.push(part(new THREE.ConeGeometry(36, 360, 7), '#bfb296', { x: sx - 120, y: y0 + 330, z: z0 + dz * 80, rz: 0.9, rx: dz * 0.3 }));
      for (let k = 0; k < 6; k += 1) g.push(part(new THREE.ConeGeometry(12, 60, 5), '#f0e8d4', { x: sx + 120 + k * 32, y: y0 + 80, z: z0 + 70, rz: Math.PI }));
      s.group.add(new THREE.Mesh(merged(g, true), rockMat()));
      s.glowSprite(sx + 80, y0 + 200, z0 + 160, 120, '#ff3a10', 0.8);
      break;
    }
  }
}
