/**
 * buildings.js — Voxel building mesh generation and placement
 *
 * n8n node positions are [x, y] pixel coords from the editor.
 * We map them to Three.js world coords: worldX = x/50, worldZ = y/50.
 */

import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';
import { getScene } from './scene.js';

// nodeName → { group: THREE.Group, position: THREE.Vector3 }
const buildingMap = new Map();

// Scale factor: n8n editor pixels → Three.js world units
const SCALE = 1 / 50;

// ─── Node type → building style ──────────────────────────────────────────────

const NODE_STYLES = {
  'n8n-nodes-base.webhook':         { color: 0xff6600, height: 3, shape: 'gate' },
  'n8n-nodes-base.httpRequest':     { color: 0x0066ff, height: 2, shape: 'tower' },
  'n8n-nodes-base.set':             { color: 0x44aaff, height: 1.5, shape: 'block' },
  'n8n-nodes-base.if':              { color: 0xff9900, height: 2.5, shape: 'split' },
  'n8n-nodes-base.code':            { color: 0x00ff88, height: 2, shape: 'tower' },
  'n8n-nodes-base.schedule':        { color: 0xffcc00, height: 2, shape: 'tower' },
  'n8n-nodes-base.noOp':            { color: 0x888888, height: 1, shape: 'block' },
  'n8n-nodes-base.manualTrigger':   { color: 0xffffff, height: 1.5, shape: 'block' },
};

const DEFAULT_STYLE = { color: 0x8855ff, height: 2, shape: 'block' };

function getStyle(nodeType) {
  return NODE_STYLES[nodeType] || DEFAULT_STYLE;
}

// ─── Mesh builders ───────────────────────────────────────────────────────────

function buildBlock(style) {
  const group = new THREE.Group();
  const w = 1, h = style.height, d = 1;

  // Main body
  const geo = new THREE.BoxGeometry(w, h, d);
  const mat = new THREE.MeshStandardMaterial({
    color: style.color,
    emissive: style.color,
    emissiveIntensity: 0.05,
    roughness: 0.9,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = h / 2;
  group.add(mesh);

  // Roof block (pixel art top detail)
  const roofGeo = new THREE.BoxGeometry(w * 0.6, 0.2, d * 0.6);
  const roofMesh = new THREE.Mesh(roofGeo, mat);
  roofMesh.position.y = h + 0.1;
  group.add(roofMesh);

  return { group, mat };
}

function buildTower(style) {
  const group = new THREE.Group();
  const h = style.height;

  // Wide base
  const baseMat = new THREE.MeshStandardMaterial({
    color: style.color,
    emissive: style.color,
    emissiveIntensity: 0.05,
    roughness: 0.9,
  });
  const baseGeo = new THREE.BoxGeometry(1, 0.4, 1);
  const base = new THREE.Mesh(baseGeo, baseMat);
  base.position.y = 0.2;
  group.add(base);

  // Tall tower
  const towerGeo = new THREE.BoxGeometry(0.5, h, 0.5);
  const tower = new THREE.Mesh(towerGeo, baseMat);
  tower.position.y = 0.4 + h / 2;
  group.add(tower);

  // Top beacon
  const beaconGeo = new THREE.BoxGeometry(0.3, 0.3, 0.3);
  const beacon = new THREE.Mesh(beaconGeo, baseMat);
  beacon.position.y = 0.4 + h + 0.15;
  group.add(beacon);

  return { group, mat: baseMat };
}

function buildGate(style) {
  const group = new THREE.Group();
  const h = style.height;
  const mat = new THREE.MeshStandardMaterial({
    color: style.color,
    emissive: style.color,
    emissiveIntensity: 0.05,
    roughness: 0.9,
  });

  // Left pillar
  const pillarGeo = new THREE.BoxGeometry(0.3, h, 0.3);
  const left = new THREE.Mesh(pillarGeo, mat);
  left.position.set(-0.35, h / 2, 0);
  group.add(left);

  // Right pillar
  const right = new THREE.Mesh(pillarGeo, mat);
  right.position.set(0.35, h / 2, 0);
  group.add(right);

  // Arch top
  const archGeo = new THREE.BoxGeometry(1, 0.3, 0.3);
  const arch = new THREE.Mesh(archGeo, mat);
  arch.position.set(0, h + 0.15, 0);
  group.add(arch);

  return { group, mat };
}

function buildSplit(style) {
  // Diamond shape — represents an IF/branch node
  const group = new THREE.Group();
  const h = style.height;
  const mat = new THREE.MeshStandardMaterial({
    color: style.color,
    emissive: style.color,
    emissiveIntensity: 0.05,
    roughness: 0.9,
  });

  const geo = new THREE.BoxGeometry(0.8, h, 0.8);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = h / 2;
  mesh.rotation.y = Math.PI / 4;
  group.add(mesh);

  return { group, mat };
}

const BUILDERS = { block: buildBlock, tower: buildTower, gate: buildGate, split: buildSplit };

// ─── Public API ──────────────────────────────────────────────────────────────

/**
 * Create a 3D building mesh for a given n8n node.
 * @param {object} node - { id, name, type, position: [x, y] }
 * @returns {{ group: THREE.Group, mat: THREE.MeshStandardMaterial }}
 */
export function createBuilding(node) {
  const style = getStyle(node.type);
  const builder = BUILDERS[style.shape] || buildBlock;
  const { group, mat } = builder(style);
  group.userData.cityObject = true;
  group.userData.nodeName = node.name;
  return { group, mat };
}

/**
 * Place all workflow nodes as buildings in the scene.
 * @param {object[]} nodes - array of n8n node objects
 */
export function placeBuildings(nodes) {
  buildingMap.clear();
  const scene = getScene();

  for (const node of nodes) {
    const [px, py] = Array.isArray(node.position)
      ? node.position
      : [node.position?.x ?? 0, node.position?.y ?? 0];

    const worldX = px * SCALE;
    const worldZ = py * SCALE;

    const { group, mat } = createBuilding(node);
    group.position.set(worldX, 0, worldZ);
    scene.add(group);

    buildingMap.set(node.name, {
      group,
      mat,
      position: new THREE.Vector3(worldX, 0, worldZ),
    });
  }
}

/** Get world position of a building by node name */
export function getBuildingPosition(nodeName) {
  return buildingMap.get(nodeName)?.position ?? null;
}

/** Get all entries: Map<nodeName, { group, mat, position }> */
export function getBuildingMap() { return buildingMap; }

/**
 * Toggle the active (glowing) state of a building.
 * @param {string} nodeName
 * @param {boolean} active
 */
export function setActive(nodeName, active) {
  const entry = buildingMap.get(nodeName);
  if (!entry) return;
  entry.mat.emissiveIntensity = active ? 1.2 : 0.05;
}

/**
 * Set a building to error state (red + dimmer).
 * @param {string} nodeName
 */
export function setError(nodeName) {
  const entry = buildingMap.get(nodeName);
  if (!entry) return;
  entry.mat.color.set(0xff2200);
  entry.mat.emissive.set(0xff2200);
  entry.mat.emissiveIntensity = 0.8;
}
