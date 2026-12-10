import * as THREE from 'three';
import { PointCloud, rand, mix, color, PINK, WHITE, CYAN, BLUE } from './particles.js';

const SKIN = color('#ffd6f4', 2.2);
const EDGE = color('#ffffff', 2.6);
const SLEEVE = color('#7d6bff', 1.8);

const up = new THREE.Vector3(0, 1, 0);
const vec = () => new THREE.Vector3();

// Two hands on the wheel at 10 and 2.
// u = right, v = "up" along the wheel, n = wheel normal pointing at the driver, r = rim radius.
// Everything is relative to the wheel center so it can rotate with the wheel.
export function buildHands(u, v, n, r, occluder) {
  const group = new THREE.Group();
  const cloud = new PointCloud();

  const addOccluder = (geo, matrix) => {
    const m = new THREE.Mesh(geo, occluder);
    m.applyMatrix4(matrix);
    group.add(m);
  };

  for (const side of [-1, 1]) {
    const angle = (side * Math.PI) / 3;
    const out = vec().addScaledVector(u, Math.sin(angle)).addScaledVector(v, Math.cos(angle)).normalize();
    const along = vec().addScaledVector(u, Math.cos(angle)).addScaledVector(v, -Math.sin(angle)).normalize();
    const grip = out.clone().multiplyScalar(r);

    // fingers curled around the rim
    for (let i = 0; i < 4000; i++) {
      const s = (rand() - 0.5) * 0.1;
      const a = -0.3 * Math.PI + rand() * 1.35 * Math.PI;
      const rad = 0.04 + 0.004 * Math.sin(s * 140);
      const d = vec().addScaledVector(n, Math.cos(a)).addScaledVector(out, Math.sin(a));
      const p = grip.clone().addScaledVector(along, s).addScaledVector(d, rad);

      // thin bright lines between the fingers
      const gap = Math.abs((((s + 0.044) / 0.022) % 1) - 0.5) > 0.42;
      const c = gap ? EDGE.clone().multiplyScalar(0.9) : mix(SKIN, PINK, rand() * 0.4).multiplyScalar(0.45 + rand() * 0.4);
      cloud.add(p.x, p.y, p.z, c, gap ? 0.016 : 0.011);
    }

    // thumb on the inside of the rim
    for (let i = 0; i < 500; i++) {
      const s = -side * (-0.03 + rand() * 0.075);
      const a = -0.55 * Math.PI + rand() * 0.5 * Math.PI;
      const d = vec().addScaledVector(n, Math.cos(a)).addScaledVector(out, Math.sin(a));
      const p = grip.clone().addScaledVector(along, s).addScaledVector(d, 0.04);
      cloud.add(p.x, p.y, p.z, mix(SKIN, WHITE, rand()).multiplyScalar(0.7), 0.013);
    }

    // back of the hand, from the knuckles towards the wrist
    const wrist = grip.clone().addScaledVector(n, 0.13).addScaledVector(out, -0.045);
    const handDir = wrist.clone().sub(grip).normalize();
    const handUp = vec().crossVectors(along, handDir).normalize();
    const palm = grip.clone().addScaledVector(handDir, 0.065).addScaledVector(n, 0.02);

    for (let i = 0; i < 3000; i++) {
      const th = rand() * Math.PI * 2;
      const ph = Math.acos(2 * rand() - 1);
      const p = palm.clone()
        .addScaledVector(along, 0.055 * Math.sin(ph) * Math.cos(th))
        .addScaledVector(handDir, 0.068 * Math.sin(ph) * Math.sin(th))
        .addScaledVector(handUp, 0.022 * Math.cos(ph));
      const outline = Math.abs(Math.cos(ph)) < 0.2;
      const c = outline ? EDGE.clone().multiplyScalar(0.85) : mix(SKIN, PINK, rand() * 0.3).multiplyScalar(0.3 + rand() * 0.3);
      cloud.add(p.x, p.y, p.z, c, outline ? 0.015 : 0.011);
    }

    // knuckles
    for (let i = 0; i < 300; i++) {
      const p = grip.clone()
        .addScaledVector(along, (rand() - 0.5) * 0.085)
        .addScaledVector(handDir, 0.012)
        .addScaledVector(handUp, 0.02);
      cloud.add(p.x, p.y, p.z, EDGE.clone().multiplyScalar(0.8), 0.013);
    }

    addOccluder(
      new THREE.SphereGeometry(1, 16, 12),
      new THREE.Matrix4()
        .makeBasis(along.clone().multiplyScalar(0.053), handDir.clone().multiplyScalar(0.066), handUp.clone().multiplyScalar(0.02))
        .setPosition(palm)
    );

    // forearm goes back towards the driver and down out of the shot
    const elbow = grip.clone().addScaledVector(n, 0.62).addScaledVector(v, -0.34).addScaledVector(u, side * 0.14);
    const axis = elbow.clone().sub(wrist);
    const len = axis.length();
    axis.normalize();
    const b1 = vec().crossVectors(axis, up).normalize();
    const b2 = vec().crossVectors(axis, b1).normalize();

    const ringPoint = (f, th, rad) =>
      wrist.clone().addScaledVector(axis, f * len).addScaledVector(b1, Math.cos(th) * rad).addScaledVector(b2, Math.sin(th) * rad);

    for (let i = 0; i < 4200; i++) {
      const f = rand();
      const th = rand() * Math.PI * 2;
      const p = ringPoint(f, th, 0.038 + 0.03 * f);
      const sleeve = f > 0.32;
      const silhouette = Math.abs(Math.sin(th)) > 0.85;
      const base = sleeve ? mix(SLEEVE, BLUE, rand()) : mix(SKIN, PINK, rand() * 0.3);
      const c = silhouette ? EDGE.clone().multiplyScalar(0.75) : base.multiplyScalar(0.3 + rand() * 0.3);
      cloud.add(p.x, p.y, p.z, c, silhouette ? 0.016 : 0.012);
    }

    // glowing sleeve cuff
    for (let i = 0; i < 700; i++) {
      const f = 0.32 + (rand() - 0.5) * 0.02;
      const p = ringPoint(f, rand() * Math.PI * 2, 0.036 + 0.03 * f);
      cloud.add(p.x, p.y, p.z, mix(CYAN, WHITE, rand()), 0.014);
    }

    const q = new THREE.Quaternion().setFromUnitVectors(up, axis);
    addOccluder(
      new THREE.CylinderGeometry(0.06, 0.03, len, 14, 1, true),
      new THREE.Matrix4().compose(wrist.clone().addScaledVector(axis, len / 2), q, new THREE.Vector3(0.97, 1, 0.97))
    );
  }

  group.add(cloud.build());
  return group;
}
