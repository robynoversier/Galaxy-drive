import * as THREE from 'three';

// seeded random so everything looks the same on every reload
let seed = 7;
export function rand() {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
}

export const color = (hex, k = 1) => new THREE.Color(hex).multiplyScalar(k);
export const mix = (a, b, t) => a.clone().lerp(b, t);

// values above 1 on purpose, the bloom pass picks them up
export const WHITE = color('#ffffff', 1.6);
export const PINK = color('#ff4fd8', 1.6);
export const VIOLET = color('#9b6bff', 1.3);
export const CYAN = color('#7ff6ff', 1.5);
export const RED = color('#ff2a5a', 2);
export const BLUE = color('#4a6bff', 1.2);

const vertexShader = /* glsl */ `
  attribute vec3 color;
  attribute float size;
  attribute float rnd;

  uniform float uTime;
  uniform float uScale;
  uniform float uFar;

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    float d = -mv.z;

    // every point twinkles at its own speed
    float twinkle = 0.6 + 0.4 * sin(uTime * (1.5 + rnd * 5.0) + rnd * 60.0);

    // max(d, 1.1) keeps stuff close to the camera from turning into huge blobs
    gl_PointSize = clamp(size * uScale * 300.0 / max(d, 1.1) * (0.75 + 0.25 * twinkle), 1.0, 40.0);

    float fade = 1.0;
    if (uFar > 0.0) {
      fade = (1.0 - smoothstep(uFar * 0.45, uFar, d)) * smoothstep(0.1, 0.4, d);
    }

    vAlpha = (0.55 + 0.45 * twinkle) * fade;
    vColor = color;
    gl_Position = projectionMatrix * mv;
  }
`;

const fragmentShader = /* glsl */ `
  uniform float uBright;
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    float d = length(gl_PointCoord - 0.5);
    float a = 1.0 - smoothstep(0.0, 0.5, d);
    a *= a;
    gl_FragColor = vec4(vColor * a * vAlpha * 0.55 * uBright, 1.0);
  }
`;

function glowMaterial(fadeDistance) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uScale: { value: 1 },
      uFar: { value: fadeDistance },
      uBright: { value: 0.65 },
    },
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

export const glowMat = glowMaterial(260); // world stuff, fades out in the distance
export const skyMat = glowMaterial(0); // stars, never fade
export const materials = [glowMat, skyMat];

// collects points and turns them into a THREE.Points
export class PointCloud {
  constructor() {
    this.positions = [];
    this.colors = [];
    this.sizes = [];
    this.rnds = [];
  }

  add(x, y, z, c, size) {
    this.positions.push(x, y, z);
    this.colors.push(c.r, c.g, c.b);
    this.sizes.push(size);
    this.rnds.push(rand());
  }

  get count() {
    return this.sizes.length;
  }

  build(material = glowMat) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    geo.setAttribute('size', new THREE.Float32BufferAttribute(this.sizes, 1));
    geo.setAttribute('rnd', new THREE.Float32BufferAttribute(this.rnds, 1));
    const points = new THREE.Points(geo, material);
    points.frustumCulled = false;
    return points;
  }
}
