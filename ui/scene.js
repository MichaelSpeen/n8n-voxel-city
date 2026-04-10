/**
 * scene.js — Three.js scene, camera, renderer, lighting, animation loop
 */

import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';
import { OrbitControls } from 'https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/controls/OrbitControls.js';

let scene, camera, renderer, controls;
const animationCallbacks = [];

export function initScene(canvas) {
  // Scene
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0a0a1a);
  scene.fog = new THREE.Fog(0x0a0a1a, 40, 120);

  // Renderer
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(window.devicePixelRatio);
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;

  // Camera — isometric-ish perspective
  camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 500);
  camera.position.set(20, 20, 20);
  camera.lookAt(0, 0, 0);

  // Orbit controls
  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.minDistance = 5;
  controls.maxDistance = 100;
  controls.maxPolarAngle = Math.PI / 2.1; // don't go below ground

  // Night lighting — only active buildings glow
  const ambient = new THREE.AmbientLight(0x111133, 0.6);
  scene.add(ambient);

  // Subtle blue fill from above
  const fill = new THREE.DirectionalLight(0x2233ff, 0.2);
  fill.position.set(0, 50, 0);
  scene.add(fill);

  // Ground plane
  const groundGeo = new THREE.PlaneGeometry(200, 200);
  const groundMat = new THREE.MeshStandardMaterial({ color: 0x0d0d1a, roughness: 1 });
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.01;
  scene.add(ground);

  // Resize handler
  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  // Animation loop
  (function animate() {
    requestAnimationFrame(animate);
    controls.update();
    for (const cb of animationCallbacks) cb();
    renderer.render(scene, camera);
  })();

  return scene;
}

export function getScene() { return scene; }

/** Register a callback to run every animation frame (for car movement etc.) */
export function onTick(cb) { animationCallbacks.push(cb); }

/** Clear all objects except lights and ground */
export function clearCity() {
  const toRemove = [];
  scene.traverse((obj) => {
    if (obj.userData.cityObject) toRemove.push(obj);
  });
  toRemove.forEach((obj) => scene.remove(obj));
}
