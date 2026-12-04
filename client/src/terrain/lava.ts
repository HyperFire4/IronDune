import * as THREE from 'three';
import { FRONT_Z, WALK_OFFSET } from '../game/space';
import { GROUND_X0, GROUND_X1 } from './Ground';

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

  constructor(startY: number) {
    this.shownY = startY;
    const top = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 } },
      vertexShader: /* glsl */ `
        varying vec2 vP;
        void main() {
          vec4 w = modelMatrix * vec4(position, 1.0);
          vP = w.xz;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: FLOW + /* glsl */ `
        void main() {
          gl_FragColor = vec4(lava(vP), 1.0);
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
    const sheet = new THREE.Mesh(new THREE.PlaneGeometry(w, 4000), top);
    sheet.rotation.x = -Math.PI / 2;
    sheet.position.set((GROUND_X0 + GROUND_X1) / 2, 0, FRONT_Z - 2000.5);
    const edge = new THREE.Mesh(new THREE.PlaneGeometry(w, 420), front);
    edge.position.set((GROUND_X0 + GROUND_X1) / 2, -210, FRONT_Z - 0.5);
    this.group.add(sheet, edge);
    // The lava lights the ground and tanks near it from below.
    this.light = new THREE.PointLight('#ff6a20', 5000, 3000, 1.4);
    this.light.position.set(1800, 140, -120);
    this.group.add(this.light);
    this.place();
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
  }

  dispose(): void {
    for (const m of this.mats) m.dispose();
  }
}
