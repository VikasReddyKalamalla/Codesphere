'use strict';

const http = require('http');
const net = require('net');
const fs = require('fs');
const path = require('path');
const { spawn, execFile } = require('child_process');

const PUBLIC_PORT = Number(process.env.PORT) || 8080;
const INTERNAL_PORT = 8081;
const USERS_ROOT = '/home/coder/users';
const SANDBOX_SECRET = (process.env.CODE_SERVER_SECRET || '').trim();
const REQUIRE_SECRET = process.env.CODE_SERVER_REQUIRE_SECRET === 'true';

let codeServerReady = false;

function startCodeServer() {
  const child = spawn(
    'code-server',
    ['--auth', 'none', '--bind-addr', `127.0.0.1:${INTERNAL_PORT}`, '--disable-telemetry'],
    {
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, PORT: String(INTERNAL_PORT) },
    }
  );

  child.stdout.on('data', (chunk) => {
    const text = chunk.toString();
    process.stdout.write(`[code-server] ${text}`);
    if (text.includes('HTTP server listening')) {
      codeServerReady = true;
    }
  });

  child.stderr.on('data', (chunk) => {
    process.stderr.write(`[code-server] ${chunk.toString()}`);
  });

  child.on('exit', (code, signal) => {
    codeServerReady = false;
    console.warn(`[code-server] exited (code=${code}, signal=${signal}), restarting in 2s...`);
    setTimeout(startCodeServer, 2000);
  });
}

function sanitizeSegment(val, fallback) {
  const clean = String(val || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');
  return clean || fallback;
}

function resolveIsolatedPath(userFolderId, workspaceName) {
  const safeUser = sanitizeSegment(userFolderId, `guest_${Date.now()}`);
  const safeWs = sanitizeSegment(workspaceName, `workspace_${Date.now()}`);
  const target = path.resolve(USERS_ROOT, `user_${safeUser}`, 'workspaces', safeWs);
  if (!target.startsWith(USERS_ROOT + path.sep)) {
    throw new Error('Invalid workspace path');
  }
  return target;
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > 5 * 1024 * 1024) {
        reject(new Error('Payload too large'));
        req.destroy();
        return;
      }
      raw += chunk.toString();
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, statusCode, body) {
  const payload = JSON.stringify(body);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json',
    'Content-Length': Buffer.byteLength(payload),
  });
  res.end(payload);
}

function isAuthorized(req) {
  if (!REQUIRE_SECRET || !SANDBOX_SECRET) return true;
  return String(req.headers['x-sandbox-secret'] || '').trim() === SANDBOX_SECRET;
}

function runGitClone(repoUrl, targetDir) {
  return new Promise((resolve) => {
    execFile('git', ['clone', '--', repoUrl, targetDir], { timeout: 30000 }, (err, stdout, stderr) => {
      resolve({ err, stdout, stderr });
    });
  });
}

async function handleInternalApi(req, res) {
  if (req.method === 'GET' && req.url === '/__workspace/health') {
    return sendJson(res, 200, { ok: true, ready: codeServerReady, service: 'codesphere-code-server' });
  }

  if (!isAuthorized(req)) {
    return sendJson(res, 401, { ok: false, message: 'Unauthorized sandbox control request' });
  }

  if (req.method === 'POST' && req.url === '/__workspace/init') {
    try {
      const body = await readJsonBody(req);
      const targetDir = resolveIsolatedPath(body.userFolderId, body.workspaceName);
      const starterFiles = Array.isArray(body.starterFiles) ? body.starterFiles : [];
      const repoUrl = typeof body.repoUrl === 'string' ? body.repoUrl.trim() : '';

      fs.mkdirSync(targetDir, { recursive: true });

      if (repoUrl && /^https?:\/\/[^\s'"]+$/.test(repoUrl) && !fs.existsSync(path.join(targetDir, '.git'))) {
        await runGitClone(repoUrl, targetDir);
      }

      const entryName = starterFiles[0]?.name ? path.basename(starterFiles[0].name) : 'index.html';
      if (starterFiles.length > 0 && !fs.existsSync(path.join(targetDir, entryName))) {
        for (const file of starterFiles) {
          if (!file || !file.name) continue;
          const safeName = path.basename(String(file.name));
          const filePath = path.join(targetDir, safeName);
          if (!filePath.startsWith(targetDir + path.sep)) continue;
          fs.writeFileSync(filePath, String(file.content || ''), 'utf8');
        }
      }

      return sendJson(res, 200, { ok: true, folderPath: targetDir });
    } catch (err) {
      return sendJson(res, 500, { ok: false, message: err.message });
    }
  }

  if (req.method === 'POST' && req.url === '/__workspace/terminate') {
    try {
      const body = await readJsonBody(req);
      const targetDir = resolveIsolatedPath(body.userFolderId, body.workspaceName);
      if (fs.existsSync(targetDir)) {
        fs.rmSync(targetDir, { recursive: true, force: true });
      }
      return sendJson(res, 200, { ok: true, terminated: true });
    } catch (err) {
      return sendJson(res, 500, { ok: false, message: err.message });
    }
  }

  return sendJson(res, 404, { ok: false, message: 'Unknown workspace control endpoint' });
}

function ensureRequestedWorkspaceFolder(req) {
  if (req.method !== 'GET' || !req.url || !req.url.includes('folder=')) return;
  try {
    const parsed = new URL(req.url, 'http://localhost');
    const folder = parsed.searchParams.get('folder');
    if (!folder) return;

    const resolved = path.resolve(folder);
    if (!resolved.startsWith(USERS_ROOT + path.sep)) return;

    if (!fs.existsSync(resolved)) {
      fs.mkdirSync(resolved, { recursive: true });
      console.log(`[gateway] Recreated missing workspace directory: ${resolved}`);
    }
  } catch (err) {
    console.warn('[gateway] Failed to ensure workspace folder:', err.message);
  }
}

const server = http.createServer((req, res) => {
  if (req.url && req.url.startsWith('/__workspace/')) {
    handleInternalApi(req, res);
    return;
  }

  ensureRequestedWorkspaceFolder(req);

  const proxyReq = http.request(
    {
      hostname: '127.0.0.1',
      port: INTERNAL_PORT,
      path: req.url,
      method: req.method,
      headers: req.headers,
    },
    (proxyRes) => {
      res.writeHead(proxyRes.statusCode || 200, proxyRes.headers);
      proxyRes.pipe(res, { end: true });
    }
  );

  proxyReq.on('error', () => {
    if (!res.headersSent) {
      res.writeHead(503, { 'Content-Type': 'text/html', 'Retry-After': '2' });
      res.end(
        '<!DOCTYPE html><html><head><meta http-equiv="refresh" content="2"><title>Starting VS Code Studio...</title></head>' +
        '<body style="background:#0b0f17;color:#e2e8f0;font-family:system-ui,sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;">' +
        '<div>Starting VS Code Web Studio...</div></body></html>'
      );
    }
  });

  req.pipe(proxyReq, { end: true });
});

server.on('upgrade', (req, socket, head) => {
  const upstream = net.connect(INTERNAL_PORT, '127.0.0.1', () => {
    let rawHeaders = `${req.method} ${req.url} HTTP/${req.httpVersion}\r\n`;
    for (let i = 0; i < req.rawHeaders.length; i += 2) {
      rawHeaders += `${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}\r\n`;
    }
    rawHeaders += '\r\n';
    upstream.write(rawHeaders);
    if (head && head.length > 0) {
      upstream.write(head);
    }
    upstream.pipe(socket);
    socket.pipe(upstream);
  });

  upstream.on('error', () => socket.destroy());
  socket.on('error', () => upstream.destroy());
});

startCodeServer();

server.listen(PUBLIC_PORT, '0.0.0.0', () => {
  console.log(`[gateway] VS Code Web gateway listening on 0.0.0.0:${PUBLIC_PORT} -> 127.0.0.1:${INTERNAL_PORT}`);
});
