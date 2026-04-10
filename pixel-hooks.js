/**
 * n8n Voxel City — External Hooks
 *
 * Activate by setting these env vars on your n8n instance:
 *   N8N_EXTERNAL_HOOK_FILES=/path/to/pixel-hooks.js
 *   VOXEL_RELAY_URL=http://localhost:3000   (default)
 *   VOXEL_TOKEN=local                       (default)
 */

const http = require('http');
const https = require('https');
const { URL } = require('url');

const RELAY_URL = process.env.VOXEL_RELAY_URL || 'http://localhost:3000';
const TOKEN = process.env.VOXEL_TOKEN || 'local';

/**
 * Fire-and-forget POST to the relay server.
 * Never throws — n8n execution must never be interrupted.
 */
function postToRelay(payload) {
  try {
    const target = new URL(`/hook?token=${encodeURIComponent(TOKEN)}`, RELAY_URL);
    const body = JSON.stringify(payload);
    const lib = target.protocol === 'https:' ? https : http;
    const req = lib.request({
      hostname: target.hostname,
      port: target.port || (target.protocol === 'https:' ? 443 : 80),
      path: target.pathname + target.search,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(body),
      },
    });
    req.on('error', () => {}); // swallow errors silently
    req.write(body);
    req.end();
  } catch (_) {}
}

module.exports = {
  workflow: {
    /**
     * Fires before a workflow execution begins.
     * Sends the full workflow structure to the relay so the city can be built,
     * and signals the relay to start polling n8n REST API for live node progress.
     *
     * @param {object} workflow - IWorkflowBase: { id, name, nodes, connections }
     * @param {string} mode     - execution mode (e.g. 'manual', 'trigger')
     */
    preExecute: [
      async function (workflow, mode) {
        // Send workflow structure so relay can cache it and build the city
        postToRelay({
          type: 'workflow',
          workflowId: workflow.id,
          workflowName: workflow.name,
          nodes: workflow.nodes,         // [{ id, name, type, position: [x,y], ... }]
          connections: workflow.connections, // { [nodeName]: { main: [[{ node, type, index }]] } }
        });

        // Signal relay to begin polling n8n REST API for this execution
        postToRelay({
          type: 'execution.start',
          workflowId: workflow.id,
          mode,
        });
      },
    ],

    /**
     * Fires after a workflow execution completes (success or error).
     * Signals the relay to stop polling and finalize the animation.
     *
     * @param {object} fullRunData  - IRun: execution result with runData per node
     * @param {object} workflowData - IWorkflowBase
     * @param {string} executionId  - the execution ID assigned by n8n
     */
    postExecute: [
      async function (fullRunData, workflowData, executionId) {
        postToRelay({
          type: 'execution.end',
          workflowId: workflowData.id,
          executionId: String(executionId),
          status: fullRunData?.status ?? 'unknown',
        });
      },
    ],
  },
};
