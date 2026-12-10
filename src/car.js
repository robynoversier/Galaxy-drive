import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { MeshSurfaceSampler } from 'three/addons/math/MeshSurfaceSampler.js';
import { PointCloud, rand, mix, WHITE, PINK, VIOLET, CYAN, RED, BLUE } from './particles.js';
import { buildHands } from './hands.js';

// the car itself is pure black, this hides whatever is behind it
// (polygonOffset pushes it back a bit so the points on the surface don't flicker)
export const occluder = new THREE.MeshBasicMaterial({
  color: 0x000000,
  polygonOffset: true,
  polygonOffsetFactor: 2,
  polygonOffsetUnits: 4,
});
const invisible = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });

// how many points per m2 / per meter of edge, colors and sizes for each kind of part
const STYLES = {
  body:   { density: 450,  edge: 45,  a: VIOLET, b: WHITE, ea: WHITE, eb: PINK,  size: 0.03,  edgeSize: 0.045, dim: 0.35 },
  light:  { density: 2000, edge: 120, a: WHITE,  b: CYAN,  ea: WHITE, eb: CYAN,  size: 0.04,  edgeSize: 0.05,  dim: 1 },
  red:    { density: 900,  edge: 60,  a: RED,    b: PINK,  ea: RED,   eb: PINK,  size: 0.045, edgeSize: 0.05,  dim: 1.1 },
  wheel:  { density: 500,  edge: 30,  a: PINK,   b: VIOLET, ea: PINK, eb: WHITE, size: 0.03,  edgeSize: 0.045, dim: 0.8 },
  steer:  { density: 2200, edge: 160, a: VIOLET, b: PINK,  ea: WHITE, eb: PINK,  size: 0.012, edgeSize: 0.014, dim: 0.55 },
  inside: { density: 120,  edge: 10,  a: VIOLET, b: PINK,  ea: WHITE, eb: PINK,  size: 0.012, edgeSize: 0.014, dim: 0.3 },
  glass:  { density: 250,  edge: 60,  a: CYAN,   b: BLUE,  ea: CYAN,  eb: WHITE, size: 0.03,  edgeSize: 0.04,  dim: 0.35 },
};

// guess what a mesh is from its name
function partType(name) {
  name = name.toLowerCase();
  if (name.includes('red')) return 'red';
  if (name.includes('glass')) return 'glass';
  if (/light|led/.test(name) && !name.includes('interior')) return 'light';
  if (/wheel|rim|tire|brake|nuts/.test(name)) return 'wheel';
  if (name.includes('steering')) return 'steer';
  if (/leather|interior|carpet|plastic|trim|seat/.test(name)) return 'inside';
  return 'body';
}

// the model is quantized (int16), sampler + edges want plain floats
function toFloatGeometry(geo) {
  const src = geo.attributes.position;
  const out = new THREE.BufferGeometry();
  const pos = new Float32Array(src.count * 3);
  for (let i = 0; i < src.count; i++) {
    pos[i * 3] = src.getX(i);
    pos[i * 3 + 1] = src.getY(i);
    pos[i * 3 + 2] = src.getZ(i);
  }
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));

  const nrm = geo.attributes.normal;
  if (nrm) {
    const n = new Float32Array(nrm.count * 3);
    for (let i = 0; i < nrm.count; i++) {
      n[i * 3] = nrm.getX(i);
      n[i * 3 + 1] = nrm.getY(i);
      n[i * 3 + 2] = nrm.getZ(i);
    }
    out.setAttribute('normal', new THREE.BufferAttribute(n, 3));
  }
  if (geo.index) out.setIndex(Array.from(geo.index.array));
  if (!nrm) out.computeVertexNormals();
  return out;
}

function surfaceArea(geo, matrix) {
  const pos = geo.attributes.position;
  const idx = geo.index;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const tris = idx ? idx.count / 3 : pos.count / 3;
  let area = 0;
  for (let t = 0; t < tris; t++) {
    const i0 = idx ? idx.getX(t * 3) : t * 3;
    const i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
    a.fromBufferAttribute(pos, i0).applyMatrix4(matrix);
    b.fromBufferAttribute(pos, i1).applyMatrix4(matrix);
    c.fromBufferAttribute(pos, i2).applyMatrix4(matrix);
    area += b.sub(a).cross(c.sub(a)).length() / 2;
  }
  return area;
}

// replaces a mesh with glowing points: random points on the surface + brighter points along sharp edges
function toParticles(mesh, root) {
  const type = partType(mesh.name + ' ' + (mesh.material?.name || ''));
  const style = STYLES[type];
  const geo = toFloatGeometry(mesh.geometry);

  mesh.updateWorldMatrix(true, false);
  const toCar = mesh.matrixWorld.clone().premultiply(root.matrixWorld.clone().invert());
  const scale = new THREE.Vector3();
  toCar.decompose(new THREE.Vector3(), new THREE.Quaternion(), scale);
  const avgScale = (Math.abs(scale.x) + Math.abs(scale.y) + Math.abs(scale.z)) / 3;

  const cloud = new PointCloud();

  const count = Math.min(25000, Math.floor(surfaceArea(geo, toCar) * style.density));
  if (count > 0) {
    const sampler = new MeshSurfaceSampler(new THREE.Mesh(geo)).build();
    const p = new THREE.Vector3(), n = new THREE.Vector3();
    for (let i = 0; i < count; i++) {
      sampler.sample(p, n);
      p.addScaledVector(n, 0.006 / avgScale); // lift it off the surface a tiny bit
      cloud.add(p.x, p.y, p.z, mix(style.a, style.b, rand()).multiplyScalar(style.dim * (0.4 + rand() * 0.8)), style.size * (0.5 + rand()));
    }
  }

  const edges = new THREE.EdgesGeometry(geo, 28).attributes.position;
  const a = new THREE.Vector3(), b = new THREE.Vector3();
  for (let i = 0; i < edges.count; i += 2) {
    a.fromBufferAttribute(edges, i);
    b.fromBufferAttribute(edges, i + 1);
    const want = a.distanceTo(b) * avgScale * style.edge;
    let k = Math.floor(want) + (rand() < want % 1 ? 1 : 0);
    while (k--) {
      const f = rand();
      cloud.add(
        a.x + (b.x - a.x) * f, a.y + (b.y - a.y) * f, a.z + (b.z - a.z) * f,
        mix(style.ea, style.eb, rand() * 0.6).multiplyScalar(0.6),
        style.edgeSize * (0.5 + rand())
      );
    }
  }

  let points = null;
  if (cloud.count) {
    points = cloud.build();
    mesh.add(points);
  }
  mesh.material = type === 'glass' ? invisible : occluder;
  return { type, points };
}

export function loadCar(url, carGroup) {
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);

  return loader.loadAsync(url).then((gltf) => {
    // do all the math with the car sitting at the origin
    carGroup.position.set(0, 0, 0);
    carGroup.rotation.set(0, 0, 0);
    carGroup.updateMatrixWorld(true);

    const model = gltf.scene;
    model.rotation.y = Math.PI; // model faces -z, I want +z to be forward
    carGroup.add(model);
    carGroup.updateMatrixWorld(true);

    const meshes = [];
    model.traverse((o) => o.isMesh && meshes.push(o));

    const glass = [];
    for (const mesh of meshes) {
      const res = toParticles(mesh, carGroup);
      if (res.type === 'glass' && res.points) glass.push(res.points);
    }

    const wheels = [];
    for (const name of ['wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr']) {
      const w = model.getObjectByName(name);
      if (!w) continue;
      w.rotation.order = 'YXZ'; // steer first, then spin
      wheels.push({ obj: w, front: name[6] === 'f' });
    }

    const car = {
      wheels,
      glass,
      steeringPivot: null,
      steeringAxis: new THREE.Vector3(),
      hands: null,
      eye: new THREE.Vector3(-0.37, 1.08, -0.35),
      eyeTarget: new THREE.Vector3(-0.37, 0.95, 10),
    };

    // steering wheel: put it on a pivot in its center so it can turn, and put hands on it
    const rim = meshes.find((m) => /steering_leather/i.test(m.name));
    const wheelNode = model.getObjectByName('steering_wheel');
    if (rim) {
      const box = new THREE.Box3().setFromObject(rim, true);
      const center = box.getCenter(new THREE.Vector3());
      const ext = box.getSize(new THREE.Vector3());

      const thickness = 0.035;
      const tilt = Math.atan2(Math.max(ext.z - thickness, 0.001), Math.max(ext.y - thickness, 0.001));
      const u = new THREE.Vector3(1, 0, 0);
      const v = new THREE.Vector3(0, Math.cos(tilt), Math.sin(tilt));
      const n = new THREE.Vector3(0, Math.sin(tilt), -Math.cos(tilt));
      const radius = ext.x / 2 - thickness / 2;

      const pivot = new THREE.Group();
      pivot.position.copy(center);
      carGroup.add(pivot);
      if (wheelNode) pivot.attach(wheelNode);

      car.hands = buildHands(u, v, n, radius, occluder);
      pivot.add(car.hands);

      car.steeringPivot = pivot;
      car.steeringAxis.copy(n);
      car.eye.set(center.x, center.y + 0.3, center.z - 0.62);
      car.eyeTarget.set(center.x + 0.02, center.y - 1.1, center.z + 10);
    }

    return car;
  });
}
