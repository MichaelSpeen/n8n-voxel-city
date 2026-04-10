/**
 * socket-client.js — Socket.io connection + event dispatch
 */

import { buildCity } from './main.js';
import { spawnCar, moveCar, crashCar, removeCar } from './cars.js';
import { setActive, setError } from './buildings.js';

// Token is parsed from URL path: /local or /:uuid
const token = window.location.pathname.replace(/^\//, '').split('/')[0] || 'local';

// Socket.io is loaded as a global by index.html (<script src="/socket.io/socket.io.js">)
const socket = window.io(window.location.origin);

socket.on('connect', () => {
  socket.emit('join', token);
});

/** Relay sent a (possibly new) workflow structure — rebuild the city */
socket.on('workflow', (data) => {
  buildCity(data);
});

/**
 * node_event payload:
 *   { executionId, workflowId, nodeName, status }
 *
 * status values:
 *   'execution.found' — relay found the running execution, spawn car
 *   'success'         — node completed successfully, move car
 *   'error'           — node errored, crash car
 *   'execution.end'   — workflow finished, remove car after delay
 */
socket.on('node_event', ({ executionId, nodeName, status }) => {
  switch (status) {
    case 'execution.found':
      spawnCar(executionId, null);
      break;

    case 'success':
      moveCar(executionId, nodeName);
      setActive(nodeName, true);
      // Dim building after a moment
      setTimeout(() => setActive(nodeName, false), 1500);
      break;

    case 'error':
      moveCar(executionId, nodeName);
      setError(nodeName);
      crashCar(executionId);
      break;

    case 'execution.end':
      setTimeout(() => removeCar(executionId), 2000);
      break;

    default:
      break;
  }
});
