/**
 * n8n Voxel City — Relay Server
 *
 * Receives events from pixel-hooks.js, caches workflow structures per token,
 * polls the n8n REST API for live node execution progress, and broadcasts
 * everything to the correct Socket.io room so the Voxel UI can animate.
 *
 * Env vars:
 *   PORT            - HTTP port to listen on (default: 3000)
 *   N8N_URL         - Base URL of n8n instance (default: http://localhost:5678)
 *   N8N_API_KEY     - n8n REST API key (required for live node polling)
 */

const path = require('path');
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const PORT = process.env.PORT || 3000;
const N8N_URL = (process.env.N8N_URL || 'http://localhost:5678').replace(/\/$/, '');
const N8N_API_KEY = process.env.N8N_API_KEY || '';

// ─── App setup ───────────────────────────────────────────────────────────────

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*', methods: ['GET', 'POST'] },
});

app.use(express.json());

// Serve the UI static files
app.use(express.static(path.join(__dirname, '..', 'ui')));

// Wildcard fallback for /:token SPA routes
app.get(/^\/(?!api|hook|socket\.io).*/, (_req, res) => {
  res.sendFile(path.join(__dirname, '..', 'ui', 'index.html'));
});

// ─── In-memory stores ────────────────────────────────────────────────────────

// workflowCache[token:workflowId] = { nodes, connections, workflowName }
const workflowCache = new Map();

// latestWorkflow[token] = workflowId  (most recently seen for that token)
const latestWorkflow = new Map();

// activePollers[token:workflowId] = AbortController (to cancel polling)
const activePollers = new Map();

// ─── Socket.io ───────────────────────────────────────────────────────────────

io.on('connection', (socket) => {
  socket.on('join', (token) => {
    if (token && typeof token === 'string') {
      socket.join(token);
    }
  });
});

// ─── REST API: cached workflow structure ─────────────────────────────────────

app.get('/api/workflow/:token/latest', (req, res) => {
  const { token } = req.params;
  const workflowId = latestWorkflow.get(token);
  if (!workflowId) return res.status(404).json({ error: 'not found' });
  const data = workflowCache.get(`${token}:${workflowId}`);
  if (!data) return res.status(404).json({ error: 'not found' });
  res.json(data);
});

app.get('/api/workflow/:token/:id', (req, res) => {
  const key = `${req.params.token}:${req.params.id}`;
  const data = workflowCache.get(key);
  if (!data) return res.status(404).json({ error: 'not found' });
  res.json(data);
});

// ─── Hook endpoint ───────────────────────────────────────────────────────────

app.post('/hook', (req, res) => {
  const token = req.query.token || 'local';
  const payload = req.body;

  if (!payload || !payload.type) return res.sendStatus(400);

  switch (payload.type) {
    case 'workflow':
      handleWorkflow(token, payload);
      break;
    case 'execution.start':
      handleExecutionStart(token, payload);
      break;
    case 'execution.end':
      handleExecutionEnd(token, payload);
      break;
    default:
      break;
  }

  res.sendStatus(204);
});

// ─── Handlers ────────────────────────────────────────────────────────────────

function handleWorkflow(token, { workflowId, workflowName, nodes, connections }) {
  const key = `${token}:${workflowId}`;
  const data = { workflowId, workflowName, nodes, connections };
  workflowCache.set(key, data);
  latestWorkflow.set(token, workflowId);
  // Notify any open UI tabs that the workflow structure arrived
  io.to(token).emit('workflow', data);
}

function handleExecutionStart(token, { workflowId }) {
  if (!N8N_API_KEY) return; // polling requires an API key
  const pollerKey = `${token}:${workflowId}`;
  // Cancel any previous poller for this workflow+token
  if (activePollers.has(pollerKey)) {
    activePollers.get(pollerKey).abort();
  }
  const controller = new AbortController();
  activePollers.set(pollerKey, controller);
  pollExecution(token, workflowId, controller.signal);
}

function handleExecutionEnd(token, { workflowId }) {
  const pollerKey = `${token}:${workflowId}`;
  if (activePollers.has(pollerKey)) {
    activePollers.get(pollerKey).abort();
    activePollers.delete(pollerKey);
  }
}

// ─── n8n REST API polling ────────────────────────────────────────────────────

/**
 * Polls n8n REST API to find the running execution for a workflow,
 * then tracks node completions in real time and emits node_event to the UI.
 */
async function pollExecution(token, workflowId, signal) {
  const headers = { 'X-N8N-API-KEY': N8N_API_KEY };

  // Step 1: find the execution ID (poll until we find a running execution)
  let executionId = null;
  for (let attempts = 0; attempts < 30 && !signal.aborted; attempts++) {
    await sleep(1000, signal);
    if (signal.aborted) return;
    try {
      const url = `${N8N_URL}/api/v1/executions?workflowId=${workflowId}&status=running&limit=1`;
      const res = await nodeFetch(url, { headers, signal });
      if (!res.ok) break;
      const json = await res.json();
      if (json.data && json.data.length > 0) {
        executionId = String(json.data[0].id);
        break;
      }
    } catch (_) {
      if (signal.aborted) return;
    }
  }

  if (!executionId || signal.aborted) return;

  // Notify UI that we have an execution ID (spawns the car)
  io.to(token).emit('node_event', {
    executionId,
    workflowId,
    nodeName: null,
    status: 'execution.found',
  });

  // Step 2: poll execution detail for newly completed nodes
  const seen = new Set();
  while (!signal.aborted) {
    await sleep(1000, signal);
    if (signal.aborted) return;
    try {
      const url = `${N8N_URL}/api/v1/executions/${executionId}?includeData=true`;
      const res = await nodeFetch(url, { headers, signal });
      if (!res.ok) break;
      const exec = await res.json();
      const runData = exec?.data?.resultData?.runData ?? {};

      for (const [nodeName, nodeRuns] of Object.entries(runData)) {
        if (seen.has(nodeName)) continue;
        seen.add(nodeName);
        const run = nodeRuns[0];
        const hasError = run?.error != null;
        io.to(token).emit('node_event', {
          executionId,
          workflowId,
          nodeName,
          status: hasError ? 'error' : 'success',
        });
      }

      if (exec.status !== 'running') break;
    } catch (_) {
      if (signal.aborted) return;
      break;
    }
  }

  // Emit execution ended
  if (!signal.aborted) {
    io.to(token).emit('node_event', {
      executionId,
      workflowId,
      nodeName: null,
      status: 'execution.end',
    });
  }
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    if (signal) {
      signal.addEventListener('abort', () => {
        clearTimeout(t);
        reject(new DOMException('Aborted', 'AbortError'));
      }, { once: true });
    }
  });
}

// Node 18+ native fetch
const nodeFetch = globalThis.fetch.bind(globalThis);

// ─── Start ───────────────────────────────────────────────────────────────────

server.listen(PORT, () => {
  console.log(`[voxel-relay] listening on http://localhost:${PORT}`);
  if (!N8N_API_KEY) {
    console.warn('[voxel-relay] N8N_API_KEY not set — live node polling disabled');
  }
});
