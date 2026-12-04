import * as THREE from 'three';
import { BAY, RAVINES, WORLD } from '@irondune/shared';
import { mulberry32 } from '../game/rng';
import { WALK_OFFSET } from '../game/space';
import { jitter, merged, part } from '../render/geometry';
import type { Ground } from './Ground';
import type { Landmark, MapArt } from './mapArt';

/** What a Phase 11 set piece needs from the Scenery that owns it. */
export interface SceneryApi {
  readonly group: THREE.Group;
  readonly movers: ((t: number, dt: number) => void)[];
  readonly groundRef: Ground;
  landY(x: number, z: number): number;
  add(geo: THREE.BufferGeometry, x: number, z: number, opts?: { s?: number; ry?: number; dy?: number; fog?: boolean; mat?: THREE.Material }): THREE.Mesh;
  beacon(x: number, y: number, z: number, color: string): void;
  glowSprite(x: number, y: number, z: number, size: number, color: string, opacity: number): THREE.Sprite;
  chimneySmoke(x: number, y: number, z: number, color: string, size?: number): void;
}

const PHASE11 = new Set<Landmark>(['sea', 'galleon', 'lighthouse', 'church', 'bigMoon', 'ziggurat', 'canopy', 'ravineWater', 'stormClouds', 'windmill', 'barn']);
export const isLandmark11 = (k: Landmark): boolean => PHASE11.has(k);

const CX = WORLD.width / 2;
/** Three.js height of a ground line given in server units (y down). */
const up = (yDown: number) => -(yDown - WALK_OFFSET);
/** Sea level in Pirate Cove (server units, y down). */
export const SEA_Y = 700;

const flat = (fog = true) => new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.92, metalness: 0, fog });

/** Set pieces for the Phase 11 maps: Pirate Cove, Haunted Graveyard, Jungle Temple, Thunderstorm Plains. */
export function buildLandmark11(kind: Landmark, s: SceneryApi, art: MapArt, hi: boolean): void {
  const rnd = mulberry32(kind.length * 313 + 11);
  switch (kind) {
    case 'sea': {
      // Open sea filling the bay and stretching to the horizon, with a slow shimmer.
      const mat = new THREE.MeshStandardMaterial({ color: '#2f7f95', roughness: 0.12, metalness: 0.35, emissive: '#0d3442', transparent: true, opacity: 0.94 });
      // Behind the battle line the sea runs to the horizon; in front, only the bay itself is water.
      const sea = new THREE.Mesh(new THREE.PlaneGeometry(90000, 42000), mat);
      sea.rotation.x = -Math.PI / 2;
      sea.position.set(CX, up(SEA_Y), -21040);
      s.group.add(sea);
      const bay = new THREE.Mesh(new THREE.PlaneGeometry(BAY[1] - BAY[0] + 40, 1200), mat);
      bay.rotation.x = -Math.PI / 2;
      bay.position.set((BAY[0] + BAY[1]) / 2, up(SEA_Y), 560);
      s.group.add(bay);
      // Foam where the bay meets the beaches.
      const foam = new THREE.MeshBasicMaterial({ color: '#e8f6f4', transparent: true, opacity: 0.5, depthWrite: false });
      for (const x of BAY) {
        const f = new THREE.Mesh(new THREE.PlaneGeometry(36, 3000), foam);
        f.rotation.x = -Math.PI / 2;
        f.position.set(x, up(SEA_Y) + 1, -1300);
        s.group.add(f);
      }
      s.movers.push((t) => {
        mat.emissiveIntensity = 0.85 + Math.sin(t * 0.9) * 0.15;
        foam.opacity = 0.35 + Math.sin(t * 1.7) * 0.15;
      });
      // The sun's glitter on the water.
      s.glowSprite(CX + 1800, up(SEA_Y) + 30, -9000, 2600, '#ffe2a8', 0.35);
      break;
    }
    case 'galleon': {
      // A second pirate ship anchored far out at sea.
      const g: THREE.BufferGeometry[] = [
        part(new THREE.BoxGeometry(700, 120, 160), '#4a2f1c', { y: 40 }),
        part(new THREE.BoxGeometry(180, 110, 150), '#5a3a22', { x: -290, y: 150 }),
        part(new THREE.BoxGeometry(120, 60, 140), '#5a3a22', { x: 300, y: 120 }),
      ];
      for (const [mx, h] of [[-120, 700], [140, 600], [330, 420]] as const) {
        g.push(part(new THREE.CylinderGeometry(8, 12, h, 6), '#2e1d10', { x: mx, y: 100 + h / 2 }));
        g.push(part(new THREE.BoxGeometry(220, h * 0.3, 6), '#efe4c8', { x: mx, y: 100 + h * 0.5 }));
        g.push(part(new THREE.BoxGeometry(170, h * 0.2, 6), '#e5d8b8', { x: mx, y: 100 + h * 0.82 }));
      }
      g.push(part(new THREE.BoxGeometry(60, 40, 2), '#111111', { x: -100, y: 820 }));
      const ship = new THREE.Mesh(merged(g, true), flat());
      ship.position.set(CX + 2600, up(SEA_Y) - 40, -7800);
      ship.rotation.y = -0.3;
      s.group.add(ship);
      s.movers.push((t) => {
        ship.rotation.z = Math.sin(t * 0.6) * 0.02;
        ship.position.y = up(SEA_Y) - 40 + Math.sin(t * 0.8) * 6;
      });
      break;
    }
    case 'lighthouse': {
      const x = -700;
      const z = -3600;
      const g: THREE.BufferGeometry[] = [jitter(part(new THREE.CylinderGeometry(260, 420, 260, 9), art.rock, { y: 80 }), 20, 3)];
      for (let k = 0; k < 6; k += 1) g.push(part(new THREE.CylinderGeometry(70 - k * 4, 74 - k * 4, 80, 12), k % 2 ? '#c2392b' : '#f3ede0', { y: 250 + k * 80 }));
      g.push(part(new THREE.CylinderGeometry(52, 52, 60, 12), '#2d3236', { y: 760 }));
      g.push(part(new THREE.ConeGeometry(64, 60, 12), '#c2392b', { y: 820 }));
      s.add(merged(g, true), x, z, { dy: -40 });
      const lamp = s.glowSprite(x, s.landY(x, z) + 720, z + 10, 700, '#fff2c0', 0.8);
      s.movers.push((t) => {
        lamp.material.opacity = 0.35 + 0.55 * Math.max(0, Math.sin(t * 1.6));
      });
      break;
    }
    case 'church': {
      // A ruined church on the far hill, its windows glowing a ghostly green.
      const x = 2650;
      const z = -4200;
      const stone = '#4a4a55';
      const g: THREE.BufferGeometry[] = [
        part(new THREE.BoxGeometry(520, 260, 260), stone, { y: 130 }),
        part(new THREE.BoxGeometry(160, 560, 160), shadeOf(stone, -0.1), { x: -260, y: 280 }),
        part(new THREE.ConeGeometry(120, 320, 4), '#2c2b33', { x: -260, y: 720, ry: Math.PI / 4 }),
        part(new THREE.BoxGeometry(14, 90, 14), '#5a5a64', { x: -260, y: 920 }),
        part(new THREE.BoxGeometry(60, 14, 14), '#5a5a64', { x: -260, y: 940 }),
      ];
      const roof = new THREE.CylinderGeometry(190, 190, 520, 3, 1);
      roof.rotateZ(Math.PI / 2);
      g.push(part(roof, '#2c2b33', { y: 300, sy: 0.7 }));
      s.add(merged(g, true), x, z, { dy: -10 });
      const gy = s.landY(x, z);
      for (let i = 0; i < 4; i += 1) {
        const w = s.glowSprite(x - 170 + i * 110, gy + 150, z + 140, 120, '#7dffa0', 0.6);
        s.movers.push((t) => {
          w.material.opacity = 0.35 + 0.3 * Math.sin(t * 2.2 + i * 1.7);
        });
      }
      break;
    }
    case 'bigMoon': {
      // A huge pale full moon low behind the hills, with a cold halo.
      const y = up(-120);
      s.glowSprite(CX - 900, y, -30000, 9000, '#bfd4ff', 0.28);
      const tex = moonTexture();
      const moon = new THREE.Mesh(new THREE.CircleGeometry(1500, 48), new THREE.MeshBasicMaterial({ map: tex, fog: false, color: '#f4f1e6' }));
      moon.position.set(CX - 900, y, -30500);
      moon.renderOrder = -9;
      s.group.add(moon);
      break;
    }
    case 'ziggurat': {
      // A great stepped pyramid rising out of the far jungle, with a shrine on top.
      const stone = '#8a8466';
      const g: THREE.BufferGeometry[] = [];
      for (let k = 0; k < 7; k += 1) g.push(part(new THREE.BoxGeometry(1500 - k * 190, 120, 1300 - k * 160), k % 2 ? stone : shadeOf(stone, -0.1), { y: 60 + k * 120 }));
      g.push(part(new THREE.BoxGeometry(160, 900, 60), shadeOf(stone, -0.2), { y: 450, z: 640 }));
      g.push(part(new THREE.BoxGeometry(220, 160, 220), '#6b6650', { y: 920 }));
      s.add(merged(g, true), 2300, -6200, { dy: -60, s: 1.7 });
      s.glowSprite(2300, s.landY(2300, -6200) + 1560, -6100, 700, '#ffd76a', 0.35);
      break;
    }
    case 'canopy': {
      // Jungle: clumps of big round trees behind the battle line, darker and hazier further back.
      const leaves = ['#2f6b34', '#3c7d3a', '#285c2e', '#4a8a3c'];
      const g: THREE.BufferGeometry[] = [];
      const count = hi ? 60 : 34;
      for (let i = 0; i < count; i += 1) {
        const x = -2400 + rnd() * (WORLD.width + 4800);
        const z = -2600 - rnd() * 4200;
        const y = s.landY(x, z);
        const h = 220 + rnd() * 300;
        g.push(part(new THREE.CylinderGeometry(9, 16, h, 5), '#5a4330', { x, y: y + h / 2, z }));
        for (let k = 0; k < 3; k += 1) {
          g.push(jitter(part(new THREE.IcosahedronGeometry(90 + rnd() * 80, 0), leaves[(i + k) % 4]!, { x: x + (rnd() - 0.5) * 120, y: y + h + (rnd() - 0.3) * 60, z: z + (rnd() - 0.5) * 80 }), 14, i * 3 + k));
        }
      }
      const m = new THREE.Mesh(merged(g, true), flat());
      s.group.add(m);
      break;
    }
    case 'ravineWater': {
      // A jungle river at the bottom of each ravine.
      const mat = new THREE.MeshStandardMaterial({ color: '#3f7a6a', roughness: 0.15, metalness: 0.3, emissive: '#103a30' });
      for (const [a, b] of RAVINES) {
        const w = new THREE.Mesh(new THREE.PlaneGeometry(b - a + 60, 6000), mat);
        w.rotation.x = -Math.PI / 2;
        w.position.set((a + b) / 2, up(1060 - 26), -2950);
        s.group.add(w);
      }
      s.movers.push((t) => {
        mat.emissiveIntensity = 0.9 + Math.sin(t * 1.3) * 0.1;
      });
      break;
    }
    case 'stormClouds': {
      // A heavy, low storm front: dark cloud banks that drift and flicker with distant lightning.
      const tex = cloudTexture();
      const clouds: THREE.Sprite[] = [];
      for (let i = 0; i < (hi ? 22 : 12); i += 1) {
        const mat = new THREE.SpriteMaterial({ map: tex, color: i % 3 ? '#3a4250' : '#4c5566', transparent: true, opacity: 0.9, depthWrite: false, fog: false });
        const sp = new THREE.Sprite(mat);
        const size = 3000 + rnd() * 4000;
        sp.scale.set(size, size * 0.45, 1);
        sp.position.set(-6000 + rnd() * 16000, up(-200) + rnd() * 2600, -9000 - rnd() * 9000);
        s.group.add(sp);
        clouds.push(sp);
      }
      const glow = s.glowSprite(CX, up(-500), -14000, 9000, '#cfe0ff', 0);
      let next = 2 + rnd() * 3;
      let flash = 0;
      s.movers.push((t, dt) => {
        for (const [i, c] of clouds.entries()) c.position.x += Math.sin(i) * 12 * dt + 18 * dt;
        next -= dt;
        if (next <= 0) {
          next = 3 + Math.random() * 5;
          flash = 1;
          glow.position.x = CX + (Math.random() - 0.5) * 12000;
        }
        flash = Math.max(0, flash - dt * 3);
        glow.material.opacity = flash * (0.6 + 0.4 * Math.round(Math.random()));
        void t;
      });
      break;
    }
    case 'windmill': {
      const x = 3100;
      const z = -3600;
      s.add(merged([
        part(new THREE.CylinderGeometry(70, 120, 520, 8), '#d8cfbd', { y: 260 }),
        part(new THREE.ConeGeometry(110, 140, 8), '#6b3a2a', { y: 590 }),
      ], true), x, z);
      const blades = new THREE.Mesh(merged([
        part(new THREE.BoxGeometry(46, 440, 6), '#efe6d4'),
        part(new THREE.BoxGeometry(440, 46, 6), '#efe6d4'),
        part(new THREE.CylinderGeometry(22, 22, 16, 10), '#5a4a3a', { rx: Math.PI / 2 }),
      ], true), flat());
      blades.position.set(x, s.landY(x, z) + 540, z + 130);
      s.group.add(blades);
      s.movers.push((_t, dt) => {
        blades.rotation.z -= dt * 0.9;
      });
      break;
    }
    case 'barn': {
      const x = 500;
      const z = -3000;
      const roof = new THREE.CylinderGeometry(230, 230, 420, 3, 1);
      roof.rotateZ(Math.PI / 2);
      s.add(merged([
        part(new THREE.BoxGeometry(420, 260, 360), '#8e3226', { y: 130 }),
        part(roof, '#3c3430', { y: 300, sy: 0.6 }),
        part(new THREE.BoxGeometry(120, 160, 4), '#f1e4c2', { y: 80, z: 182 }),
        part(new THREE.CylinderGeometry(70, 70, 420, 10), '#9aa3a8', { x: 300, y: 210 }),
        part(new THREE.SphereGeometry(70, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), '#9aa3a8', { x: 300, y: 420 }),
      ], true), x, z, { ry: 0.3 });
      break;
    }
    default:
      break;
  }
}

function shadeOf(hex: string, amount: number): THREE.Color {
  const c = new THREE.Color(hex);
  return amount < 0 ? c.multiplyScalar(1 + amount) : c.lerp(new THREE.Color('#ffffff'), amount);
}

function moonTexture(): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 256;
  const c = cv.getContext('2d')!;
  const g = c.createRadialGradient(110, 110, 20, 128, 128, 128);
  g.addColorStop(0, '#fffdf4');
  g.addColorStop(1, '#d9d4c6');
  c.fillStyle = g;
  c.beginPath();
  c.arc(128, 128, 128, 0, Math.PI * 2);
  c.fill();
  const rnd = mulberry32(9);
  for (let i = 0; i < 16; i += 1) {
    c.fillStyle = `rgba(150,145,135,${0.15 + rnd() * 0.25})`;
    c.beginPath();
    c.arc(40 + rnd() * 176, 40 + rnd() * 176, 6 + rnd() * 26, 0, Math.PI * 2);
    c.fill();
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function cloudTexture(): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = 256;
  cv.height = 128;
  const c = cv.getContext('2d')!;
  const rnd = mulberry32(21);
  for (let i = 0; i < 26; i += 1) {
    const x = 30 + rnd() * 196;
    const y = 40 + rnd() * 50;
    const r = 18 + rnd() * 34;
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(255,255,255,0.9)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g;
    c.fillRect(x - r, y - r, r * 2, r * 2);
  }
  return new THREE.CanvasTexture(cv);
}
