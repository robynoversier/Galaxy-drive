import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import { PointCloud, rand, mix, materials, skyMat, WHITE, CYAN, PINK } from './particles.js';
import { buildRoad, sampleTrack } from './track.js';
import { loadCar } from './car.js';
import { Smoke } from './smoke.js';

const loadingEl = document.getElementById('loading');

const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setClearColor(0x000000, 1);
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(55, 1, 0.02, 1500);
scene.add(camera);

// --- background ---
// galaxy picture stuck to the camera, scaled to cover the screen and pinned to the top
const bgMat = new THREE.MeshBasicMaterial({ depthWrite: false, depthTest: false, toneMapped: false });
bgMat.color.setScalar(0.94);
const bg = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), bgMat);
bg.renderOrder = -10;
bg.position.z = -900;
camera.add(bg);

new THREE.TextureLoader().load('assets/galaxy.jpg', (tex) => {
  tex.colorSpace = THREE.SRGBColorSpace;
  bgMat.map = tex;
  bgMat.needsUpdate = true;
  fitBackground();
});

function fitBackground() {
  const img = bgMat.map?.image;
  if (!img) return;
  const imgAspect = img.width / img.height;
  const viewH = 2 * 900 * Math.tan((camera.fov * Math.PI) / 360);
  const viewW = viewH * camera.aspect;
  let w, h;
  if (viewW / viewH > imgAspect) {
    w = viewW;
    h = viewW / imgAspect;
  } else {
    h = viewH;
    w = viewH * imgAspect;
  }
  bg.scale.set(w, h, 1);
  bg.position.y = (viewH - h) / 2;
}

// extra twinkling stars on top of the picture
const starCloud = new PointCloud();
for (let i = 0; i < 7000; i++) {
  const y = rand() * 2 - 1;
  const a = rand() * Math.PI * 2;
  const r = 500 + rand() * 200;
  const q = Math.sqrt(1 - y * y);
  const c = mix(WHITE, rand() < 0.5 ? CYAN : PINK, rand() * 0.6).multiplyScalar(0.4 + rand() * 0.8);
  starCloud.add(r * q * Math.cos(a), r * y, r * q * Math.sin(a), c, 1.4 + rand() * 2.4);
}
const stars = starCloud.build(skyMat);
scene.add(stars);

scene.add(buildRoad());

// --- post processing ---
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), 0.46, 0.35, 0.12);
composer.addPass(bloom);
composer.addPass(new OutputPass());

function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  composer.setSize(w, h);
  bloom.setSize(w, h);
  camera.aspect = w / h;
  camera.fov = w < h ? 62 : 50; // a bit wider on phones
  camera.updateProjectionMatrix();
  for (const m of materials) m.uniforms.uScale.value = (h * renderer.getPixelRatio()) / 900;
  fitBackground();
}
addEventListener('resize', resize);
resize();

// --- car ---
const carGroup = new THREE.Group();
scene.add(carGroup);
let car = null;

loadCar('assets/car.glb', carGroup)
  .then((c) => {
    car = c;
    loadingEl.remove();
  })
  .catch((err) => {
    console.error(err);
    loadingEl.textContent = 'could not load the car model :(';
  });

const smoke = new Smoke(scene);

// --- driving ---
const MAX_SPEED = 30; // m/s
const DONUT_TIME = 6.5;
const DONUT_TURNS = 3;
const AXLE = 1.35; // distance from car center to front axle, the donut spins around that

let dist = 0;
let speed = MAX_SPEED;
let roll = 0;
let steer = 0;

// drive -> brake -> donut -> accel -> drive ...
let state = 'drive';
let donutTime = 0;
let nextDonut = 14;
let baseYaw = 0;
let spin = 0;
let spinSpeed = 0;
const pivot = new THREE.Vector3();

const up = new THREE.Vector3(0, 1, 0);
const carPos = new THREE.Vector3();
const ahead = new THREE.Vector3();
const dir = new THREE.Vector3();
const dirAhead = new THREE.Vector3();

// slow start, fast middle, slow end
const easeSpin = (x) => x - Math.sin(2 * Math.PI * x) / (2 * Math.PI);

function updateCar(dt, t) {
  if (state === 'drive') {
    speed = Math.min(MAX_SPEED, speed + 14 * dt);
    nextDonut -= dt;
    if (nextDonut <= 0) state = 'brake';
  } else if (state === 'brake') {
    speed -= 22 * dt;
    if (car) smoke.fromWheels(car.wheels, 0.25, dt);
    if (speed <= 0) {
      speed = 0;
      state = 'donut';
      donutTime = 0;
      sampleTrack(dist, carPos, dir);
      baseYaw = Math.atan2(dir.x, dir.z);
      pivot.copy(carPos).addScaledVector(dir.clone().setY(0).normalize(), AXLE);
    }
  } else if (state === 'donut') {
    donutTime += dt;
    if (donutTime >= DONUT_TIME) {
      state = 'accel';
      nextDonut = 22;
      spin = 0;
      spinSpeed = 0;
    }
  } else if (state === 'accel') {
    speed = Math.min(MAX_SPEED, speed + 12 * dt);
    if (speed >= MAX_SPEED * 0.98) state = 'drive';
  }

  dist += speed * dt;
  sampleTrack(dist, carPos, dir);
  sampleTrack(dist + 6, ahead, dirAhead);

  // how much the road turns over the next 6m (signed)
  const turn = Math.atan2(dir.x * dirAhead.z - dir.z * dirAhead.x, dir.x * dirAhead.x + dir.z * dirAhead.z);
  let steerTarget = turn * 2.2;
  let rollTarget = turn * 0.9 * (speed / MAX_SPEED);

  if (state === 'donut') {
    const x = donutTime / DONUT_TIME;
    const newSpin = Math.PI * 2 * DONUT_TURNS * easeSpin(x);
    spinSpeed = (newSpin - spin) / Math.max(dt, 1e-4);
    spin = newSpin;

    const lock = Math.min(1, Math.min(x, 1 - x) * 6);
    steerTarget = -0.6 * lock;
    rollTarget = -0.05 * lock;

    // front axle stays put, the back swings around it
    const yaw = baseYaw + spin;
    carGroup.position.set(pivot.x - Math.sin(yaw) * AXLE, 0.004 * Math.sin(t * 23), pivot.z - Math.cos(yaw) * AXLE);
    carGroup.rotation.set(0, yaw, 0);

    if (car) smoke.fromWheels(car.wheels, Math.min(1, spinSpeed / 4), dt);
  } else {
    carGroup.position.copy(carPos);
    carGroup.position.y = 0.004 * Math.sin(t * 9);
    carGroup.lookAt(ahead.x, carGroup.position.y, ahead.z);
  }

  roll += (rollTarget - roll) * Math.min(1, dt * 3);
  steer += (steerTarget - steer) * Math.min(1, dt * 5);
  carGroup.rotateZ(roll);
  carGroup.updateMatrixWorld(true);

  if (!car) return;

  if (car.steeringPivot) {
    const wheelAngle = THREE.MathUtils.clamp(steer * 5, -1.7, 1.7);
    car.steeringPivot.quaternion.setFromAxisAngle(car.steeringAxis, wheelAngle);
  }

  const rearSpin = state === 'donut' ? Math.max(4, spinSpeed * 3.2) : speed;
  const frontSpin = state === 'donut' ? spinSpeed * 1.2 : speed;
  for (const w of car.wheels) {
    w.obj.rotation.x -= ((w.front ? frontSpin : rearSpin) / 0.34) * dt;
    if (w.front) w.obj.rotation.y = -steer;
  }
}

// --- camera ---
const SHOT_LENGTH = 4.2;
const camPos = new THREE.Vector3();
const camLook = new THREE.Vector3();
const tmpA = new THREE.Vector3();
const tmpB = new THREE.Vector3();
const sideVec = new THREE.Vector3();

// point in car space -> world
const local = (x, y, z, out) => out.set(x, y, z).applyMatrix4(carGroup.matrixWorld);

function interiorShot(t) {
  const eye = car ? car.eye : new THREE.Vector3(-0.37, 1.08, -0.35);
  const target = car ? car.eyeTarget : new THREE.Vector3(-0.37, 0.95, 10);
  local(eye.x + 0.004 * Math.sin(t * 1.7), eye.y + 0.004 * Math.sin(t * 2.3), eye.z, camPos);
  local(target.x, target.y, target.z, camLook);
}

const shots = [
  // inside, behind the wheel
  (u, t) => interiorShot(t),

  // chase cam, slightly to the left
  (u, t) => {
    sampleTrack(dist - 7 + 1.5 * u, tmpA, tmpB);
    sideVec.crossVectors(tmpB, up).normalize();
    camPos.copy(tmpA).addScaledVector(sideVec, -2.6);
    camPos.y = 1.1 + 0.15 * Math.sin(t * 0.7);
    local(0, 0.7, 1.2, camLook);
  },

  // side, sliding along the car
  (u) => {
    local(5.4, 0.85, 3 - 6 * u, camPos);
    local(0, 0.6, 0.3 - 0.6 * u, camLook);
  },

  // high up behind, shows the road bending
  (u) => {
    sampleTrack(dist - 15 + 3 * u, camPos, tmpB);
    camPos.y = 5.4 - 0.8 * u;
    sampleTrack(dist + 14, camLook, tmpB);
    camLook.y = 0.3;
  },

  // front 3/4
  (u) => {
    local(3.4 - 0.8 * u, 0.75, 6 - 0.6 * u, camPos);
    local(0, 0.75, -0.4, camLook);
  },
];

// fixed camera next to the donut so it doesn't spin with the car
function donutShot(u, low) {
  const a = baseYaw + Math.PI / 2 + 0.6 - u * 0.9;
  const r = (low ? 8 : 11) * (camera.aspect < 1 ? 1.25 : 1);
  camPos.set(pivot.x + Math.sin(a) * r, low ? 0.9 : 4.2 - u * 1.2, pivot.z + Math.cos(a) * r);
  camLook.set(pivot.x, 0.3, pivot.z).addScaledVector(tmpA.set(Math.sin(baseYaw), 0, Math.cos(baseYaw)), -AXLE);
}

function updateCamera(t) {
  let inside = false;

  if (state === 'donut') {
    const x = donutTime / DONUT_TIME;
    if (x < 0.45) donutShot(x / 0.45, false);
    else if (x < 0.72) {
      interiorShot(t);
      inside = true;
    } else donutShot((x - 0.72) / 0.28, true);
  } else {
    const i = Math.floor(t / SHOT_LENGTH) % shots.length;
    shots[i]((t % SHOT_LENGTH) / SHOT_LENGTH, t);
    inside = i === 0;
  }

  // hands only make sense from the driver seat, glass points just get in the way there
  if (car) {
    for (const g of car.glass) g.visible = !inside;
    if (car.hands) car.hands.visible = inside;
  }

  camera.position.copy(camPos);
  camera.lookAt(camLook);
  stars.position.copy(camera.position);
}

// --- loop ---
const clock = new THREE.Clock();

function frame() {
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.elapsedTime;

  updateCar(dt, t);
  smoke.update(dt);
  for (const m of materials) m.uniforms.uTime.value = t;
  updateCamera(t);

  composer.render();
  requestAnimationFrame(frame);
}

frame();
