import * as THREE from 'three';
import { WORLD } from '@irondune/shared';
import { mulberry32 } from '../game/rng';
import { jitter, merged, part } from '../render/geometry';
import { canvasTexture } from '../render/textures';
import type { SceneryApi } from './landmarks11';
import type { Landmark } from './mapArt';

/**
 * v2.0 Candy Land set pieces: a rainbow, ice-cream mountains, a candy castle, a layer-cake cliff
 * with a chocolate waterfall, a forest of giant lollipops, candy canes, a gingerbread village,
 * candy-floss clouds and striped hot-air balloons.
 */
const CX = WORLD.width / 2;
const flat = (fog = true) => new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.75, metalness: 0, fog });
const soft = () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0 });
const pick = <T,>(r: () => number, list: readonly T[]): T => list[Math.floor(r() * list.length) % list.length]!;

const SCOOPS = ['#ffb3d1', '#b8f0d0', '#fff2d0', '#7a4428', '#ffd27a', '#c8b0ff'];
const BRIGHT = ['#ff4f9a', '#4fc8ff', '#ffcf3a', '#9a6bff', '#5fe07a', '#ff8a3a'];

/**
 * Far pieces skip the fog (it washed them out to plain pink) and take a little of the haze into
 * their own colours instead, so they stay bright and readable but still sit back in the distance.
 */
function hazed(geo: THREE.BufferGeometry, haze: string, k: number): THREE.BufferGeometry {
  const c = geo.getAttribute('color') as THREE.BufferAttribute;
  const h = new THREE.Color(haze);
  const t = new THREE.Color();
  for (let i = 0; i < c.count; i += 1) {
    t.setRGB(c.getX(i), c.getY(i), c.getZ(i)).lerp(h, k);
    c.setXYZ(i, t.r, t.g, t.b);
  }
  return geo;
}

/** Puts a merged geometry straight into the scene at world position (no ground lookup). */
function place(s: SceneryApi, geo: THREE.BufferGeometry, mat: THREE.Material, shadows = false): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = shadows;
  s.group.add(m);
  return m;
}

export function buildCandy(kind: Landmark, s: SceneryApi, hi: boolean, haze = '#ffd0e6'): void {
  const rnd = mulberry32(kind.length * 4099 + 5);
  const base = -s.groundRef.averageSurface;
  switch (kind) {
    case 'rainbow': {
      // A huge, soft rainbow arching over the far hills.
      const bands = ['#ff4040', '#ff9a30', '#ffe040', '#50d860', '#40a8ff', '#5a58e8', '#a050e0'];
      bands.forEach((c, i) => {
        const m = new THREE.Mesh(
          new THREE.TorusGeometry(9200 - i * 230, 120, 6, 96, Math.PI),
          new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.3, depthWrite: false, fog: false }),
        );
        m.position.set(CX + 900, base - 900, -19000);
        m.renderOrder = -7.6;
        s.group.add(m);
      });
      s.glowSprite(CX + 900, base + 6500, -19000.5, 16000, '#fff0f8', 0.12);
      break;
    }
    case 'iceCreamPeaks': {
      // Mountains like giant ice creams: biscuit slopes, a dripping scoop for a snow cap, a cherry.
      const bits: THREE.BufferGeometry[] = [];
      const peaks: [number, number, number][] = [[-5200, -12500, 1.25], [-1400, -10800, 1], [2300, -13500, 1.4], [5600, -11200, 1.05], [9300, -12800, 1.3], [12600, -10500, 0.9]];
      peaks.forEach(([x, z, k], i) => {
        const r = 1500 * k;
        const h = 2600 * k;
        const y = s.landY(x, z) - 300;
        bits.push(jitter(part(new THREE.ConeGeometry(r, h, 10, 4), i % 2 ? '#d9a06a' : '#c98d5c', { x, y: y + h / 2, z }), 60 * k, i));
        const scoop = SCOOPS[i % SCOOPS.length]!;
        const capH = h * 0.36;
        bits.push(part(new THREE.ConeGeometry(r * 0.42, capH, 12, 1), scoop, { x, y: y + h - capH / 2 + 4, z }));
        bits.push(part(new THREE.SphereGeometry(r * 0.2, 12, 8), scoop, { x, y: y + h - 40 * k, z, sy: 0.7 }));
        // Drips running down from the rim of the cap.
        for (let d = 0; d < 9; d += 1) {
          const a = (d / 9) * Math.PI * 2 + i;
          const len = (0.4 + rnd() * 0.8) * 420 * k;
          bits.push(part(new THREE.SphereGeometry(70 * k, 8, 6), scoop, {
            x: x + Math.cos(a) * r * 0.44, y: y + h - capH - len * 0.3, z: z + Math.sin(a) * r * 0.44, sy: len / (70 * k) * 0.8,
          }));
        }
        bits.push(part(new THREE.SphereGeometry(95 * k, 10, 8), '#d8102c', { x, y: y + h + 70 * k, z }));
        bits.push(part(new THREE.CylinderGeometry(8 * k, 8 * k, 200 * k, 5), '#3a6a2a', { x: x + 40 * k, y: y + h + 210 * k, z, rz: -0.4 }));
      });
      place(s, hazed(merged(bits, true), haze, 0.35), flat(false));
      break;
    }
    case 'candyCastle': {
      // A pink castle on a hill: striped towers with pointed roofs, wafer battlements, flags.
      const x0 = CX - 2500;
      const z0 = -5600;
      const bits: THREE.BufferGeometry[] = [];
      bits.push(jitter(part(new THREE.SphereGeometry(900, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), '#ffb8d6', { sy: 0.34 }), 30, 3));
      const yb = 260;
      bits.push(part(new THREE.BoxGeometry(760, 420, 420), '#ffc8e0', { y: yb + 210 }));
      bits.push(part(new THREE.BoxGeometry(220, 260, 6), '#c0306a', { y: yb + 130, z: 213 }));
      bits.push(part(new THREE.CylinderGeometry(110, 110, 6, 16, 1, false, 0, Math.PI), '#c0306a', { y: yb + 260, z: 213, rx: Math.PI / 2 }));
      for (let k = -3; k <= 3; k += 1) {
        bits.push(part(new THREE.BoxGeometry(70, 50, 430), k % 2 ? '#fff3e0' : '#e9c47c', { x: k * 108, y: yb + 445 }));
        if (k !== 0) bits.push(part(new THREE.BoxGeometry(40, 70, 6), '#7a3aa8', { x: k * 100, y: yb + 300, z: 213 }));
      }
      const tower = (x: number, z: number, r: number, h: number, roof: string, a: string, b: string) => {
        for (let k = 0; k < 6; k += 1) bits.push(part(new THREE.CylinderGeometry(r, r * 1.04, h / 6, 16), k % 2 ? a : b, { x, y: yb + (k + 0.5) * (h / 6), z }));
        bits.push(part(new THREE.TorusGeometry(r * 1.02, r * 0.09, 6, 18), '#ffffff', { x, y: yb + h, z, rx: Math.PI / 2 }));
        bits.push(part(new THREE.ConeGeometry(r * 1.25, h * 0.55, 16), roof, { x, y: yb + h + h * 0.275, z }));
        bits.push(part(new THREE.SphereGeometry(r * 0.22, 10, 8), '#ffe040', { x, y: yb + h * 1.58, z }));
        bits.push(part(new THREE.CylinderGeometry(4, 4, h * 0.3, 5), '#ffffff', { x, y: yb + h * 1.7, z }));
        bits.push(part(new THREE.BoxGeometry(90, 50, 4), pick(rnd, BRIGHT), { x: x + 45, y: yb + h * 1.8, z }));
        for (let w = 0; w < 3; w += 1) bits.push(part(new THREE.BoxGeometry(r * 0.35, r * 0.5, 6), '#7a3aa8', { x, y: yb + h * (0.3 + w * 0.22), z: z + r }));
      };
      tower(-420, 200, 110, 720, '#a050e0', '#ff9ac8', '#ffffff');
      tower(420, 200, 110, 720, '#40c8b0', '#ffffff', '#ff9ac8');
      tower(-360, -200, 95, 860, '#40c8b0', '#ffe0ef', '#ff7fb6');
      tower(360, -200, 95, 860, '#a050e0', '#ff7fb6', '#ffe0ef');
      tower(0, -40, 140, 1180, '#ff4f9a', '#ffffff', '#c8b0ff');
      s.add(hazed(merged(bits, true), haze, 0.12), x0, z0, { dy: -60, fog: false });
      s.glowSprite(x0, s.landY(x0, z0) + 2100, z0 + 10, 900, '#ffe0f4', 0.25);
      break;
    }
    case 'chocolateFalls': {
      // A layer-cake cliff, and a river of melted chocolate pouring off it into a pool.
      const x0 = CX + 2900;
      const z0 = -4300;
      const y0 = s.landY(x0, z0) - 80;
      const bits: THREE.BufferGeometry[] = [];
      const layers: [number, number, string][] = [[820, 260, '#e9c47c'], [760, 70, '#fff3e6'], [720, 230, '#7a3f22'], [660, 70, '#ffb3d1'], [620, 220, '#e9c47c'], [560, 80, '#fff3e6']];
      let y = y0;
      for (const [r, h, c] of layers) {
        bits.push(part(new THREE.CylinderGeometry(r, r * 1.02, h, 28), c, { y: y + h / 2 }));
        y += h;
      }
      // Cream piping round the top and strawberries on it.
      bits.push(part(new THREE.TorusGeometry(560, 36, 8, 36), '#fff8ec', { y, rx: Math.PI / 2 }));
      for (let k = 0; k < 7; k += 1) {
        const a = (k / 7) * Math.PI * 2;
        bits.push(part(new THREE.SphereGeometry(70, 10, 8), '#e0203a', { x: Math.cos(a) * 380, y: y + 50, z: Math.sin(a) * 380, sy: 1.2 }));
      }
      bits.push(part(new THREE.CylinderGeometry(360, 360, 30, 24), '#7a3f22', { y: y + 10 }));
      place(s, merged(bits, true), flat()).position.set(x0, 0, z0);
      // The chocolate falling: a strip of streaky chocolate that scrolls down.
      const tex = canvasTexture(64, 256, (c) => {
        c.fillStyle = '#5a2c16';
        c.fillRect(0, 0, 64, 256);
        const r = mulberry32(9);
        for (let i = 0; i < 40; i += 1) {
          c.fillStyle = r() < 0.5 ? 'rgba(150,90,50,0.55)' : 'rgba(40,18,8,0.5)';
          c.fillRect(r() * 64, r() * 256, 2 + r() * 5, 30 + r() * 90);
        }
      });
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(2, 2);
      const fallH = y - y0 + 10;
      const fall = new THREE.Mesh(new THREE.CylinderGeometry(640, 860, fallH, 24, 1, true, -0.28, 0.56), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.35, metalness: 0.05, side: THREE.DoubleSide }));
      fall.position.set(x0, y0 + fallH / 2, z0 + 30);
      s.group.add(fall);
      const pool = new THREE.Mesh(new THREE.CylinderGeometry(900, 900, 20, 32), new THREE.MeshStandardMaterial({ color: '#5a2c16', roughness: 0.3 }));
      pool.position.set(x0, y0 + 4, z0 + 650);
      pool.scale.z = 0.6;
      s.group.add(pool);
      s.movers.push((t) => {
        tex.offset.y = t * 0.35;
      });
      s.chimneySmoke(x0, y0 + 40, z0 + 780, '#c89070', 160);
      break;
    }
    case 'lollipopForest': {
      // Giant swirl lollipops all over the hills behind the battlefield.
      const bits: THREE.BufferGeometry[] = [];
      const n = hi ? 42 : 24;
      for (let i = 0; i < n; i += 1) {
        const x = -2200 + rnd() * (WORLD.width + 4400);
        const z = -1700 - rnd() * 2600;
        const y = s.landY(x, z);
        const k = 0.7 + rnd() * 0.8;
        const h = 240 * k;
        const r = 70 * k;
        bits.push(part(new THREE.CylinderGeometry(5 * k, 5 * k, h, 6), '#fbf6f0', { x, y: y + h / 2, z }));
        const a = pick(rnd, BRIGHT);
        const b = rnd() < 0.5 ? '#ffffff' : pick(rnd, BRIGHT);
        for (let ring = 0; ring < 5; ring += 1) {
          bits.push(part(new THREE.CylinderGeometry(r * (1 - ring * 0.19), r * (1 - ring * 0.19), 16 * k + ring * 1.5, 22), ring % 2 ? b : a, { x, y: y + h + r * 0.8, z, rx: Math.PI / 2 }));
        }
      }
      place(s, merged(bits, true), flat());
      break;
    }
    case 'giantCanes': {
      const bits: THREE.BufferGeometry[] = [];
      const n = hi ? 12 : 7;
      for (let i = 0; i < n; i += 1) {
        const x = -1800 + rnd() * (WORLD.width + 3600);
        const z = -2000 - rnd() * 1800;
        const y = s.landY(x, z) - 10;
        const k = 1.2 + rnd() * 1.4;
        const seg = 9;
        for (let j = 0; j < seg; j += 1) bits.push(part(new THREE.CylinderGeometry(14 * k, 14 * k, 40 * k, 10), j % 2 ? '#fdf8f4' : '#e8283c', { x, y: y + (j + 0.5) * 40 * k, z }));
        const dir = rnd() < 0.5 ? 1 : -1;
        for (let j = 0; j < 9; j += 1) {
          const a = (j / 8) * Math.PI;
          bits.push(part(new THREE.SphereGeometry(15 * k, 10, 8), j % 2 ? '#fdf8f4' : '#e8283c', { x: x + dir * (36 * k - Math.cos(a) * 36 * k), y: y + seg * 40 * k + Math.sin(a) * 36 * k, z }));
        }
      }
      place(s, merged(bits, true), flat());
      break;
    }
    case 'gingerVillage': {
      // Gingerbread cottages with icing on the roofs, candy doors and gumdrop chimneys.
      const spots: [number, number][] = [[-900, -2700], [-420, -3300], [1200, -2900], [3950, -3100], [4600, -2600], [6100, -3400], [2400, -3600]];
      for (const [x, z] of spots) {
        const bits: THREE.BufferGeometry[] = [];
        const w = 150 + rnd() * 70;
        const d = 120;
        const h = 110 + rnd() * 40;
        bits.push(part(new THREE.BoxGeometry(w, h, d), '#b8743c', { y: h / 2 }));
        // A gable roof (a box turned on its edge, its lower half inside the walls), iced along the ridge and eaves.
        bits.push(part(new THREE.BoxGeometry(w + 30, d * 0.74, d * 0.74), '#8a4f24', { y: h, rx: Math.PI / 4 }));
        bits.push(part(new THREE.CylinderGeometry(9, 9, w + 36, 8), '#fff8f0', { y: h + d * 0.52, rz: Math.PI / 2 }));
        for (const ez of [d / 2 + 6, -d / 2 - 6]) {
          for (let k = 0; k < 7; k += 1) bits.push(part(new THREE.SphereGeometry(7, 6, 5), '#fff8f0', { x: -w / 2 - 10 + k * ((w + 20) / 6), y: h - 4, z: ez, sy: 1.6 }));
        }
        bits.push(part(new THREE.BoxGeometry(30, 50, 4), '#ff4f9a', { y: 25, z: d / 2 + 1 }));
        bits.push(part(new THREE.SphereGeometry(5, 6, 6), '#ffe040', { x: 8, y: 25, z: d / 2 + 4 }));
        for (const wx of [-w * 0.3, w * 0.3]) {
          bits.push(part(new THREE.BoxGeometry(26, 26, 4), '#ffe9a0', { x: wx, y: h * 0.62, z: d / 2 + 1 }));
          bits.push(part(new THREE.BoxGeometry(30, 4, 6), '#ffffff', { x: wx, y: h * 0.62 - 15, z: d / 2 + 2 }));
        }
        bits.push(part(new THREE.BoxGeometry(w + 6, 8, d + 6), '#fff8f0', { y: h }));
        for (let k = 0; k < 5; k += 1) bits.push(part(new THREE.SphereGeometry(8, 8, 6), pick(rnd, BRIGHT), { x: -w / 2 + (k + 0.5) * (w / 5), y: h + 4, z: d / 2 + 4 }));
        bits.push(part(new THREE.CylinderGeometry(14, 14, 70, 8), '#e8283c', { x: w * 0.25, y: h + 50, z: -10 }));
        s.add(merged(bits, true), x, z, { ry: (rnd() - 0.5) * 0.6, dy: -6 }).material = flat();
        s.chimneySmoke(x + w * 0.25, s.landY(x, z) + h + 90, z - 10, '#ffe6f2', 70);
      }
      break;
    }
    case 'cottonClouds': {
      // Big candy-floss clouds drifting slowly across the sky.
      const clouds: THREE.Mesh[] = [];
      const n = hi ? 9 : 6;
      for (let i = 0; i < n; i += 1) {
        const bits: THREE.BufferGeometry[] = [];
        const col = pick(rnd, ['#ffc8e2', '#c8e6ff', '#ffffff', '#e8d4ff']);
        const puffs = 5 + Math.floor(rnd() * 4);
        for (let k = 0; k < puffs; k += 1) {
          const r = 160 + rnd() * 180;
          bits.push(part(new THREE.IcosahedronGeometry(r, 2), col, { x: (k - puffs / 2) * 190 + rnd() * 60, y: rnd() * 120 - (Math.abs(k - puffs / 2) * 40), z: rnd() * 120 }));
        }
        const m = new THREE.Mesh(merged(bits, true), soft());
        m.position.set(-3000 + rnd() * (WORLD.width + 6000), base + 1500 + rnd() * 1300, -3600 - rnd() * 5000);
        m.scale.y = 0.75;
        s.group.add(m);
        clouds.push(m);
      }
      s.movers.push((_t, dt) => {
        for (const [i, c] of clouds.entries()) {
          c.position.x += (14 + (i % 3) * 6) * dt;
          if (c.position.x > WORLD.width + 4500) c.position.x = -4500;
        }
      });
      break;
    }
    case 'candyBalloons': {
      // Striped hot-air balloons bobbing over the hills.
      const balloons: { m: THREE.Mesh; y: number; phase: number }[] = [];
      for (let i = 0; i < (hi ? 5 : 3); i += 1) {
        const bits: THREE.BufferGeometry[] = [];
        const a = pick(rnd, BRIGHT);
        const b = pick(rnd, ['#ffffff', '#fff2a0', '#ffd0e8']);
        const gores = 10;
        for (let g = 0; g < gores; g += 1) {
          bits.push(part(new THREE.SphereGeometry(110, 4, 12, (g / gores) * Math.PI * 2, (Math.PI * 2) / gores, 0, Math.PI * 0.78), g % 2 ? a : b, { sy: 1.2 }));
        }
        bits.push(part(new THREE.ConeGeometry(58, 70, 12, 1, true), a, { y: -112, rx: Math.PI }));
        bits.push(part(new THREE.BoxGeometry(34, 26, 34), '#8a5a2a', { y: -170 }));
        for (const [dx, dz] of [[-14, -14], [14, -14], [-14, 14], [14, 14]] as const) bits.push(part(new THREE.CylinderGeometry(0.8, 0.8, 46, 3), '#5a3a1a', { x: dx, y: -140, z: dz }));
        const m = new THREE.Mesh(merged(bits, true), flat());
        const y = base + 900 + rnd() * 900;
        m.position.set(-1000 + rnd() * (WORLD.width + 2000), y, -2400 - rnd() * 3000);
        m.scale.setScalar(0.9 + rnd() * 0.8);
        s.group.add(m);
        balloons.push({ m, y, phase: rnd() * 6 });
      }
      s.movers.push((t, dt) => {
        for (const b of balloons) {
          b.m.position.y = b.y + Math.sin(t * 0.4 + b.phase) * 40;
          b.m.position.x += 9 * dt;
          b.m.rotation.y = t * 0.05 + b.phase;
          if (b.m.position.x > WORLD.width + 3000) b.m.position.x = -3000;
        }
      });
      break;
    }
  }
}
