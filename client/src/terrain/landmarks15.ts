import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { LAKE, WORLD, cityBlocks, coreX } from '@irondune/shared';
import { mulberry32 } from '../game/rng';
import { FRONT_Z, PLAY_HALF_DEPTH, WALK_OFFSET } from '../game/space';
import { boxUV, neonTexture, windowTextures } from '../render/cityTextures';
import { jitter, merged, part } from '../render/geometry';
import { canvasTexture } from '../render/textures';
import type { SceneryApi } from './landmarks11';
import type { Landmark, MapArt } from './mapArt';

/**
 * v1.5 background set pieces.
 * Arctic Base: the northern lights, the frozen lake, a glacier, icebergs locked in the sea ice,
 * two research stations with a radar dome, wind turbines, penguins and a parked snowcat.
 * City Rooftops: block after block of lit buildings, skyscrapers with blinking beacons, neon
 * signs, sweeping searchlights, a police helicopter, traffic in the streets, a big moon.
 */
const V15 = new Set<Landmark>([
  'aurora', 'frozenLake', 'glacier', 'icebergs', 'researchStation', 'radarDome', 'windTurbines', 'penguins', 'snowTrail',
  'cityBlocks', 'skyscrapers', 'neonSigns', 'searchlights', 'helicopter', 'traffic', 'nightMoon', 'cityGlow',
]);
export const isLandmark15 = (k: Landmark): boolean => V15.has(k);

const CX = WORLD.width / 2;
const up = (yDown: number) => -(yDown - WALK_OFFSET);
/** Arctic: the lake water, a little under the ice (server units, y down). */
export const ARCTIC_WATER_Y = 664;
/** City: street level (server units, y down). */
const STREET_Y = 770;

const flat = (fog = true) => new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9, metalness: 0, fog });
const glossy = () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.1, flatShading: true });

export function buildLandmark15(kind: Landmark, s: SceneryApi, art: MapArt, hi: boolean): void {
  const rnd = mulberry32(kind.length * 1231 + 17);
  switch (kind) {
    // ================================================================ Arctic Base
    case 'aurora': {
      // Curtains of green and violet light rippling high over the far mountains.
      const tex = canvasTexture(64, 256, (c) => {
        const g = c.createLinearGradient(0, 256, 0, 0);
        g.addColorStop(0, 'rgba(90,255,170,0)');
        g.addColorStop(0.08, 'rgba(90,255,170,0.95)');
        g.addColorStop(0.35, 'rgba(70,230,190,0.55)');
        g.addColorStop(0.7, 'rgba(150,90,255,0.3)');
        g.addColorStop(1, 'rgba(150,90,255,0)');
        c.fillStyle = g;
        c.fillRect(0, 0, 64, 256);
        // Vertical streaks, like rays in the curtain.
        for (let x = 0; x < 64; x += 2) {
          c.fillStyle = `rgba(255,255,255,${(Math.sin(x * 1.7) * 0.5 + 0.5) * 0.18})`;
          c.fillRect(x, 0, 1, 256);
        }
      });
      const bands: { geo: THREE.PlaneGeometry; base: Float32Array; phase: number; speed: number; mat: THREE.MeshBasicMaterial }[] = [];
      const seg = hi ? 90 : 48;
      for (let i = 0; i < 3; i += 1) {
        const geo = new THREE.PlaneGeometry(30000 - i * 5000, 3600 - i * 600, seg, 1);
        const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.55 - i * 0.12, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
        const m = new THREE.Mesh(geo, mat);
        m.position.set(CX - 2000 + i * 3500, up(-900) + 2600 + i * 700, -26000 + i * 2500);
        m.rotation.x = -0.25;
        m.renderOrder = -8.5;
        s.group.add(m);
        const p = geo.getAttribute('position') as THREE.BufferAttribute;
        bands.push({ geo, base: Float32Array.from(p.array as Float32Array), phase: i * 2.1, speed: 0.18 + i * 0.07, mat });
      }
      s.movers.push((t) => {
        for (const b of bands) {
          const p = b.geo.getAttribute('position') as THREE.BufferAttribute;
          for (let k = 0; k < p.count; k += 1) {
            const x = b.base[k * 3]!;
            const wave = Math.sin(x / 2600 + t * b.speed + b.phase) * 900 + Math.sin(x / 900 - t * b.speed * 1.7) * 260;
            p.setZ(k, b.base[k * 3 + 2]! + wave);
            p.setY(k, b.base[k * 3 + 1]! + Math.sin(x / 1700 + t * 0.3 + b.phase) * 160);
          }
          p.needsUpdate = true;
          b.mat.opacity = 0.42 + Math.sin(t * 0.35 + b.phase) * 0.14;
        }
      });
      // A soft green glow on the horizon under them.
      s.glowSprite(CX + 1200, up(-300), -24000, 18000, '#5dffb0', 0.12);
      break;
    }
    case 'frozenLake': {
      // The frozen lake behind the battle line, and its dark open water in front (where the ice
      // has been cut away by the diorama edge). Broken slabs show this same water.
      const cracks = canvasTexture(512, 512, (c) => {
        const g = c.createLinearGradient(0, 0, 512, 512);
        g.addColorStop(0, '#cfe9f6');
        g.addColorStop(1, '#a9d3ea');
        c.fillStyle = g;
        c.fillRect(0, 0, 512, 512);
        const r = mulberry32(55);
        for (let i = 0; i < 90; i += 1) {
          c.strokeStyle = `rgba(255,255,255,${0.25 + r() * 0.5})`;
          c.lineWidth = 1 + r() * 2;
          c.beginPath();
          let x = r() * 512;
          let y = r() * 512;
          c.moveTo(x, y);
          for (let k = 0; k < 6; k += 1) {
            x += (r() - 0.5) * 90;
            y += (r() - 0.5) * 90;
            c.lineTo(x, y);
          }
          c.stroke();
        }
        for (let i = 0; i < 40; i += 1) {
          c.fillStyle = `rgba(90,150,190,${0.08 + r() * 0.12})`;
          c.beginPath();
          c.ellipse(r() * 512, r() * 512, 20 + r() * 60, 8 + r() * 30, r() * 3, 0, Math.PI * 2);
          c.fill();
        }
      });
      cracks.wrapS = cracks.wrapT = THREE.RepeatWrapping;
      const w = LAKE[1] - LAKE[0];
      cracks.repeat.set(w / 600, 3);
      const iceMat = new THREE.MeshStandardMaterial({ map: cracks, color: '#cfe2ef', roughness: 0.55, metalness: 0, emissive: '#2a5874', emissiveIntensity: 0.25 });
      const lake = new THREE.Mesh(new THREE.PlaneGeometry(w + 30, 1900), iceMat);
      lake.rotation.x = -Math.PI / 2;
      lake.position.set((LAKE[0] + LAKE[1]) / 2, up(642) + 3, -PLAY_HALF_DEPTH - 32 - 950);
      lake.receiveShadow = true;
      s.group.add(lake);
      // Open water in front, with floes of broken ice drifting on it.
      const water = new THREE.MeshStandardMaterial({ color: '#1f4a6a', roughness: 0.42, metalness: 0.1, emissive: '#0a2236', transparent: true, opacity: 0.95 });
      const front = new THREE.Mesh(new THREE.PlaneGeometry(w + 40, 1400), water);
      front.rotation.x = -Math.PI / 2;
      front.position.set((LAKE[0] + LAKE[1]) / 2, up(ARCTIC_WATER_Y), FRONT_Z + 640 - 700 - 60);
      s.group.add(front);
      const floes: THREE.BufferGeometry[] = [];
      for (let i = 0; i < 26; i += 1) {
        const fx = LAKE[0] + 40 + rnd() * (w - 80);
        const fz = FRONT_Z + 40 + rnd() * 560;
        floes.push(jitter(part(new THREE.CylinderGeometry(14 + rnd() * 30, 18 + rnd() * 30, 8, 6), i % 3 ? '#e8f6fd' : '#c4e4f4', { x: fx, y: up(ARCTIC_WATER_Y) + 2, z: fz, ry: rnd() * 3 }), 4, i));
      }
      const floeMesh = new THREE.Mesh(merged(floes, true), flat());
      s.group.add(floeMesh);
      s.movers.push((t) => {
        water.emissiveIntensity = 0.85 + Math.sin(t * 0.8) * 0.15;
        floeMesh.position.y = Math.sin(t * 1.1) * 1.5;
        floeMesh.position.x = Math.sin(t * 0.13) * 12;
      });
      break;
    }
    case 'glacier': {
      // A huge glacier pouring out of the far mountains onto the sea ice, blue in its crevasses.
      const g: THREE.BufferGeometry[] = [];
      const x0 = -1400;
      const z0 = -7600;
      for (let k = 0; k < 8; k += 1) {
        const w = 2600 - k * 160;
        g.push(jitter(part(new THREE.BoxGeometry(w, 320 + k * 120, 900), k % 2 ? '#e9f4fb' : '#d4e8f4', { x: k * 40, y: 140 + k * 150, z: -k * 520 }), 50, k));
        // Crevasses: deep blue cuts across the face.
        for (let c = 0; c < 5; c += 1) g.push(part(new THREE.BoxGeometry(18, 220 + k * 60, 40), '#5aa7d4', { x: -w / 2 + 200 + c * (w - 400) / 4, y: 160 + k * 150, z: -k * 520 + 455 }));
      }
      // The ice cliff where it meets the sea.
      g.push(jitter(part(new THREE.BoxGeometry(2800, 420, 160), '#bfe0f2', { y: 180, z: 520 }), 40, 99));
      for (let c = 0; c < 14; c += 1) g.push(part(new THREE.BoxGeometry(30 + rnd() * 40, 380, 30), '#8cc6e6', { x: -1300 + c * 200, y: 170, z: 600 }));
      s.add(merged(g, true), x0, z0, { dy: -80, ry: 0.2 });
      // A second, smaller one off to the right.
      const g2: THREE.BufferGeometry[] = [];
      for (let k = 0; k < 6; k += 1) g2.push(jitter(part(new THREE.BoxGeometry(1800 - k * 180, 260 + k * 110, 700), k % 2 ? '#e4f1fa' : '#cfe4f1', { y: 110 + k * 130, z: -k * 420 }), 40, k + 20));
      g2.push(jitter(part(new THREE.BoxGeometry(1900, 320, 120), '#b6daee', { y: 140, z: 420 }), 30, 77));
      s.add(merged(g2, true), 6800, -8800, { dy: -60, ry: -0.35 });
      break;
    }
    case 'icebergs': {
      // Icebergs frozen into the sea ice, from close behind the bases out to the horizon.
      const g: THREE.BufferGeometry[] = [];
      const spots = hi ? 26 : 16;
      for (let i = 0; i < spots; i += 1) {
        const far = rnd();
        const z = -2300 - far * 11000;
        const x = -5000 + rnd() * (WORLD.width + 10000);
        if (Math.abs(x - CX) < 2600 && z > -3200) continue; // keep the view over the lake clear
        const size = 120 + rnd() * 260 + far * 500;
        const y = s.landY(x, z);
        const tall = rnd() < 0.35;
        const body = tall
          ? new THREE.CylinderGeometry(size * 0.35, size * 0.7, size * 1.6, 6, 3)
          : new THREE.DodecahedronGeometry(size, 1);
        g.push(jitter(part(body, rnd() < 0.5 ? '#eef8fd' : '#dbeef8', { x, y: y + (tall ? size * 0.6 : size * 0.25), z, sy: tall ? 1 : 0.55, ry: rnd() * 3 }), size * 0.16, i));
        g.push(jitter(part(new THREE.DodecahedronGeometry(size * 0.55, 0), '#9fd0ea', { x: x + size * 0.5, y: y + size * 0.1, z: z + size * 0.4, sy: 0.4 }), size * 0.1, i + 50));
      }
      const m = new THREE.Mesh(merged(g, true), new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.4, metalness: 0.05, emissive: '#1d4a66', emissiveIntensity: 0.18 }));
      s.group.add(m);
      break;
    }
    case 'researchStation': {
      // A polar research station behind each shore: modules on stilts, a walkway between them,
      // fuel tanks, a comms mast with a beacon, lit windows and steam from the generator.
      const build = (bx: number, bz: number, flip: number, big: boolean) => {
        const g: THREE.BufferGeometry[] = [];
        const mods = big ? [[-260, '#d9472f'], [-60, '#e8e2d4'], [150, '#d9472f'], [330, '#3d6fa8']] as const : [[-120, '#e0532f'], [80, '#e8e2d4'], [250, '#e0b02b']] as const;
        for (const [i, [mx, col]] of mods.entries()) {
          const w = 170;
          const h = 70 + (i % 2) * 20;
          for (const [lx, lz] of [[-70, -30], [70, -30], [-70, 30], [70, 30]] as const) g.push(part(new THREE.BoxGeometry(6, 40, 6), '#4a4f58', { x: mx + lx, y: 20, z: lz }));
          g.push(part(new THREE.BoxGeometry(w, h, 80), col, { x: mx, y: 40 + h / 2 }));
          g.push(part(new THREE.BoxGeometry(w + 6, 6, 86), '#f3f6f8', { x: mx, y: 40 + h + 3 })); // snow on the roof
          for (let k = 0; k < 4; k += 1) g.push(part(new THREE.BoxGeometry(18, 14, 2), '#ffd98a', { x: mx - 60 + k * 40, y: 40 + h * 0.6, z: 41 }));
          g.push(part(new THREE.BoxGeometry(w * 0.95, 4, 2), '#2b2f36', { x: mx, y: 40 + h * 0.2, z: 41 }));
        }
        // Covered walkway joining the modules.
        g.push(part(new THREE.BoxGeometry(mods.length * 200, 30, 40), '#b8bec6', { x: (mods[0]![0] + mods[mods.length - 1]![0]) / 2, y: 75, z: -50 }));
        // Fuel tanks.
        for (let k = 0; k < 3; k += 1) g.push(part(new THREE.CylinderGeometry(26, 26, 90, 12), k === 1 ? '#c9cdd2' : '#e8b52b', { x: -420 * flip + k * 60 * flip, y: 26, z: 60, rz: Math.PI / 2 }));
        // Comms mast.
        for (let k = 0; k < 12; k += 1) g.push(part(new THREE.BoxGeometry(14, 30, 14), k % 2 ? '#d0342c' : '#f2f2f2', { x: 470 * flip, y: 15 + k * 30 }));
        g.push(part(new THREE.CylinderGeometry(1.2, 1.2, 80, 4), '#333333', { x: 470 * flip, y: 400 }));
        // A flag.
        g.push(part(new THREE.CylinderGeometry(2, 2, 140, 6), '#cccccc', { x: -60, y: 70, z: 70 }));
        g.push(part(new THREE.BoxGeometry(50, 30, 1), '#2f6fd0', { x: -34, y: 125, z: 70 }));
        const m = s.add(merged(g, true), bx, bz, { ry: flip * 0.08, dy: -6 });
        m.castShadow = true;
        const gy = s.landY(bx, bz);
        s.beacon(bx + 470 * flip, gy + 445, bz, '#ff3b30');
        s.chimneySmoke(bx + 150, gy + 130, bz, '#e8eef4', 70);
        for (let k = 0; k < 3; k += 1) s.glowSprite(bx - 200 + k * 200, gy + 90, bz + 50, 120, '#ffcf7a', 0.35);
      };
      build(coreX(240), -880, -1, true);
      build(coreX(WORLD.coreWidth - 240), -940, 1, false);
      break;
    }
    case 'radarDome': {
      // A white geodesic radar dome on a tower behind the left base, and a dish that slowly turns behind the right.
      const x = coreX(-260);
      const z = -1500;
      const g: THREE.BufferGeometry[] = [
        part(new THREE.CylinderGeometry(110, 130, 160, 8), '#c7ccd2', { y: 80 }),
        part(new THREE.IcosahedronGeometry(150, 1), '#f4f7fa', { y: 250 }),
        part(new THREE.BoxGeometry(40, 70, 4), '#3a4048', { x: 0, y: 40, z: 129 }),
      ];
      s.add(merged(g, false), x, z, { dy: -10 });
      s.beacon(x, s.landY(x, z) + 410, z, '#ff3b30');
      const dx = coreX(WORLD.coreWidth + 280);
      const dz = -1600;
      s.add(merged([part(new THREE.CylinderGeometry(20, 34, 140, 8), '#c7ccd2', { y: 70 })], true), dx, dz);
      const dish = new THREE.Group();
      const bowl = new THREE.Mesh(
        merged([
          part(new THREE.SphereGeometry(110, 16, 8, 0, Math.PI * 2, 0, Math.PI / 3), '#eef2f6', { rx: Math.PI / 2 }),
          part(new THREE.CylinderGeometry(3, 3, 120, 6), '#555b63', { z: 60, rx: Math.PI / 2 }),
        ], true),
        flat(),
      );
      bowl.rotation.x = -0.6;
      dish.add(bowl);
      dish.position.set(dx, s.landY(dx, dz) + 170, dz);
      s.group.add(dish);
      s.movers.push((t) => {
        dish.rotation.y = Math.sin(t * 0.15) * 1.2;
      });
      break;
    }
    case 'windTurbines': {
      // Wind turbines on the far snowfield, blades turning.
      const towerGeo = merged([part(new THREE.CylinderGeometry(8, 16, 520, 8), '#eef1f4', { y: 260 }), part(new THREE.BoxGeometry(40, 26, 26), '#e4e8ec', { y: 524, z: 8 })], true);
      const bladeGeo = merged([0, 1, 2].map((k) => part(new THREE.BoxGeometry(14, 240, 3), '#f6f8fa', { y: 120, rz: 0 }).rotateZ((k * Math.PI * 2) / 3)), true);
      const rotors: THREE.Mesh[] = [];
      const spots = [[-2600, -4200], [-1900, -4700], [-1200, -4300], [7800, -4600], [8600, -5100]] as const;
      for (const [x, z] of spots) {
        s.add(towerGeo.clone(), x, z);
        const r = new THREE.Mesh(bladeGeo, flat());
        r.position.set(x, s.landY(x, z) + 524, z + 26);
        s.group.add(r);
        rotors.push(r);
      }
      s.movers.push((t) => rotors.forEach((r, i) => { r.rotation.z = t * (0.7 + i * 0.07) + i; }));
      break;
    }
    case 'penguins': {
      // A little colony of penguins out on the ice behind the lake, bobbing about.
      const body = merged([
        part(new THREE.SphereGeometry(8, 8, 6), '#1b1e24', { y: 12, sy: 1.5 }),
        part(new THREE.SphereGeometry(6.2, 8, 6), '#f4f4f2', { y: 11, z: 3.2, sy: 1.45 }),
        part(new THREE.SphereGeometry(5.5, 8, 6), '#1b1e24', { y: 26 }),
        part(new THREE.ConeGeometry(1.6, 5, 5), '#f0a020', { y: 26, z: 6, rx: Math.PI / 2 }),
        part(new THREE.BoxGeometry(5, 1.4, 6), '#f0a020', { x: -3, y: 0.7, z: 2 }),
        part(new THREE.BoxGeometry(5, 1.4, 6), '#f0a020', { x: 3, y: 0.7, z: 2 }),
      ], true);
      const mat = flat();
      const n = hi ? 16 : 9;
      const birds: { m: THREE.Mesh; p: number }[] = [];
      for (let i = 0; i < n; i += 1) {
        const x = CX + 380 + (rnd() - 0.5) * 300;
        const z = -380 - rnd() * 220;
        const m = new THREE.Mesh(body, mat);
        m.position.set(x, up(642) + 3, z);
        m.rotation.y = rnd() * 6;
        m.scale.setScalar(1.2 + rnd() * 0.5);
        s.group.add(m);
        birds.push({ m, p: rnd() * 6 });
      }
      s.movers.push((t) => {
        for (const b of birds) {
          b.m.rotation.z = Math.sin(t * 3 + b.p) * 0.12;
          b.m.position.y = up(642) + 3 + Math.max(0, Math.sin(t * 2 + b.p * 3)) * 2;
        }
      });
      break;
    }
    case 'snowTrail': {
      // A snowcat parked by the left base with a cargo sled, and marker poles leading out across the ice.
      const x = coreX(-120);
      const z = -560;
      const g: THREE.BufferGeometry[] = [
        part(new THREE.BoxGeometry(120, 22, 70), '#2a2e34', { y: 11 }),
        part(new THREE.BoxGeometry(110, 46, 62), '#ef7d1a', { x: 6, y: 44 }),
        part(new THREE.BoxGeometry(46, 30, 58), '#ef7d1a', { x: 26, y: 82 }),
        part(new THREE.BoxGeometry(40, 18, 60), '#9fd8ff', { x: 30, y: 84 }),
        part(new THREE.BoxGeometry(10, 26, 64), '#d0d4d8', { x: 70, y: 30 }),
        part(new THREE.BoxGeometry(90, 12, 60), '#6b4a2a', { x: -130, y: 10 }),
        part(new THREE.BoxGeometry(70, 26, 50), '#3d6fa8', { x: -130, y: 29 }),
      ];
      for (let k = 0; k < 9; k += 1) {
        for (let p = 0; p < 4; p += 1) g.push(part(new THREE.CylinderGeometry(1.6, 1.6, 10, 5), p % 2 ? '#f4f6f8' : '#d0342c', { x: 200 + k * 160, y: 5 + p * 10, z: -40 - k * 30 }));
        g.push(part(new THREE.BoxGeometry(12, 7, 0.8), '#ff8a2a', { x: 206 + k * 160, y: 38, z: -40 - k * 30 }));
      }
      s.add(merged(g, true), x, z, { ry: 0.15, dy: -2 });
      s.glowSprite(x + 75, s.landY(x, z) + 34, z + 40, 70, '#fff3c0', 0.6);
      break;
    }

    // ================================================================ City Rooftops
    case 'nightMoon': {
      const tex = canvasTexture(256, 256, (c) => {
        const g = c.createRadialGradient(110, 110, 20, 128, 128, 128);
        g.addColorStop(0, '#fffdf2');
        g.addColorStop(1, '#d8d2c4');
        c.fillStyle = g;
        c.beginPath();
        c.arc(128, 128, 126, 0, Math.PI * 2);
        c.fill();
        const r = mulberry32(12);
        for (let i = 0; i < 14; i += 1) {
          c.fillStyle = `rgba(150,145,135,${0.15 + r() * 0.25})`;
          c.beginPath();
          c.arc(40 + r() * 176, 40 + r() * 176, 6 + r() * 24, 0, Math.PI * 2);
          c.fill();
        }
      });
      const y = up(-900);
      s.glowSprite(CX + 2600, y, -30000, 7000, '#b9c8ff', 0.25);
      const moon = new THREE.Mesh(new THREE.CircleGeometry(900, 40), new THREE.MeshBasicMaterial({ map: tex, fog: false }));
      moon.position.set(CX + 2600, y, -30500);
      moon.renderOrder = -9;
      s.group.add(moon);
      break;
    }
    case 'cityGlow': {
      // Orange light from the streets reflecting off the haze, low along the horizon.
      for (const [x, z, size] of [[-2000, -16000, 16000], [5200, -15000, 15000], [CX, -20000, 22000]] as const) {
        s.glowSprite(x, up(STREET_Y) + 300, z, size, '#ff8a4a', 0.18);
      }
      break;
    }
    case 'cityBlocks': {
      // Rows and rows of buildings behind the battle line, with streets between the rows. Near
      // rows are about as tall as the roofs we fight on; further back they get taller.
      const kinds = [
        { wall: '#3a3f52', lit: 0.42 },
        { wall: '#4a3c3a', lit: 0.36 },
        { wall: '#2e3646', lit: 0.5 },
        { wall: '#463f4e', lit: 0.3 },
      ];
      const geos: THREE.BufferGeometry[][] = kinds.map(() => []);
      const roofBits: THREE.BufferGeometry[] = [];
      const rows = hi ? [-300, -620, -980, -1400, -1900, -2500, -3200] : [-300, -700, -1200, -1900, -2800];
      const street = up(STREET_Y);
      for (const [ri, rz] of rows.entries()) {
        let x = -4200 + rnd() * 200;
        while (x < WORLD.width + 4200) {
          const w = 160 + rnd() * 260;
          const d = 160 + rnd() * 160;
          const far = ri / rows.length;
          const h = 220 + rnd() * (260 + far * 900) + (rnd() < 0.08 ? 600 : 0);
          const k = Math.floor(rnd() * kinds.length);
          const box = boxUV(w, h, d, 26 + far * 6, rnd(), rnd());
          box.translate(x + w / 2, street + h / 2, rz - d / 2);
          geos[k]!.push(box);
          // Rooftop clutter: water tanks, AC boxes, little stair huts, aerials.
          const top = street + h;
          if (rnd() < 0.55) {
            roofBits.push(part(new THREE.CylinderGeometry(16, 16, 30, 10), '#5a4232', { x: x + w * 0.3, y: top + 36, z: rz - d * 0.5 }));
            roofBits.push(part(new THREE.ConeGeometry(18, 12, 10), '#4a3426', { x: x + w * 0.3, y: top + 57, z: rz - d * 0.5 }));
            for (const lx of [-10, 10]) roofBits.push(part(new THREE.BoxGeometry(2.4, 22, 2.4), '#2a2a2e', { x: x + w * 0.3 + lx, y: top + 11, z: rz - d * 0.5 }));
          }
          if (rnd() < 0.6) roofBits.push(part(new THREE.BoxGeometry(30, 16, 24), '#6a6e76', { x: x + w * 0.7, y: top + 8, z: rz - d * 0.35 }));
          if (rnd() < 0.35) roofBits.push(part(new THREE.CylinderGeometry(1.2, 1.2, 90, 4), '#222226', { x: x + w * 0.55, y: top + 45, z: rz - d * 0.6 }));
          roofBits.push(part(new THREE.BoxGeometry(w + 4, 6, d + 4), '#2a2c34', { x: x + w / 2, y: top + 3, z: rz - d / 2 }));
          x += w + 30 + rnd() * 70;
        }
      }
      kinds.forEach((kd, i) => {
        const list = geos[i]!;
        if (!list.length) return;
        const { map, glow } = windowTextures(kd.wall, kd.lit, i + 3);
        const mat = new THREE.MeshStandardMaterial({ map, emissiveMap: glow, emissive: '#ffffff', emissiveIntensity: 0.72, roughness: 0.85, metalness: 0.05 });
        const mesh = new THREE.Mesh(mergeGeometries(list)!, mat);
        mesh.receiveShadow = true;
        s.group.add(mesh);
      });
      s.group.add(new THREE.Mesh(merged(roofBits, true), flat()));
      // Streetlights glowing along the first street behind the battle line.
      for (let x = -2000; x < WORLD.width + 2000; x += 260) s.glowSprite(x, street + 70, -200, 160, '#ffcf7a', 0.4);
      break;
    }
    case 'skyscrapers': {
      // Towers far back that rise above everything, with spires, lit crowns and red beacons.
      const { map, glow } = windowTextures('#2a3142', 0.55, 9);
      const mat = new THREE.MeshStandardMaterial({ map, emissiveMap: glow, emissive: '#ffffff', emissiveIntensity: 0.78, roughness: 0.6, metalness: 0.2, fog: true });
      const list: THREE.BufferGeometry[] = [];
      const spires: THREE.BufferGeometry[] = [];
      const street = up(STREET_Y);
      const towers = hi ? 16 : 10;
      for (let i = 0; i < towers; i += 1) {
        const x = -5000 + (i / towers) * (WORLD.width + 10000) + (rnd() - 0.5) * 500;
        const z = -4200 - rnd() * 5000;
        const w = 260 + rnd() * 300;
        const h = 1400 + rnd() * 2200;
        // Stepped: a wide base, a narrower middle, a crown.
        let y = street;
        let ww = w;
        for (const [frac, shrink] of [[0.55, 1], [0.3, 0.78], [0.15, 0.58]] as const) {
          const hh = h * frac;
          const b = boxUV(ww * shrink, hh, ww * shrink, 34, rnd(), rnd());
          b.translate(x, y + hh / 2, z);
          list.push(b);
          y += hh;
        }
        ww *= 0.58;
        if (rnd() < 0.6) spires.push(part(new THREE.ConeGeometry(ww * 0.25, 340, 6), '#8a93a6', { x, y: y + 170, z }));
        else spires.push(part(new THREE.CylinderGeometry(2, 2, 260, 4), '#333', { x, y: y + 130, z }));
        s.beacon(x, y + (spires.length ? 300 : 260), z, '#ff2a2a');
        if (rnd() < 0.5) s.glowSprite(x, y - 20, z + ww, ww * 2.2, rnd() < 0.5 ? '#6ad2ff' : '#ffc46a', 0.25);
      }
      s.group.add(new THREE.Mesh(mergeGeometries(list)!, mat));
      s.group.add(new THREE.Mesh(merged(spires, true), glossy()));
      break;
    }
    case 'neonSigns': {
      // Neon signs on the buildings just behind the battle line, some flickering.
      const signs: [string, string][] = [
        ['HOTEL', '#ff4fa8'], ['NOODLES', '#4fe8ff'], ['24H', '#ffd24f'], ['IRON', '#ff6a3a'], ['RADIO', '#8a7bff'],
        ['BAR', '#4fff9a'], ['TAXI', '#ffe14f'], ['DUNE', '#ff4f6a'], ['PIZZA', '#ff9a3a'], ['CINEMA', '#4fb8ff'],
      ];
      const street = up(STREET_Y);
      const lit: { m: THREE.MeshBasicMaterial; g: THREE.Sprite; flick: boolean; p: number }[] = [];
      for (let i = 0; i < (hi ? 16 : 10); i += 1) {
        const [text, color] = signs[i % signs.length]!;
        const tex = neonTexture(text, color);
        const w = 150 + rnd() * 90;
        const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, fog: true });
        const sign = new THREE.Mesh(new THREE.PlaneGeometry(w, w * 0.31), mat);
        const x = -1500 + rnd() * (WORLD.width + 3000);
        const z = -290 - Math.floor(rnd() * 3) * 330;
        const y = street + 160 + rnd() * 260;
        sign.position.set(x, y, z + 2);
        s.group.add(sign);
        const g = s.glowSprite(x, y, z + 20, w * 1.6, color, 0.3);
        lit.push({ m: mat, g, flick: rnd() < 0.3, p: rnd() * 10 });
      }
      s.movers.push((t) => {
        for (const l of lit) {
          if (!l.flick) continue;
          const on = Math.sin(t * 13 + l.p) > -0.85 || Math.sin(t * 2.1 + l.p) > 0.2;
          l.m.opacity = on ? 1 : 0.25;
          l.g.material.opacity = on ? 0.3 : 0.05;
        }
      });
      break;
    }
    case 'searchlights': {
      // Searchlight beams sweeping the sky from far behind the city.
      const tex = canvasTexture(64, 256, (c) => {
        const g = c.createLinearGradient(0, 256, 0, 0);
        g.addColorStop(0, 'rgba(255,255,255,0.55)');
        g.addColorStop(1, 'rgba(255,255,255,0)');
        c.fillStyle = g;
        c.fillRect(0, 0, 64, 256);
        const h = c.createLinearGradient(0, 0, 64, 0);
        h.addColorStop(0, 'rgba(0,0,0,1)');
        h.addColorStop(0.5, 'rgba(0,0,0,0)');
        h.addColorStop(1, 'rgba(0,0,0,1)');
        c.globalCompositeOperation = 'destination-out';
        c.fillStyle = h;
        c.fillRect(0, 0, 64, 256);
      });
      const beams: { m: THREE.Mesh; p: number; w: number }[] = [];
      for (let i = 0; i < 4; i += 1) {
        const geo = new THREE.PlaneGeometry(260, 9000);
        geo.translate(0, 4500, 0);
        const mat = new THREE.MeshBasicMaterial({ map: tex, color: i % 2 ? '#cfe4ff' : '#fff1cf', transparent: true, opacity: 0.35, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
        const m = new THREE.Mesh(geo, mat);
        m.position.set(-1500 + i * 2600, up(STREET_Y) + 200, -9000 - i * 900);
        m.renderOrder = -6;
        s.group.add(m);
        beams.push({ m, p: i * 1.7, w: 0.18 + i * 0.05 });
      }
      s.movers.push((t) => {
        for (const b of beams) b.m.rotation.z = Math.sin(t * b.w + b.p) * 0.55;
      });
      break;
    }
    case 'helicopter': {
      // A police helicopter circling over the city with a spotlight and blinking lights.
      const heli = new THREE.Group();
      const body = new THREE.Mesh(merged([
        part(new THREE.SphereGeometry(30, 10, 8), '#22262e', { sx: 1.6 }),
        part(new THREE.BoxGeometry(90, 10, 10), '#22262e', { x: -80 }),
        part(new THREE.BoxGeometry(6, 30, 4), '#22262e', { x: -124, y: 12 }),
        part(new THREE.BoxGeometry(30, 14, 22), '#9fd8ff', { x: 28, y: 6 }),
        part(new THREE.BoxGeometry(60, 3, 3), '#555', { y: -32, z: 16 }),
        part(new THREE.BoxGeometry(60, 3, 3), '#555', { y: -32, z: -16 }),
        part(new THREE.CylinderGeometry(2, 2, 14, 5), '#555', { y: 34 }),
      ], true), flat());
      heli.add(body);
      const rotor = new THREE.Mesh(new THREE.BoxGeometry(220, 2, 10), new THREE.MeshBasicMaterial({ color: '#111', transparent: true, opacity: 0.6 }));
      rotor.position.y = 42;
      heli.add(rotor);
      const beamTex = canvasTexture(32, 128, (c) => {
        const g = c.createLinearGradient(0, 0, 0, 128);
        g.addColorStop(0, 'rgba(255,255,255,0.5)');
        g.addColorStop(1, 'rgba(255,255,255,0)');
        c.fillStyle = g;
        c.fillRect(0, 0, 32, 128);
      });
      const cone = new THREE.Mesh(new THREE.ConeGeometry(160, 900, 16, 1, true), new THREE.MeshBasicMaterial({ map: beamTex, color: '#eaf4ff', transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }));
      cone.position.y = -450;
      heli.add(cone);
      const red = s.glowSprite(0, 0, 0, 70, '#ff2a2a', 1);
      const blue = s.glowSprite(0, 0, 0, 70, '#3a6aff', 1);
      s.group.remove(red, blue);
      red.position.set(-124, 26, 0);
      blue.position.set(30, -10, 0);
      heli.add(red, blue);
      heli.scale.setScalar(1.6);
      s.group.add(heli);
      s.movers.push((t) => {
        const a = t * 0.08;
        heli.position.set(CX + Math.cos(a) * 3800, up(STREET_Y) + 1500 + Math.sin(t * 0.5) * 60, -2600 + Math.sin(a) * 900);
        heli.rotation.y = -a + Math.PI / 2;
        heli.rotation.z = 0.08;
        rotor.rotation.y = t * 30;
        red.material.opacity = Math.sin(t * 6) > 0.3 ? 1 : 0.1;
        blue.material.opacity = Math.sin(t * 6 + Math.PI) > 0.3 ? 1 : 0.1;
      });
      break;
    }
    case 'traffic': {
      // Headlights and tail lights moving along the avenues behind the battle line.
      const cars: { sp: THREE.Sprite; speed: number; x0: number; z: number }[] = [];
      const lanes = [[-240, 1], [-260, -1], [-1110, 1], [-1140, -1]] as const;
      for (const [z, dir] of lanes) {
        for (let i = 0; i < (hi ? 14 : 8); i += 1) {
          const sp = s.glowSprite(0, up(STREET_Y) + 10, z, 46, dir > 0 ? '#fff4d6' : '#ff3a2a', 0.9);
          cars.push({ sp, speed: dir * (240 + rnd() * 160), x0: rnd() * 16000, z });
        }
      }
      s.movers.push((t) => {
        for (const c of cars) c.sp.position.x = -4000 + (((c.x0 + t * c.speed) % 16000) + 16000) % 16000 - 1600;
      });
      break;
    }
  }
}

/** Arctic: x positions of the shores either side of the lake (for anything else that needs them). */
export const ARCTIC_SHORES = LAKE;
