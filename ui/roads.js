/**
 * roads.js — Road geometry between connected nodes
 */

import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';
import { getScene } from './scene.js';
import { getBuildingPosition } from './buildings.js';

const ROAD_MAT = new THREE.MeshStandardMaterial({
  color: 0x222233,
  emissive: 0x111122,
  emissiveIntensity: 0.3,
  roughness: 1,
});

const ROAD_HEIGHT = 0.05;
const ROAD_WIDTH  = 0.25;

/**
 * Draw roads for all connections in the workflow.
 *
 * n8n connections format:
 *   { [sourceNodeName]: { main: [ [{ node, type, index }] ] } }
 */
export function placeRoads(connections) {
  const scene = getScene();

  for (const [sourceName, outputs] of Object.entries(connections)) {
    const sourcePos = getBuildingPosition(sourceName);
    if (!sourcePos) continue;

    const allTargets = Object.values(outputs).flat(2);
    for (const conn of allTargets) {
      const targetPos = getBuildingPosition(conn.node);
      if (!targetPos) continue;

      const road = buildRoadSegment(sourcePos, targetPos);
      scene.add(road);
    }
  }
}

function buildRoadSegment(from, to) {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const length = Math.sqrt(dx * dx + dz * dz);
  if (length < 0.01) return new THREE.Group();

  const geo = new THREE.BoxGeometry(ROAD_WIDTH, ROAD_HEIGHT, length);
  const mesh = new THREE.Mesh(geo, ROAD_MAT);

  // Position at midpoint
  mesh.position.set(
    (from.x + to.x) / 2,
    ROAD_HEIGHT / 2,
    (from.z + to.z) / 2,
  );

  // Rotate to align with direction
  mesh.rotation.y = -Math.atan2(dx, dz);
  mesh.userData.cityObject = true;

  return mesh;
}
