import * as THREE from 'three';
import { mulberry32 } from '../game/rng';
import type { MapArt } from '../terrain/mapArt';
import { canvasTexture } from './textures';

const SKY_RADIUS = 40000;

/**
 * A big sphere around the camera with a painted gradient and a glowing sun.
 * The sun you see sits in the back of the scene; the light that casts shadows comes
 * from the front left, so tanks are lit from the side you look at (an old stage trick).
 */
export function makeSky(art: MapArt): THREE.Mesh {
  const s = art.sky;
  const sunDir = new THREE.Vector3(s.sunAt.x * 0.9, s.sunAt.y, -1).normalize();
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uZenith: { value: new THREE.Color(s.zenith) },
      uUpper: { value: new THREE.Color(s.upper) },
      uHorizon: { value: new THREE.Color(s.horizon) },
      uGlow: { value: new THREE.Color(s.sunGlow) },
      uSun: { value: sunDir },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position = p.xyww;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uZenith; uniform vec3 uUpper; uniform vec3 uHorizon; uniform vec3 uGlow; uniform vec3 uSun;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float h = d.y;
        vec3 col = mix(uHorizon, uUpper, smoothstep(0.0, 0.28, h));
        col = mix(col, uZenith, smoothstep(0.25, 0.85, h));
        col = mix(col, uHorizon * 0.92, smoothstep(0.0, -0.2, h));
        float sd = max(dot(d, uSun), 0.0);
        col += uGlow * (pow(sd, 6.0) * 0.35 + pow(sd, 60.0) * 0.6);
        col = mix(col, uGlow * 2.6, smoothstep(0.99955, 0.9998, sd));
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(SKY_RADIUS, 48, 24), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return mesh;
}

/** Soft puffy clouds as camera-facing sprites far behind the battlefield. They drift with the wind. */
export class Clouds {
  readonly group = new THREE.Group();
  private readonly sprites: { s: THREE.Sprite; speed: number }[] = [];
  private readonly tex: THREE.CanvasTexture;
  private readonly span: number;

  constructor(art: MapArt, count: number, private readonly center: number) {
    const rnd = mulberry32(911);
    this.tex = canvasTexture(256, 128, (c) => {
      for (let i = 0; i < 22; i += 1) {
        const x = 40 + rnd() * 176;
        const y = 70 + (rnd() - 0.5) * 30 - Math.sin(((x - 40) / 176) * Math.PI) * 22;
        const r = 18 + rnd() * 26 * Math.sin(((x - 40) / 176) * Math.PI);
        const g = c.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, 'rgba(255,255,255,0.9)');
        g.addColorStop(1, 'rgba(255,255,255,0)');
        c.fillStyle = g;
        c.fillRect(0, 0, 256, 128);
      }
    });
    this.span = 26000;
    for (let i = 0; i < count; i += 1) {
      const mat = new THREE.SpriteMaterial({
        map: this.tex,
        color: new THREE.Color(art.clouds.color),
        transparent: true,
        opacity: art.clouds.opacity * (0.6 + rnd() * 0.4),
        depthWrite: false,
        fog: false,
      });
      const s = new THREE.Sprite(mat);
      const w = 2600 + rnd() * 3200;
      s.scale.set(w, w * 0.42, 1);
      s.position.set(center + (rnd() - 0.5) * this.span, 1100 + rnd() * 2200, -9000 - rnd() * 9000);
      s.renderOrder = -5;
      this.group.add(s);
      this.sprites.push({ s, speed: 0.6 + rnd() * 0.8 });
    }
  }

  update(dt: number, wind: number): void {
    const v = 14 + wind * 9;
    for (const c of this.sprites) {
      c.s.position.x += v * c.speed * dt;
      const off = c.s.position.x - this.center;
      if (off > this.span / 2) c.s.position.x -= this.span;
      if (off < -this.span / 2) c.s.position.x += this.span;
    }
  }

  dispose(): void {
    this.tex.dispose();
    for (const c of this.sprites) c.s.material.dispose();
  }
}
