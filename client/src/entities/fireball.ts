import * as THREE from 'three';

const NOISE = /* glsl */ `
  float hash3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float vnoise(vec3 x) {
    vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash3(i), hash3(i + vec3(1,0,0)), f.x), mix(hash3(i + vec3(0,1,0)), hash3(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(hash3(i + vec3(0,0,1)), hash3(i + vec3(1,0,1)), f.x), mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
  float fbm3(vec3 p) { return vnoise(p) * 0.55 + vnoise(p * 2.1) * 0.3 + vnoise(p * 4.3) * 0.15; }
`;

/**
 * A billowing ball of fire that cools into smoke: a sphere pushed out by noise, coloured by heat.
 * The hot part is brighter than white, so the glow pass makes it bloom on High.
 */
export function fireballMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    fog: false,
    uniforms: {
      uT: { value: 0 },
      uSeed: { value: 0 },
      uHot: { value: new THREE.Color('#ffe8a8') },
      uSmoke: { value: new THREE.Color('#2e2a27') },
      uOpacity: { value: 1 },
    },
    vertexShader: /* glsl */ `
      uniform float uT; uniform float uSeed;
      varying float vN; varying float vFacing;
      ${NOISE}
      void main() {
        float n = fbm3(position * 1.7 + vec3(uSeed, uSeed * 0.7, uT * 2.5));
        vN = n;
        vec3 p = position * (0.78 + n * 0.55);
        p.y += max(0.0, position.y) * uT * 0.35;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vec3 nv = normalize(normalMatrix * normal);
        vFacing = abs(dot(nv, normalize(-mv.xyz)));
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uT; uniform vec3 uHot; uniform vec3 uSmoke; uniform float uOpacity;
      varying float vN; varying float vFacing;
      void main() {
        float heat = clamp(0.95 - uT * 1.5 + (vN - 0.5) * 1.1 + vFacing * 0.2, 0.0, 1.0);
        vec3 c = mix(uSmoke, vec3(0.55, 0.12, 0.03), smoothstep(0.08, 0.3, heat));
        c = mix(c, vec3(1.0, 0.42, 0.08), smoothstep(0.3, 0.55, heat));
        c = mix(c, uHot, smoothstep(0.62, 0.95, heat));
        c *= 1.0 + 1.4 * smoothstep(0.5, 1.0, heat);
        // Hot fire is solid; as it cools it thins out and the smoke particles take over.
        float a = uOpacity * smoothstep(0.05, 0.45, vFacing) * (1.0 - smoothstep(0.35, 0.85, uT)) * mix(0.35, 1.0, smoothstep(0.15, 0.45, heat));
        gl_FragColor = vec4(c, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

/** A flat shockwave ring lying on the ground. It fades out before the cut edge of the ground. */
export function ringMaterial(frontZ: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
    uniforms: { uColor: { value: new THREE.Color('#fff0c8') }, uAlpha: { value: 1 }, uFront: { value: frontZ } },
    vertexShader: /* glsl */ `
      varying vec2 vL; varying float vZ;
      void main() {
        vL = position.xy;
        vec4 w = modelMatrix * vec4(position, 1.0);
        vZ = w.z;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uAlpha; uniform float uFront;
      varying vec2 vL; varying float vZ;
      void main() {
        float r = length(vL) * 2.0;
        float ring = smoothstep(0.62, 0.9, r) * (1.0 - smoothstep(0.9, 1.0, r));
        float edge = 1.0 - smoothstep(uFront - 14.0, uFront - 2.0, vZ);
        gl_FragColor = vec4(uColor * 1.6, ring * uAlpha * edge);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}
