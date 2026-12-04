import * as THREE from 'three';

export interface Spawn {
  x: number; y: number; z: number;
  vx?: number; vy?: number; vz?: number;
  life: number;
  size: [number, number];
  alpha: [number, number];
  color: THREE.Color;
  /** Colour it turns to by the end of its life. */
  color1?: THREE.Color;
  /** Upward acceleration (negative falls). */
  gravity?: number;
  /** Fraction of speed lost per second. */
  drag?: number;
  /** 1 = soft blob (fire, smoke), 0 = crisp dot (sparks, confetti). */
  soft?: number;
}

const VERT = /* glsl */ `
  attribute vec3 pcolor;
  attribute float palpha;
  attribute float psize;
  attribute float psoft;
  uniform float uScale;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vSoft;
  void main() {
    vColor = pcolor;
    vAlpha = palpha;
    vSoft = psoft;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = psize * uScale / max(1.0, -mv.z);
    gl_Position = projectionMatrix * mv;
  }`;

const FRAG = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  varying float vSoft;
  void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    if (d > 1.0) discard;
    float soft = pow(1.0 - d * d, 1.6);
    float hard = 1.0 - smoothstep(0.7, 1.0, d);
    float a = mix(hard, soft, vSoft) * vAlpha;
    gl_FragColor = vec4(vColor, a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

export function pointsMaterial(additive: boolean): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uScale: { value: 400 } },
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    fog: false,
  });
}

/**
 * A pool of camera-facing particles drawn in one call. Fire and sparks use an additive pool
 * (they glow), smoke and dust a normal one. When the pool is full the oldest particle is reused.
 */
export class Particles {
  readonly points: THREE.Points;
  private readonly max: number;
  private cursor = 0;
  private readonly pos: Float32Array;
  private readonly col: Float32Array;
  private readonly alpha: Float32Array;
  private readonly size: Float32Array;
  private readonly softA: Float32Array;
  private readonly vel: Float32Array;
  private readonly c0: Float32Array;
  private readonly c1: Float32Array;
  private readonly life: Float32Array;
  private readonly age: Float32Array;
  private readonly s01: Float32Array;
  private readonly a01: Float32Array;
  private readonly grav: Float32Array;
  private readonly drag: Float32Array;
  private live = 0;

  constructor(max: number, additive: boolean) {
    this.max = max;
    this.pos = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    this.alpha = new Float32Array(max);
    this.size = new Float32Array(max);
    this.softA = new Float32Array(max);
    this.vel = new Float32Array(max * 3);
    this.c0 = new Float32Array(max * 3);
    this.c1 = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.age = new Float32Array(max);
    this.s01 = new Float32Array(max * 2);
    this.a01 = new Float32Array(max * 2);
    this.grav = new Float32Array(max);
    this.drag = new Float32Array(max);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('pcolor', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('palpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('psize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('psoft', new THREE.BufferAttribute(this.softA, 1).setUsage(THREE.DynamicDrawUsage));
    this.points = new THREE.Points(geo, pointsMaterial(additive));
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 3 : 2;
  }

  setScale(pixelsPerUnitAtOne: number): void {
    (this.points.material as THREE.ShaderMaterial).uniforms.uScale!.value = pixelsPerUnitAtOne;
  }

  spawn(s: Spawn): void {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.max;
    if (this.life[i]! <= 0) this.live += 1;
    this.pos[i * 3] = s.x;
    this.pos[i * 3 + 1] = s.y;
    this.pos[i * 3 + 2] = s.z;
    this.vel[i * 3] = s.vx ?? 0;
    this.vel[i * 3 + 1] = s.vy ?? 0;
    this.vel[i * 3 + 2] = s.vz ?? 0;
    const a = s.color;
    const b = s.color1 ?? s.color;
    this.c0[i * 3] = a.r; this.c0[i * 3 + 1] = a.g; this.c0[i * 3 + 2] = a.b;
    this.c1[i * 3] = b.r; this.c1[i * 3 + 1] = b.g; this.c1[i * 3 + 2] = b.b;
    this.life[i] = s.life;
    this.age[i] = 0;
    this.s01[i * 2] = s.size[0];
    this.s01[i * 2 + 1] = s.size[1];
    this.a01[i * 2] = s.alpha[0];
    this.a01[i * 2 + 1] = s.alpha[1];
    this.grav[i] = s.gravity ?? 0;
    this.drag[i] = s.drag ?? 0;
    this.softA[i] = s.soft ?? 1;
  }

  update(dt: number): void {
    if (this.live === 0) return;
    let live = 0;
    for (let i = 0; i < this.max; i += 1) {
      const life = this.life[i]!;
      if (life <= 0) continue;
      const age = this.age[i]! + dt;
      if (age >= life) {
        this.life[i] = 0;
        this.size[i] = 0;
        this.alpha[i] = 0;
        continue;
      }
      live += 1;
      this.age[i] = age;
      const k = Math.max(0, 1 - this.drag[i]! * dt);
      const j = i * 3;
      this.vel[j + 1] += this.grav[i]! * dt;
      this.vel[j] *= k;
      this.vel[j + 1] *= k;
      this.vel[j + 2] *= k;
      this.pos[j] += this.vel[j]! * dt;
      this.pos[j + 1] += this.vel[j + 1]! * dt;
      this.pos[j + 2] += this.vel[j + 2]! * dt;
      const t = age / life;
      const grow = 1 - (1 - t) * (1 - t);
      this.size[i] = this.s01[i * 2]! + (this.s01[i * 2 + 1]! - this.s01[i * 2]!) * grow;
      const fadeIn = Math.min(1, t * 14);
      this.alpha[i] = (this.a01[i * 2]! + (this.a01[i * 2 + 1]! - this.a01[i * 2]!) * t) * fadeIn;
      this.col[j] = this.c0[j]! + (this.c1[j]! - this.c0[j]!) * t;
      this.col[j + 1] = this.c0[j + 1]! + (this.c1[j + 1]! - this.c0[j + 1]!) * t;
      this.col[j + 2] = this.c0[j + 2]! + (this.c1[j + 2]! - this.c0[j + 2]!) * t;
    }
    this.live = live;
    const g = this.points.geometry;
    for (const name of ['position', 'pcolor', 'palpha', 'psize', 'psoft']) (g.getAttribute(name) as THREE.BufferAttribute).needsUpdate = true;
  }

  dispose(): void {
    this.points.geometry.dispose();
    (this.points.material as THREE.Material).dispose();
  }
}
