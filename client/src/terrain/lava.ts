import * as THREE from 'three';
import { FRONT_Z, WALK_OFFSET } from '../game/space';
import { WORLD } from '@irondune/shared';
import { mulberry32 } from '../game/rng';
import { softDotTexture } from '../render/textures';
import { GROUND_X0, GROUND_X1 } from './Ground';

/** v2.0 Lava Lake: a fountain of lava that bursts up from the lake now and then. */
interface Geyser { x: number; z: number; wait: number; vel: Float32Array; glow: THREE.Sprite }
const GEYSER_DROPS = 36;

const FLOW = /* glsl */ `
  uniform float uTime;
  varying vec2 vP;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float vnoise(vec2 p) {
    vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  float fbm(vec2 p) {
    float s = 0.0; float a = 0.5;
    for (int i = 0; i < 4; i++) { s += vnoise(p) * a; p = p * 2.1 + vec2(1.7, 9.2); a *= 0.5; }
    return s;
  }
  vec3 lava(vec2 p) {
    vec2 q = p / 90.0;
    float t = uTime * 0.12;
    float n = fbm(q + vec2(t, t * 0.6) + fbm(q * 0.7 - t) * 1.4);
    // Dark cooled crust in cracks of bright molten rock.
    float crust = smoothstep(0.42, 0.62, n);
    vec3 hot = mix(vec3(1.0, 0.86, 0.35), vec3(1.0, 0.38, 0.06), smoothstep(0.2, 0.45, n));
    vec3 col = mix(hot * 2.4, vec3(0.16, 0.05, 0.03), crust);
    return col * (0.85 + 0.15 * sin(uTime * 2.0 + p.x * 0.01));
  }
`;

/**
 * Volcano: a sheet of molten rock that fills every hollow below the lava line, with a glowing
 * front edge where the ground is cut away. It creeps up after each eruption.
 */
export class Lava {
  readonly group = new THREE.Group();
  private readonly mats: THREE.ShaderMaterial[] = [];
  private shownY: number;
  private readonly light: THREE.PointLight;

  private readonly geysers: Geyser[] = [];
  private drops: THREE.Points | null = null;
  private readonly rnd = mulberry32(606);

  /**
   * `lake` (v2.0 Lava Lake): the lava is a lake that runs on far behind the battlefield to the
   * horizon, darkening into a cooled crust in the distance, with geysers bursting from it.
   */
  constructor(startY: number, lake = false, haze = '#4e1e14') {
    this.shownY = startY;
    const top = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uFar: { value: lake ? 1 : 0 }, uHaze: { value: new THREE.Color(haze) } },
      vertexShader: /* glsl */ `
        varying vec2 vP;
        void main() {
          vec4 w = modelMatrix * vec4(position, 1.0);
          vP = w.xz;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: FLOW + /* glsl */ `
        uniform float uFar;
        uniform vec3 uHaze;
        void main() {
          // The lake is huge: dimmer than the volcano's pools, or it would blind everything.
          vec3 c = lava(vP) * mix(1.0, 0.5, uFar);
          // Far out on the lake the glow settles into dark crust and haze.
          float far = uFar * smoothstep(1800.0, 26000.0, -vP.y);
          c = mix(c, uHaze * 1.4, far * 0.8);
          gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
        }`,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    });
    const front = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 } },
      vertexShader: /* glsl */ `
        varying vec2 vP;
        varying float vDepth;
        void main() {
          vec4 w = modelMatrix * vec4(position, 1.0);
          vP = vec2(w.x, w.y * 3.0);
          vDepth = uv.y;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: FLOW + /* glsl */ `
        varying float vDepth;
        void main() {
          vec3 c = lava(vP) * mix(1.0, 0.18, smoothstep(0.0, 1.0, 1.0 - vDepth));
          gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
        }`,
    });
    this.mats.push(top, front);
    const w = GROUND_X1 - GROUND_X0;
    const deep = lake ? 40000 : 4000;
    const wide = lake ? 70000 : w;
    const sheet = new THREE.Mesh(new THREE.PlaneGeometry(wide, deep), top);
    sheet.rotation.x = -Math.PI / 2;
    sheet.position.set((GROUND_X0 + GROUND_X1) / 2, 0, FRONT_Z - deep / 2 - 0.5);
    const edge = new THREE.Mesh(new THREE.PlaneGeometry(w, 420), front);
    edge.position.set((GROUND_X0 + GROUND_X1) / 2, -210, FRONT_Z - 0.5);
    this.group.add(sheet, edge);
    // The lava lights the ground and tanks near it from below.
    this.light = new THREE.PointLight('#ff6a20', 5000, 3000, 1.4);
    this.light.position.set(1800, 140, -120);
    this.group.add(this.light);
    if (lake) this.makeGeysers();
    this.place();
  }

  private makeGeysers(): void {
    const spots: [number, number][] = [[-420, -380], [380, -700], [-150, -1250], [820, -1500], [-900, -1900], [1500, -2600], [-1700, -2300]];
    const n = spots.length * GEYSER_DROPS;
    const pos = new Float32Array(n * 3).fill(-9999);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.drops = new THREE.Points(geo, new THREE.PointsMaterial({
      map: softDotTexture(), color: '#ffb04a', size: 22, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    this.drops.frustumCulled = false;
    this.group.add(this.drops);
    for (const [dx, z] of spots) {
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: softDotTexture(), color: '#ff7a1e', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
      glow.scale.setScalar(220);
      glow.position.set(WORLD.width / 2 + dx, 20, z);
      this.group.add(glow);
      this.geysers.push({ x: WORLD.width / 2 + dx, z, wait: 1 + this.rnd() * 8, vel: new Float32Array(GEYSER_DROPS * 3), glow });
    }
  }

  private stepGeysers(dt: number): void {
    if (!this.drops) return;
    const attr = this.drops.geometry.getAttribute('position') as THREE.BufferAttribute;
    const pos = attr.array as Float32Array;
    this.geysers.forEach((g, gi) => {
      g.wait -= dt;
      const at = gi * GEYSER_DROPS * 3;
      if (g.wait <= 0) {
        // Burst: every drop flies up from the lake surface.
        g.wait = 5 + this.rnd() * 9;
        const power = 300 + this.rnd() * 350;
        for (let k = 0; k < GEYSER_DROPS; k += 1) {
          pos[at + k * 3] = g.x + (this.rnd() - 0.5) * 20;
          pos[at + k * 3 + 1] = 0;
          pos[at + k * 3 + 2] = g.z + (this.rnd() - 0.5) * 20;
          g.vel[k * 3] = (this.rnd() - 0.5) * 140;
          g.vel[k * 3 + 1] = power * (0.6 + this.rnd() * 0.6);
          g.vel[k * 3 + 2] = (this.rnd() - 0.5) * 100;
        }
        g.glow.material.opacity = 0.9;
      }
      g.glow.material.opacity = Math.max(0.12, g.glow.material.opacity - dt * 0.5);
      for (let k = 0; k < GEYSER_DROPS; k += 1) {
        const i = at + k * 3;
        if (pos[i + 1]! < -100) continue;
        g.vel[k * 3 + 1] -= 620 * dt;
        pos[i] += g.vel[k * 3]! * dt;
        pos[i + 1] += g.vel[k * 3 + 1]! * dt;
        pos[i + 2] += g.vel[k * 3 + 2]! * dt;
        if (pos[i + 1]! < 0) pos[i + 1] = -9999; // back into the lake
      }
    });
    attr.needsUpdate = true;
  }

  private place(): void {
    this.group.position.y = -(this.shownY - WALK_OFFSET);
  }

  /** `lavaY` is the server's lava line (y down). `x` keeps the glow light near the action. */
  update(dt: number, lavaY: number, x: number): void {
    this.shownY += (lavaY - this.shownY) * (1 - Math.exp(-dt * 0.8));
    this.place();
    const t = performance.now() / 1000;
    for (const m of this.mats) m.uniforms.uTime!.value = t;
    this.light.position.x = x;
    this.light.intensity = 5000 * (1 + Math.sin(t * 3.1) * 0.12 + Math.sin(t * 7.3) * 0.05);
    this.stepGeysers(dt);
  }

  /** The lava line as it is drawn right now (y down): it eases toward the server's. */
  get level(): number {
    return this.shownY;
  }

  dispose(): void {
    for (const m of this.mats) m.dispose();
    this.drops?.geometry.dispose();
  }
}
