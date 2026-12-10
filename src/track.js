import * as THREE from 'three';
import { PointCloud, rand, mix, WHITE, PINK, VIOLET, CYAN, BLUE } from './particles.js';

const up = new THREE.Vector3(0, 1, 0);

// random-ish loop with a bunch of bends, roughly 2.7km long
const controlPoints = [];
for (let i = 0; i < 16; i++) {
  const a = (i / 16) * Math.PI * 2;
  const r = 330 + (rand() - 0.5) * 260;
  controlPoints.push(new THREE.Vector3(r * Math.cos(a), 0, r * Math.sin(a)));
}

export const track = new THREE.CatmullRomCurve3(controlPoints, true, 'centripetal');
export const trackLength = track.getLength();

// position + direction at a distance along the track (wraps around)
export function sampleTrack(d, outPos, outDir) {
  const u = (((d % trackLength) + trackLength) % trackLength) / trackLength;
  track.getPointAt(u, outPos);
  track.getTangentAt(u, outDir);
}

export function buildRoad() {
  const cloud = new PointCloud();
  const p = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const side = new THREE.Vector3();

  const scatter = (count, getOffset, getColor, getSize) => {
    for (let i = 0; i < count; i++) {
      const u = rand();
      track.getPointAt(u, p);
      track.getTangentAt(u, dir);
      side.crossVectors(dir, up).normalize();
      const off = getOffset(u);
      if (off === null) continue;
      cloud.add(p.x + side.x * off, 0.02, p.z + side.z * off, getColor(), getSize());
    }
  };

  const L = trackLength;
  const edgePink = PINK.clone().multiplyScalar(1.6);
  const edgeViolet = VIOLET.clone().multiplyScalar(1.6);

  for (const s of [-1, 1]) {
    // main road lines
    scatter(L * 45, () => s * 2.7 + (rand() - 0.5) * 0.07, () => mix(edgePink, edgeViolet, rand()), () => 0.12 * (0.5 + rand()));
    // outer blue lines
    scatter(L * 14, () => s * 5.2 + (rand() - 0.5) * 0.12, () => mix(CYAN, BLUE, rand()), () => 0.09 * (0.5 + rand()));
  }

  // dashed center line
  scatter(L * 5, (u) => ((u * L) % 7 > 3 ? null : 0), () => mix(WHITE, PINK, rand()).multiplyScalar(0.5), () => 0.05);

  // some faint dust around the road
  scatter(L * 6, () => (rand() - 0.5) * 30, () => mix(BLUE, CYAN, rand()).multiplyScalar(0.3), () => 0.05);

  return cloud.build();
}
