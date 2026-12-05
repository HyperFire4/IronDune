import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import type { Quality } from '../game/quality';
import type { MapArt } from '../terrain/mapArt';
import { makeSky } from './sky';

export const FOV = 30;

/**
 * The 3D canvas: renderer, scene, camera, lights and (on High) the glow pass.
 * Owns nothing about the game; the battle view puts things in `scene` and moves `camera`.
 */
export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly sun: THREE.DirectionalLight;
  readonly canvas: HTMLCanvasElement;
  private readonly rim: THREE.DirectionalLight;
  private readonly sky: THREE.Mesh;
  private readonly composer: EffectComposer | null = null;
  private readonly bloom: UnrealBloomPass | null = null;
  private readonly sunDir: THREE.Vector3;
  private width = 1;
  private height = 1;

  constructor(parent: HTMLElement, readonly quality: Quality, art: MapArt) {
    this.renderer = new THREE.WebGLRenderer({
      antialias: quality.antialias && !quality.bloom, // the glow pass does its own multisampling
      powerPreference: 'high-performance',
      alpha: false,
      stencil: false,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, quality.pixelRatio));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = art.light.exposure;
    this.renderer.shadowMap.enabled = quality.shadows;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.canvas = this.renderer.domElement;
    this.canvas.style.display = 'block';
    this.canvas.style.touchAction = 'none';
    parent.appendChild(this.canvas);

    this.camera = new THREE.PerspectiveCamera(FOV, 1, 20, 90000);
    this.scene.background = new THREE.Color(art.haze);
    this.scene.fog = new THREE.Fog(art.haze, 3000, 20000);

    this.sky = makeSky(art);
    this.scene.add(this.sky);

    const L = art.light;
    this.sunDir = new THREE.Vector3(...L.sunDir).normalize();
    this.sun = new THREE.DirectionalLight(L.sun, L.sunIntensity);
    this.sun.castShadow = quality.shadows;
    if (quality.shadows) {
      const sh = this.sun.shadow;
      sh.mapSize.set(quality.shadowMapSize, quality.shadowMapSize);
      sh.bias = -0.0004;
      sh.normalBias = 1.2;
      sh.radius = 3;
      sh.camera.near = 10;
      sh.camera.far = 6000;
    }
    this.scene.add(this.sun, this.sun.target);
    this.rim = new THREE.DirectionalLight(L.rim, L.rimIntensity);
    this.rim.position.set(0.5, 0.45, -1).multiplyScalar(1000);
    this.scene.add(this.rim);
    this.scene.add(new THREE.HemisphereLight(L.skyFill, L.groundFill, L.fillIntensity));

    if (quality.bloom) {
      const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
      this.composer = new EffectComposer(this.renderer, target);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.5, 0.55, L.bloomThreshold ?? 0.92);
      this.composer.addPass(this.bloom);
      this.composer.addPass(new OutputPass());
    }
  }

  get size(): { width: number; height: number } {
    return { width: this.width, height: this.height };
  }

  resize(width: number, height: number): void {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.renderer.setSize(this.width, this.height, false);
    this.canvas.style.width = `${this.width}px`;
    this.canvas.style.height = `${this.height}px`;
    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();
    if (this.composer) {
      this.composer.setPixelRatio(this.renderer.getPixelRatio());
      this.composer.setSize(this.width, this.height);
      // Glow at half resolution: it is blurry anyway, and it halves the cost.
      this.bloom?.resolution.set(this.width / 2, this.height / 2);
    }
  }

  /**
   * Keeps the shadow box on what the camera sees, so the shadow map's pixels are spent there.
   * `cx, cy` is the middle of the view in 3D, `half` how far it reaches sideways.
   */
  focus(cx: number, cy: number, half: number, cameraDistance: number): void {
    const reach = Math.min(2200, half * 1.15 + 160);
    this.sun.target.position.set(cx, cy, -80);
    this.sun.position.copy(this.sun.target.position).addScaledVector(this.sunDir, 2600);
    if (this.quality.shadows) {
      const c = this.sun.shadow.camera;
      c.left = -reach;
      c.right = reach;
      c.top = reach * 0.8;
      c.bottom = -reach * 0.8;
      c.updateProjectionMatrix();
    }
    this.sky.position.copy(this.camera.position);
    const fog = this.scene.fog as THREE.Fog;
    fog.near = cameraDistance + 900;
    fog.far = cameraDistance + 16000;
  }

  render(): void {
    if (this.composer) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
      for (const mat of mats) {
        for (const v of Object.values(mat)) if (v instanceof THREE.Texture) v.dispose();
        mat.dispose();
      }
    });
    this.composer?.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.canvas.remove();
  }
}
