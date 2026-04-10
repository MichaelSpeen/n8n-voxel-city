/**
 * cars.js — Pixel car creation, movement, and crash effects
 */

import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';
import { getScene, onTick } from './scene.js';
import { getBuildingPosition } from './buildings.js';

// executionId → { mesh, target, speed, blinking, smoke }
const cars = new Map();

const CAR_COLORS = [0xffee00, 0x00ffcc, 0xff44cc, 0x44ff44, 0xff8800];
let colorIdx = 0;

const CAR_Y = 0.15;
const MOVE_SPEED = 4; // world units per second

// ─── Smoke particles ─────────────────────────────────────────────────────────

function spawnSmoke(carMesh) {
  const particles = [];
  const scene = getScene();
  for (let i = 0; i < 6; i++) {
    const geo = new THREE.BoxGeometry(0.08, 0.08, 0.08);
    const mat = new THREE.MeshBasicMaterial({
      color: 0x888888,
      transparent: true,
      opacity: 0.8,
    });
    const p = new THREE.Mesh(geo, mat);
    p.position.copy(carMesh.position);
    p.userData.vel = new THREE.Vector3(
      (Math.random() - 0.5) * 0.3,
      0.4 + Math.random() * 0.3,
      (Math.random() - 0.5) * 0.3,
    );
    p.userData.life = 1.0;
    scene.add(p);
    particles.push(p);
  }

  let last = performance.now();
  const tick = () => {
    const now = performance.now();
    const dt = (now - last) / 1000;
    last = now;
    let alive = false;
    for (const p of particles) {
      if (p.userData.life <= 0) continue;
      p.userData.life -= dt * 0.6;
      p.position.addScaledVector(p.userData.vel, dt);
      p.material.opacity = Math.max(0, p.userData.life);
      if (p.userData.life > 0) alive = true;
    }
    if (!alive) {
      for (const p of particles) scene.remove(p);
      // Remove this tick callback
      const idx = animTicks.indexOf(tick);
      if (idx !== -1) animTicks.splice(idx, 1);
    }
  };
  animTicks.push(tick);
}

// Internal list of temporary tick callbacks (smoke, blink)
const animTicks = [];

// ─── Movement ticker ─────────────────────────────────────────────────────────

let lastTime = performance.now();

onTick(() => {
  const now = performance.now();
  const dt = (now - lastTime) / 1000;
  lastTime = now;

  for (const animTick of animTicks) animTick();

  for (const [, car] of cars) {
    if (!car.target) continue;
    const dist = car.mesh.position.distanceTo(car.target);
    if (dist < 0.05) {
      car.mesh.position.copy(car.target);
      car.target = null;
      startBlink(car);
    } else {
      const dir = car.target.clone().sub(car.mesh.position).normalize();
      car.mesh.position.addScaledVector(dir, Math.min(MOVE_SPEED * dt, dist));
    }
  }
});

function startBlink(car) {
  let count = 0;
  const interval = setInterval(() => {
    car.mesh.visible = !car.mesh.visible;
    count++;
    if (count >= 6) {
      car.mesh.visible = true;
      clearInterval(interval);
    }
  }, 120);
}

// ─── Public API ──────────────────────────────────────────────────────────────

/**
 * Spawn a new pixel car for an execution.
 * @param {string} executionId
 * @param {string|null} startNodeName - node to spawn at (or origin if null)
 */
export function spawnCar(executionId, startNodeName) {
  if (cars.has(executionId)) return;

  const color = CAR_COLORS[colorIdx % CAR_COLORS.length];
  colorIdx++;

  const geo = new THREE.BoxGeometry(0.3, 0.2, 0.4);
  const mat = new THREE.MeshStandardMaterial({
    color,
    emissive: color,
    emissiveIntensity: 0.6,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.userData.cityObject = true;

  const startPos = (startNodeName && getBuildingPosition(startNodeName))
    ?? new THREE.Vector3(0, 0, 0);
  mesh.position.set(startPos.x, CAR_Y, startPos.z);

  getScene().add(mesh);
  cars.set(executionId, { mesh, mat, target: null });
}

/**
 * Move a car smoothly to the building of the given node.
 * @param {string} executionId
 * @param {string} nodeName
 */
export function moveCar(executionId, nodeName) {
  const car = cars.get(executionId);
  if (!car) return;
  const pos = getBuildingPosition(nodeName);
  if (!pos) return;
  car.target = new THREE.Vector3(pos.x, CAR_Y, pos.z);
}

/**
 * Mark an execution as crashed — car turns red and emits smoke.
 * @param {string} executionId
 */
export function crashCar(executionId) {
  const car = cars.get(executionId);
  if (!car) return;
  car.mat.color.set(0xff2200);
  car.mat.emissive.set(0xff2200);
  car.mat.emissiveIntensity = 1.0;
  car.target = null;
  spawnSmoke(car.mesh);
}

/**
 * Remove a car from the scene.
 * @param {string} executionId
 */
export function removeCar(executionId) {
  const car = cars.get(executionId);
  if (!car) return;
  getScene().remove(car.mesh);
  cars.delete(executionId);
}

/** Remove all cars (e.g. on city rebuild) */
export function clearCars() {
  for (const [id] of cars) removeCar(id);
}
