/**
 * main.js — Bootstrap: init scene, fetch workflow, build city
 */

import { initScene, clearCity } from './scene.js';
import { placeBuildings } from './buildings.js';
import { placeRoads } from './roads.js';
import { clearCars } from './cars.js';

// Token from URL path
const token = window.location.pathname.replace(/^\//, '').split('/')[0] || 'local';

const overlay = document.getElementById('overlay');
const overlayMsg = document.getElementById('overlay-msg');

function showOverlay(msg) {
  overlayMsg.textContent = msg;
  overlay.style.display = 'flex';
}

function hideOverlay() {
  overlay.style.display = 'none';
}

/** Build (or rebuild) the 3D city from a workflow structure object */
export function buildCity(workflow) {
  clearCity();
  clearCars();
  hideOverlay();

  if (!workflow?.nodes?.length) {
    showOverlay('No nodes found in workflow.');
    return;
  }

  placeBuildings(workflow.nodes);
  placeRoads(workflow.connections ?? {});
}

async function init() {
  const canvas = document.getElementById('city-canvas');
  initScene(canvas);

  // Try to load cached workflow structure
  showOverlay('Connecting…');

  try {
    // workflowId defaults to 'latest' — relay returns whatever it has for this token
    const res = await fetch(`/api/workflow/${token}/latest`);
    if (res.ok) {
      const workflow = await res.json();
      buildCity(workflow);
    } else {
      showOverlay('Waiting for first execution…');
    }
  } catch {
    showOverlay('Waiting for first execution…');
  }

  // Socket client initialises itself on import (joins room, listens for events)
  await import('./socket-client.js');
}

init();
