import * as THREE from 'three';
import { glowMat, rand, mix, color, WHITE } from './particles.js';

const SMOKE_A = color('#b48cff', 0.55);
const SMOKE_B = color('#ff7ad9', 0.5);
const SKID = color('#ff4fd8', 1.4);

// tyre smoke + skid marks. one big ring buffer of particles that get reused
export class Smoke {
  constructor(scene, max = 9000) {
    this.max = max;
    this.next = 0;
    this.pos = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.baseColor = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max).fill(1);
    this.baseSize = new Float32Array(max);
    this.grow = new Float32Array(max);

    const rnd = new Float32Array(max);
    for (let i = 0; i < max; i++) rnd[i] = rand();

    this.posAttr = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.colAttr = new THREE.BufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.sizeAttr = new THREE.BufferAttribute(new Float32Array(max), 1).setUsage(THREE.DynamicDrawUsage);

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', this.posAttr);
    geo.setAttribute('color', this.colAttr);
    geo.setAttribute('size', this.sizeAttr);
    geo.setAttribute('rnd', new THREE.BufferAttribute(rnd, 1));

    const points = new THREE.Points(geo, glowMat);
    points.frustumCulled = false;
    scene.add(points);
    this.tmp = new THREE.Vector3();
  }

  emit(x, y, z, vx, vy, vz, c, size, life, grow) {
    const i = this.next;
    this.next = (this.next + 1) % this.max;
    this.pos.set([x, y, z], i * 3);
    this.vel.set([vx, vy, vz], i * 3);
    this.baseColor.set([c.r, c.g, c.b], i * 3);
    this.life[i] = this.maxLife[i] = life;
    this.baseSize[i] = size;
    this.grow[i] = grow;
  }

  // amount: 0..1, how hard the tyres are spinning
  fromWheels(wheels, amount, dt) {
    for (const w of wheels) {
      if (w.front) continue;
      const p = w.obj.getWorldPosition(this.tmp);

      const puffs = Math.floor(amount * 170 * dt + rand());
      for (let i = 0; i < puffs; i++) {
        const a = rand() * Math.PI * 2;
        const sp = 0.4 + rand() * 1.6;
        this.emit(
          p.x + (rand() - 0.5) * 0.3, 0.15 + rand() * 0.25, p.z + (rand() - 0.5) * 0.3,
          Math.cos(a) * sp, 0.5 + rand() * 1.2, Math.sin(a) * sp,
          mix(SMOKE_A, SMOKE_B, rand()), 0.18 + rand() * 0.2, 2.2 + rand() * 1.6, 1
        );
      }

      // marks on the ground, they don't move and stay a while
      const marks = Math.floor(amount * 500 * dt + rand());
      for (let i = 0; i < marks; i++) {
        this.emit(
          p.x + (rand() - 0.5) * 0.2, 0.025, p.z + (rand() - 0.5) * 0.2,
          0, 0, 0,
          mix(SKID, WHITE, rand() * 0.3), 0.06 + rand() * 0.05, 9 + rand() * 3, 0
        );
      }
    }
  }

  update(dt) {
    const col = this.colAttr.array;
    const size = this.sizeAttr.array;

    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) {
        size[i] = 0;
        col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = 0;
        continue;
      }
      this.life[i] -= dt;
      const k = Math.max(0, this.life[i] / this.maxLife[i]);
      const isSmoke = this.grow[i] > 0;
      const drag = isSmoke ? 0.97 : 1;

      for (let j = 0; j < 3; j++) {
        this.vel[i * 3 + j] *= drag;
        this.pos[i * 3 + j] += this.vel[i * 3 + j] * dt;
      }

      // smoke fades in quickly then out, marks just fade out
      const alpha = isSmoke ? Math.min(1, (1 - k) * 6) * k : k * k;
      col[i * 3] = this.baseColor[i * 3] * alpha;
      col[i * 3 + 1] = this.baseColor[i * 3 + 1] * alpha;
      col[i * 3 + 2] = this.baseColor[i * 3 + 2] * alpha;
      size[i] = this.baseSize[i] * (1 + this.grow[i] * (1 - k) * 4);
    }

    this.posAttr.needsUpdate = true;
    this.colAttr.needsUpdate = true;
    this.sizeAttr.needsUpdate = true;
  }
}
