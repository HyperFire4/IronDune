import * as THREE from 'three';
import { WORLD } from '@irondune/shared';
import { mulberry32 } from '../game/rng';
import { jitter, merged, part } from '../render/geometry';
import { canvasTexture } from '../render/textures';
import type { SceneryApi } from './landmarks11';
import type { Landmark } from './mapArt';

/**
 * v2.0 Ancient Colosseum set pieces. The battlefield is the arena floor; behind it the stands
 * curve round in a great ellipse: the podium wall with its gates, tier on tier of stone seats
 * packed with a cheering crowd (who do the wave), the attic wall with its masts and the striped
 * awnings, the emperor's box, banners, burning braziers and statues. Far beyond: the city, an
 * aqueduct over the hills, and eagles circling.
 */
const CX = WORLD.width / 2;
const flat = (fog = true) => new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.92, metalness: 0, fog });

/** The stands' ellipse: centre (CX, ZC), radii along x and z, and the part of it that is built. */
const ZC = -250;
const RX = 6700;
const RZ = 2500;
const T0 = 0.15;
const T1 = Math.PI - 0.15;
/** Height of the podium wall, how deep and high the seating goes, how tall the attic. */
const PODIUM = 78;
const CAVEA_D = 860;
const CAVEA_H = 600;
const ATTIC = 190;

interface Frame { x: number; z: number; phi: number; w: number; theta: number }

/** A point on the inner edge of the stands, facing the middle of the arena. */
function frameAt(theta: number, step: number): Frame {
  const x = CX + RX * Math.cos(theta);
  const z = ZC - RZ * Math.sin(theta);
  // Inward normal of the ellipse.
  let nx = -Math.cos(theta) / RX;
  let nz = Math.sin(theta) / RZ;
  const l = Math.hypot(nx, nz);
  nx /= l;
  nz /= l;
  const dx = -RX * Math.sin(theta);
  const dz = -RZ * Math.cos(theta);
  const w = Math.hypot(dx, dz) * step;
  return { x, z, phi: Math.atan2(nx, nz), w, theta };
}

/** Local (x along the stands, y up, z toward the arena) to world. */
function toWorld(f: Frame, y0: number, lx: number, ly: number, lz: number, out: THREE.Vector3): THREE.Vector3 {
  const c = Math.cos(f.phi);
  const sn = Math.sin(f.phi);
  return out.set(f.x + lx * c + lz * sn, y0 + ly, f.z - lx * sn + lz * c);
}

const segments = (hi: boolean) => (hi ? 72 : 44);

function frames(hi: boolean): Frame[] {
  const n = segments(hi);
  const step = (T1 - T0) / n;
  return [...Array(n)].map((_, i) => frameAt(T0 + (i + 0.5) * step, step));
}

/** Stands base height (three.js y) at a frame: the arena floor level there. */
const floorAt = (s: SceneryApi, f: Frame) => s.landY(f.x, f.z) - 4;

let bannerTex: THREE.CanvasTexture | null = null;
/** A red banner with a gold border, a laurel wreath and crossed swords. */
function banner(): THREE.CanvasTexture {
  bannerTex ??= canvasTexture(64, 192, (c) => {
    c.fillStyle = '#9a1622';
    c.fillRect(0, 0, 64, 192);
    c.fillStyle = '#e0b040';
    c.fillRect(0, 0, 64, 8);
    c.fillRect(0, 0, 5, 172);
    c.fillRect(59, 0, 5, 172);
    // Swallow-tail bottom.
    c.clearRect(0, 172, 64, 20);
    c.fillStyle = '#9a1622';
    c.beginPath();
    c.moveTo(0, 172);
    c.lineTo(64, 172);
    c.lineTo(64, 192);
    c.lineTo(32, 176);
    c.lineTo(0, 192);
    c.fill();
    c.strokeStyle = '#e0b040';
    c.lineWidth = 4;
    c.beginPath();
    c.arc(32, 70, 20, Math.PI * 0.65, Math.PI * 2.35);
    c.stroke();
    c.lineWidth = 3;
    c.beginPath();
    c.moveTo(18, 56);
    c.lineTo(46, 88);
    c.moveTo(46, 56);
    c.lineTo(18, 88);
    c.stroke();
    c.fillStyle = '#e0b040';
    c.fillRect(14, 120, 36, 4);
    c.fillRect(20, 132, 24, 4);
  });
  return bannerTex;
}

export function buildArena(kind: Landmark, s: SceneryApi, hi: boolean): void {
  const rnd = mulberry32(kind.length * 6151 + 3);
  const v = new THREE.Vector3();
  switch (kind) {
    case 'arenaStands': {
      const bits: THREE.BufferGeometry[] = [];
      const fs = frames(hi);
      const steps = hi ? 24 : 15;
      const tiers = 3;
      const rise = CAVEA_H / steps;
      const run = CAVEA_D / steps;
      const crowd: number[] = [];
      const cols: number[] = [];
      const phase: number[] = [];
      const ang: number[] = [];
      const tunic = ['#f2efe6', '#e2dccd', '#b8302a', '#2a4a8a', '#d8a040', '#6a8a3a', '#8a3a6a', '#e8c8a0', '#c86a2a', '#4a7aa8'].map((h) => new THREE.Color(h));
      const tmp = new THREE.Color();
      const perStep = hi ? 1 / 11 : 1 / 16;
      fs.forEach((f, i) => {
        const g: THREE.BufferGeometry[] = [];
        const w = f.w + 2;
        const gate = i % 6 === 3;
        // The podium: a marble wall round the arena, with a gate every so often.
        g.push(part(new THREE.BoxGeometry(w, PODIUM, 40), '#e6dac4', { y: PODIUM / 2, z: -20 }));
        g.push(part(new THREE.BoxGeometry(w, 12, 44), '#9c8a6c', { y: 6, z: -19 }));
        g.push(part(new THREE.BoxGeometry(w, 8, 60), '#d2c2a2', { y: PODIUM + 4, z: -30 }));
        if (gate) {
          g.push(part(new THREE.BoxGeometry(w * 0.42, PODIUM * 0.72, 4), '#1c1612', { y: PODIUM * 0.36, z: 1 }));
          g.push(part(new THREE.CylinderGeometry(w * 0.21, w * 0.21, 4, 14, 1, false, -Math.PI / 2, Math.PI), '#1c1612', { y: PODIUM * 0.72, z: 1, rx: Math.PI / 2 }));
          for (let b = -2; b <= 2; b += 1) g.push(part(new THREE.BoxGeometry(2, PODIUM * 0.7, 2), '#4a3e30', { x: b * w * 0.08, y: PODIUM * 0.36, z: 4 }));
        } else {
          // Marble facing panels.
          g.push(part(new THREE.BoxGeometry(w * 0.7, PODIUM * 0.5, 2), '#f2e8d6', { y: PODIUM * 0.52, z: 1 }));
        }
        // The seats, tier on tier, with a walkway wall between tiers.
        for (let k = 0; k < steps; k += 1) {
          const y = PODIUM + 8 + k * rise;
          const z = -60 - k * run;
          const wall = k > 0 && k % Math.round(steps / tiers) === 0;
          const stone = wall ? '#a8987a' : k % 2 ? '#cdb896' : '#c2ad88';
          g.push(part(new THREE.BoxGeometry(w, rise * (wall ? 1.6 : 1), run + 2), stone, { y: y + rise / 2, z: z - run / 2 }));
          // Dark doorways (vomitoria) where the crowd comes in.
          if (k % Math.round(steps / tiers) === 2 && i % 3 === 1) {
            g.push(part(new THREE.BoxGeometry(w * 0.3, rise * 2.4, 3), '#241c16', { y: y + rise * 1.2, z: z + 1 }));
          }
          if (wall) continue;
          // The crowd on this step.
          const people = Math.max(2, Math.round(w * perStep));
          for (let p = 0; p < people; p += 1) {
            if (rnd() < 0.08) continue; // an empty seat or two
            const lx = -w / 2 + (p + 0.2 + rnd() * 0.6) * (w / people);
            toWorld(f, floorAt(s, f), lx, y + rise + 7, z - run * 0.45, v);
            crowd.push(v.x, v.y, v.z);
            tmp.copy(tunic[Math.floor(rnd() * tunic.length)]!).multiplyScalar(0.75 + rnd() * 0.35);
            cols.push(tmp.r, tmp.g, tmp.b);
            phase.push(rnd());
            ang.push(f.theta);
          }
        }
        // The attic wall on top, with pilasters, small windows and a cornice.
        const ay = PODIUM + 8 + CAVEA_H;
        const az = -60 - CAVEA_D - 20;
        g.push(part(new THREE.BoxGeometry(w, ATTIC, 44), '#dccaa6', { y: ay + ATTIC / 2, z: az }));
        g.push(part(new THREE.BoxGeometry(w + 2, 14, 56), '#c6b28c', { y: ay + ATTIC, z: az }));
        g.push(part(new THREE.BoxGeometry(14, ATTIC, 6), '#e8d8b8', { x: -w / 2 + 7, y: ay + ATTIC / 2, z: az + 23 }));
        if (i % 2 === 0) g.push(part(new THREE.BoxGeometry(w * 0.25, 40, 3), '#3a2e24', { y: ay + ATTIC * 0.55, z: az + 23 }));
        if (i % 2 === 0) g.push(part(new THREE.CylinderGeometry(3, 4, 300, 6), '#7a5a3a', { y: ay + ATTIC + 150, z: az }));
        const geo = merged(g);
        geo.rotateY(f.phi);
        geo.translate(f.x, floorAt(s, f), f.z);
        bits.push(geo);
      });
      const stands = new THREE.Mesh(merged(bits, true), flat());
      stands.receiveShadow = true;
      s.group.add(stands);

      // The crowd: one point each, bobbing, with a wave that runs round the stands.
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(crowd, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
      geo.setAttribute('phase', new THREE.Float32BufferAttribute(phase, 1));
      geo.setAttribute('ang', new THREE.Float32BufferAttribute(ang, 1));
      const mat = new THREE.ShaderMaterial({
        uniforms: { uTime: { value: 0 }, uWave: { value: -1 }, uHaze: { value: new THREE.Color('#e8cb9e') } },
        vertexShader: /* glsl */ `
          attribute vec3 color;
          attribute float phase;
          attribute float ang;
          uniform float uTime;
          uniform float uWave;
          varying vec3 vCol;
          varying float vFog;
          void main() {
            float bob = max(0.0, sin(uTime * (5.0 + phase * 4.0) + phase * 40.0)) * 4.0;
            float wave = exp(-pow((ang - uWave) / 0.09, 2.0));
            vec3 p = position + vec3(0.0, bob + wave * 16.0, 0.0);
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            gl_Position = projectionMatrix * mv;
            gl_PointSize = clamp(14000.0 / -mv.z, 1.5, 11.0);
            vCol = color * (1.0 + wave * 0.35);
            vFog = smoothstep(1500.0, 16000.0, -mv.z) * 0.55;
          }`,
        fragmentShader: /* glsl */ `
          uniform vec3 uHaze;
          varying vec3 vCol;
          varying float vFog;
          void main() {
            vec2 d = gl_PointCoord - 0.5;
            if (dot(d, d) > 0.25) discard;
            gl_FragColor = vec4(mix(vCol, uHaze, vFog), 1.0);
            #include <colorspace_fragment>
          }`,
      });
      const pts = new THREE.Points(geo, mat);
      pts.frustumCulled = false;
      s.group.add(pts);
      s.movers.push((t) => {
        mat.uniforms.uTime!.value = t;
        // A wave every so often, running from one end of the stands to the other.
        const u = (t % 24) / 9;
        mat.uniforms.uWave!.value = u <= 1 ? T0 + (T1 - T0) * u : -1;
      });
      break;
    }
    case 'velarium': {
      // Striped canvas awnings stretched from the masts out over the upper seats.
      const fs = frames(hi);
      const red: THREE.BufferGeometry[] = [];
      const cream: THREE.BufferGeometry[] = [];
      fs.forEach((f, i) => {
        if (f.theta < 0.55 || f.theta > Math.PI - 0.55) return;
        const ay = PODIUM + 8 + CAVEA_H + ATTIC + 150;
        const az = -60 - CAVEA_D - 20;
        const reach = CAVEA_D * 0.62;
        const w = f.w + 1;
        const g = new THREE.PlaneGeometry(w, reach, 1, 4);
        g.rotateX(-Math.PI / 2 + 0.32);
        // Let it sag a little.
        const p = g.getAttribute('position') as THREE.BufferAttribute;
        for (let k = 0; k < p.count; k += 1) {
          const u = (p.getZ(k) / (reach * Math.cos(0.32)) + 0.5);
          p.setY(k, p.getY(k) - Math.sin(u * Math.PI) * 26);
        }
        g.translate(0, ay - reach * 0.5 * Math.sin(0.32), az + reach * 0.5);
        g.rotateY(f.phi);
        g.translate(f.x, floorAt(s, f), f.z);
        (i % 2 ? red : cream).push(g);
      });
      for (const [list, color] of [[red, '#b8322a'], [cream, '#f2e6cc']] as const) {
        if (!list.length) continue;
        const m = new THREE.Mesh(merged(list, true), new THREE.MeshStandardMaterial({ color, roughness: 0.95, side: THREE.DoubleSide }));
        s.group.add(m);
      }
      break;
    }
    case 'emperorBox': {
      // The emperor's box, right in the middle of the far stands: purple canopy, gold eagles.
      const f = frameAt(Math.PI / 2, 0.05);
      const y0 = floorAt(s, f);
      const g: THREE.BufferGeometry[] = [];
      g.push(part(new THREE.BoxGeometry(420, 26, 160), '#efe4d0', { y: PODIUM + 13, z: 40 }));
      g.push(part(new THREE.BoxGeometry(420, 30, 6), '#d8c49c', { y: PODIUM + 41, z: 118 }));
      for (let k = -2; k <= 2; k += 1) {
        g.push(part(new THREE.CylinderGeometry(9, 10, 170, 12), '#f6eedf', { x: k * 95, y: PODIUM + 26 + 85, z: 105 }));
      }
      g.push(part(new THREE.BoxGeometry(460, 22, 190), '#e8dcc4', { y: PODIUM + 210, z: 40 }));
      g.push(part(new THREE.BoxGeometry(470, 40, 200), '#5a1e6a', { y: PODIUM + 236, z: 40 }));
      g.push(part(new THREE.BoxGeometry(472, 6, 202), '#e0b040', { y: PODIUM + 218, z: 40 }));
      // Pediment.
      g.push(part(new THREE.ConeGeometry(250, 70, 4, 1), '#e8dcc4', { y: PODIUM + 290, z: 40, ry: Math.PI / 4, sz: 0.5 }));
      // Gold eagles on poles at each corner.
      for (const sx of [-1, 1]) {
        g.push(part(new THREE.CylinderGeometry(3, 3, 120, 6), '#c89a30', { x: sx * 230, y: PODIUM + 300, z: 120 }));
        g.push(part(new THREE.SphereGeometry(14, 8, 6), '#e0b040', { x: sx * 230, y: PODIUM + 364, z: 120 }));
        g.push(part(new THREE.BoxGeometry(60, 6, 6), '#e0b040', { x: sx * 230, y: PODIUM + 370, z: 120, rz: sx * 0.25 }));
        // Purple drapes hanging off the balcony.
        g.push(part(new THREE.BoxGeometry(70, 90, 3), '#6a2280', { x: sx * 150, y: PODIUM - 20, z: 121 }));
        g.push(part(new THREE.BoxGeometry(72, 6, 4), '#e0b040', { x: sx * 150, y: PODIUM - 64, z: 121 }));
      }
      // The emperor himself, with his guards.
      g.push(part(new THREE.CylinderGeometry(10, 14, 46, 8), '#6a2280', { y: PODIUM + 49, z: 80 }));
      g.push(part(new THREE.SphereGeometry(9, 8, 6), '#e8b890', { y: PODIUM + 80, z: 80 }));
      g.push(part(new THREE.TorusGeometry(9, 2, 4, 10), '#e0b040', { y: PODIUM + 86, z: 80, rx: Math.PI / 2 }));
      g.push(part(new THREE.BoxGeometry(60, 50, 40), '#c8a040', { y: PODIUM + 51, z: 50 }));
      for (const sx of [-1, 1]) {
        g.push(part(new THREE.CylinderGeometry(8, 10, 44, 8), '#a8282a', { x: sx * 120, y: PODIUM + 48, z: 80 }));
        g.push(part(new THREE.SphereGeometry(8, 8, 6), '#b8b8c0', { x: sx * 120, y: PODIUM + 78, z: 80 }));
        g.push(part(new THREE.CylinderGeometry(1.4, 1.4, 110, 4), '#6a4a2a', { x: sx * 132, y: PODIUM + 70, z: 84 }));
      }
      const geo = merged(g, true);
      geo.rotateY(f.phi);
      geo.translate(f.x, y0, f.z);
      s.group.add(new THREE.Mesh(geo, flat()));
      break;
    }
    case 'arenaBanners': {
      // Red banners on the podium wall and hanging from the attic, stirring in the breeze.
      const mat = new THREE.MeshStandardMaterial({ map: banner(), roughness: 0.9, side: THREE.DoubleSide, transparent: true, alphaTest: 0.5 });
      const flags: { m: THREE.Mesh; phase: number }[] = [];
      const fs = frames(hi);
      fs.forEach((f, i) => {
        if (i % 3 !== 0) return;
        for (const [y, z, size] of [[PODIUM - 2, 3, 1], [PODIUM + 8 + CAVEA_H + ATTIC - 10, -60 - CAVEA_D + 4, 1.7]] as const) {
          const m = new THREE.Mesh(new THREE.PlaneGeometry(40 * size, 120 * size), mat);
          m.geometry.translate(0, -60 * size, 0);
          toWorld(f, floorAt(s, f), 0, y, z, v);
          m.position.copy(v);
          m.rotation.y = f.phi;
          s.group.add(m);
          flags.push({ m, phase: rnd() * 6 });
        }
      });
      s.movers.push((t) => {
        for (const fl of flags) fl.m.rotation.x = Math.sin(t * 1.3 + fl.phase) * 0.08;
      });
      break;
    }
    case 'braziers': {
      // Bronze fire bowls along the top of the podium wall, burning and flickering.
      const fs = frames(hi);
      const g: THREE.BufferGeometry[] = [];
      const fires: THREE.Sprite[] = [];
      fs.forEach((f, i) => {
        if (i % 4 !== 1) return;
        const y0 = floorAt(s, f);
        const parts: THREE.BufferGeometry[] = [
          part(new THREE.CylinderGeometry(6, 9, 44, 8), '#7a5a30', { y: PODIUM + 30 }),
          part(new THREE.CylinderGeometry(22, 9, 16, 12), '#9a6e34', { y: PODIUM + 60 }),
          part(new THREE.ConeGeometry(14, 30, 7), '#ffb02e', { y: PODIUM + 80 }),
          part(new THREE.ConeGeometry(8, 22, 6), '#fff0a0', { y: PODIUM + 76, x: 3 }),
        ];
        const geo = merged(parts);
        geo.rotateY(f.phi);
        geo.translate(f.x, y0, f.z);
        toWorld(f, y0, 0, PODIUM + 84, -20, v);
        g.push(geo);
        fires.push(s.glowSprite(v.x, v.y, v.z + 4, 170, '#ff9a3a', 0.55));
      });
      if (g.length) {
        const m = new THREE.Mesh(merged(g, true), flat());
        (m.material as THREE.MeshStandardMaterial).emissive = new THREE.Color('#3a1404');
        s.group.add(m);
      }
      s.movers.push((t) => {
        fires.forEach((sp, i) => {
          sp.material.opacity = 0.45 + Math.sin(t * 9 + i * 1.7) * 0.08 + Math.sin(t * 23 + i) * 0.05;
          sp.scale.setScalar(160 + Math.sin(t * 7 + i) * 18);
        });
      });
      break;
    }
    case 'arenaStatues': {
      // Statues of champions on tall plinths, standing on the podium wall.
      const g: THREE.BufferGeometry[] = [];
      const at = [0.42, 0.85, 1.22, 1.92, 2.29, 2.72];
      at.forEach((theta, i) => {
        const f = frameAt(theta, 0.05);
        const y0 = floorAt(s, f);
        const bronze = i % 2 ? '#a8743c' : '#ece4d6';
        const p: THREE.BufferGeometry[] = [
          part(new THREE.BoxGeometry(60, 60, 60), '#d8c8a8', { y: PODIUM + 30, z: 30 }),
          part(new THREE.BoxGeometry(70, 10, 70), '#c4b08a', { y: PODIUM + 62, z: 30 }),
          part(new THREE.CylinderGeometry(7, 8, 60, 8), bronze, { x: -9, y: PODIUM + 98, z: 30 }),
          part(new THREE.CylinderGeometry(7, 8, 60, 8), bronze, { x: 9, y: PODIUM + 98, z: 30 }),
          part(new THREE.CylinderGeometry(18, 13, 64, 10), bronze, { y: PODIUM + 158, z: 30 }),
          part(new THREE.SphereGeometry(12, 10, 8), bronze, { y: PODIUM + 203, z: 30 }),
          part(new THREE.ConeGeometry(12, 22, 8), bronze, { y: PODIUM + 216, z: 30 }),
          part(new THREE.CylinderGeometry(5, 5, 54, 6), bronze, { x: 25, y: PODIUM + 175, z: 30, rz: -0.9 }),
          part(new THREE.CylinderGeometry(2, 2, 170, 5), bronze, { x: 46, y: PODIUM + 180, z: 30 }),
          part(new THREE.ConeGeometry(5, 18, 5), bronze, { x: 46, y: PODIUM + 272, z: 30 }),
          part(new THREE.CylinderGeometry(26, 26, 5, 16), bronze, { x: -26, y: PODIUM + 150, z: 40, rx: Math.PI / 2 }),
        ];
        const geo = merged(p);
        geo.rotateY(f.phi);
        geo.translate(f.x, y0, f.z);
        g.push(geo);
      });
      const m = new THREE.Mesh(merged(g, true), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.25, flatShading: true }));
      m.castShadow = true;
      s.group.add(m);
      break;
    }
    case 'romanCity': {
      // The city beyond the arena: temples with columns and red roofs, houses, and cypress trees on the hills.
      const temple = (x: number, z: number, k: number) => {
        const g: THREE.BufferGeometry[] = [];
        const w = 340;
        const d = 220;
        for (let st = 0; st < 3; st += 1) g.push(part(new THREE.BoxGeometry(w + 60 - st * 20, 16, d + 60 - st * 20), '#e2d6c0', { y: 8 + st * 16 }));
        for (let c = 0; c < 8; c += 1) g.push(part(new THREE.CylinderGeometry(11, 13, 160, 8), '#f2ead8', { x: -w / 2 + 20 + c * ((w - 40) / 7), y: 48 + 80, z: d / 2 - 10 }));
        g.push(part(new THREE.BoxGeometry(w - 40, 150, d - 60), '#d8c8aa', { y: 48 + 75, z: -20 }));
        g.push(part(new THREE.BoxGeometry(w + 10, 22, d + 10), '#e8dcc6', { y: 218 }));
        g.push(part(new THREE.ConeGeometry(w * 0.72, 90, 4, 1), '#b0482c', { y: 274, ry: Math.PI / 4, sz: d / w }));
        s.add(merged(g, true), x, z, { s: k, dy: -10 });
      };
      const house = (x: number, z: number, k: number) => {
        const g: THREE.BufferGeometry[] = [
          part(new THREE.BoxGeometry(180, 110, 140), '#e8d8b8', { y: 55 }),
          part(new THREE.ConeGeometry(140, 60, 4, 1), '#b8502e', { y: 140, ry: Math.PI / 4, sz: 0.8 }),
          part(new THREE.BoxGeometry(30, 50, 4), '#5a3a28', { y: 25, z: 71 }),
        ];
        s.add(merged(g, true), x, z, { s: k, ry: rnd() * 0.6 - 0.3, dy: -8 });
      };
      for (const [x, z, k] of [[-3400, -9200, 3.4], [CX + 200, -12500, 4.2], [CX + 4600, -9800, 3.6], [11000, -11000, 3.8], [-6400, -12000, 3.2]] as const) temple(x, z, k);
      for (let i = 0; i < (hi ? 40 : 22); i += 1) house(-7000 + rnd() * 21000, -8000 - rnd() * 6000, 2.4 + rnd() * 1.6);
      const trees: THREE.BufferGeometry[] = [];
      for (let i = 0; i < (hi ? 60 : 30); i += 1) {
        const x = -8000 + rnd() * 23000;
        const z = -6500 - rnd() * 8000;
        const k = 3 + rnd() * 2.5;
        const y = s.landY(x, z);
        trees.push(jitter(part(new THREE.SphereGeometry(16 * k, 8, 8), '#2f4a2a', { x, y: y + 70 * k, z, sy: 4.2 }), 1.4 * k, i));
      }
      s.group.add(new THREE.Mesh(merged(trees, true), flat()));
      break;
    }
    case 'aqueduct': {
      // Two tiers of arches marching across the far hills.
      const g: THREE.BufferGeometry[] = [];
      const z = -7200;
      const y = Math.min(...[-4000, 0, 4000, 8000].map((x) => s.landY(x, z))) - 40;
      const span = 260;
      for (let x = -6000; x <= 11500; x += span) {
        for (const [h, w, yy] of [[420, 46, 0], [240, 34, 420]] as const) {
          g.push(part(new THREE.BoxGeometry(w, h, 60), '#cbb592', { x, y: y + yy + h / 2, z }));
          g.push(part(new THREE.BoxGeometry(span, 30, 62), '#d6c29e', { x: x + span / 2, y: y + yy + h - 15, z }));
        }
        g.push(part(new THREE.BoxGeometry(span, 26, 70), '#c0aa86', { x: x + span / 2, y: y + 673, z }));
      }
      s.group.add(new THREE.Mesh(merged(g, true), flat()));
      break;
    }
    case 'eagles': {
      // Big birds of prey circling high over the arena.
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute([-40, 6, 0, -8, 0, 4, -8, 0, -4, 40, 6, 0, 8, 0, 4, 8, 0, -4, 0, 0, 10, -6, 0, -14, 6, 0, -14], 3));
      geo.setIndex([0, 1, 2, 3, 5, 4, 6, 7, 8, 1, 4, 6]);
      geo.computeVertexNormals();
      const mat = new THREE.MeshBasicMaterial({ color: '#3a2a1e', side: THREE.DoubleSide });
      const birds: { m: THREE.Mesh; r: number; y: number; sp: number; ph: number }[] = [];
      const top = -s.groundRef.averageSurface;
      for (let i = 0; i < 4; i += 1) {
        const m = new THREE.Mesh(geo, mat);
        s.group.add(m);
        birds.push({ m, r: 700 + rnd() * 900, y: top + 1300 + rnd() * 600, sp: 0.08 + rnd() * 0.06, ph: rnd() * 6 });
      }
      s.movers.push((t) => {
        for (const b of birds) {
          const a = t * b.sp + b.ph;
          b.m.position.set(CX + Math.cos(a) * b.r * 1.8, b.y + Math.sin(t * 0.7 + b.ph) * 30, -1600 + Math.sin(a) * b.r * 0.6);
          b.m.rotation.y = -a;
          b.m.rotation.z = Math.sin(t * 2 + b.ph) * 0.15;
        }
      });
      break;
    }
  }
}
