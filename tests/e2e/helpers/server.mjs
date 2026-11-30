import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';

const PROJECT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const DEFAULT_N8N_API_KEY = process.env.N8N_API_KEY || 'ikpp-e2e-n8n-key';

async function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      srv.close((err) => {
        if (err) reject(err);
        else resolve(port);
      });
    });
  });
}

function resolveServerSpawnSpec(options = {}) {
  const customCmd = options.serverCmd || process.env.E2E_SERVER_CMD;
  if (customCmd) {
    return {
      command: 'bash',
      args: ['-lc', customCmd],
      cwd: options.cwd || PROJECT_ROOT,
      label: customCmd,
    };
  }

  const builtEntry = path.join(PROJECT_ROOT, 'server', 'dist', 'index.js');
  if (fs.existsSync(builtEntry)) {
    return {
      command: process.execPath,
      args: [builtEntry],
      cwd: PROJECT_ROOT,
      label: `node ${builtEntry}`,
    };
  }

  const serverPkgPath = path.join(PROJECT_ROOT, 'server', 'package.json');
  if (fs.existsSync(serverPkgPath)) {
    try {
      const pkg = JSON.parse(fs.readFileSync(serverPkgPath, 'utf8'));
      if (pkg.scripts && pkg.scripts.start) {
        return {
          command: 'npm',
          args: ['--prefix', path.join(PROJECT_ROOT, 'server'), 'start'],
          cwd: PROJECT_ROOT,
          label: 'npm --prefix server start',
        };
      }
    } catch {
      // Fall through to dev script fallback
    }
  }

  return {
    command: 'npm',
    args: ['--prefix', path.join(PROJECT_ROOT, 'server'), 'run', 'dev'],
    cwd: PROJECT_ROOT,
    label: 'npm --prefix server run dev',
  };
}

async function pollHealth(baseUrl, timeoutMs, getChildStatus, getLogs) {
  const deadline = Date.now() + timeoutMs;
  let lastError = 'No health response received';

  while (Date.now() < deadline) {
    const childStatus = getChildStatus();
    if (childStatus && childStatus.exited) {
      throw new Error(
        `Server exited early (code=${childStatus.code}, signal=${childStatus.signal}) before /api/health became ready.\n--- Server Logs ---\n${getLogs()}`
      );
    }

    try {
      const res = await fetch(`${baseUrl}/api/health`, {
        signal: AbortSignal.timeout(2000),
      });
      if (res.status === 200) {
        const data = await res.json().catch(() => null);
        if (data && data.status === 'ok') {
          return data;
        }
        lastError = `Unexpected /api/health payload: ${JSON.stringify(data)}`;
      } else {
        lastError = `HTTP ${res.status} from /api/health`;
      }
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }

    await new Promise((r) => setTimeout(r, 200));
  }

  throw new Error(
    `Timed out after ${timeoutMs}ms waiting for ${baseUrl}/api/health (${lastError}).\n--- Server Logs ---\n${getLogs()}`
  );
}

async function killProcessTree(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) {
    return;
  }

  const sendSignal = (sig) => {
    try {
      // Negative PID kills the detached process group on Linux
      process.kill(-child.pid, sig);
    } catch {
      try {
        child.kill(sig);
      } catch {
        // Already exited
      }
    }
  };

  sendSignal('SIGTERM');

  await new Promise((resolve) => {
    const timer = setTimeout(() => {
      sendSignal('SIGKILL');
      resolve();
    }, 3000);

    child.once('exit', () => {
      clearTimeout(timer);
      resolve();
    });
  });
}

/**
 * Dual-mode E2E server manager.
 * - If E2E_BASE_URL is set (and options.forceSpawn is not true), connects to external server.
 * - Otherwise spawns an isolated server instance on an ephemeral port with a fresh SQLite DB.
 */
export async function startTestServer(options = {}) {
  const externalUrl = !options.forceSpawn && (options.baseUrl || process.env.E2E_BASE_URL);
  const timeoutMs = options.timeoutMs || 20000;
  const n8nApiKey = options.n8nApiKey || DEFAULT_N8N_API_KEY;

  if (externalUrl) {
    const normalizedUrl = externalUrl.replace(/\/+$/, '');
    const health = await pollHealth(normalizedUrl, timeoutMs, () => null, () => '(external server)');
    return {
      baseUrl: normalizedUrl,
      n8nApiKey,
      isExternal: true,
      health,
      dbPath: null,
      tmpDir: null,
      getLogs: () => '',
      stop: async () => {},
    };
  }

  const port = await getFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ikpp-e2e-'));
  const dbPath = path.join(tmpDir, 'test.sqlite');
  const spawnSpec = resolveServerSpawnSpec(options);

  const env = {
    ...process.env,
    PORT: String(port),
    HOST: '127.0.0.1',
    DB_CLIENT: 'sqlite',
    DATABASE_URL: dbPath,
    NODE_ENV: 'test',
    ALLOW_TEST_CLOCK: 'true',
    ENABLE_TEST_CLOCK: 'true',
    JWT_SECRET: process.env.JWT_SECRET || 'ikpp-e2e-jwt-secret-2026',
    QR_HMAC_SECRET: process.env.QR_HMAC_SECRET || 'ikpp-e2e-qr-secret-2026',
    N8N_API_KEY: n8nApiKey,
    ...(options.env || {}),
  };

  const logChunks = [];
  const appendLog = (prefix, chunk) => {
    logChunks.push(`[${prefix}] ${chunk.toString('utf8')}`);
    if (logChunks.length > 400) {
      logChunks.splice(0, logChunks.length - 400);
    }
  };
  const getLogs = () => logChunks.join('');

  const child = spawn(spawnSpec.command, spawnSpec.args, {
    cwd: spawnSpec.cwd,
    env,
    detached: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  const childStatus = { exited: false, code: null, signal: null };
  child.on('exit', (code, signal) => {
    childStatus.exited = true;
    childStatus.code = code;
    childStatus.signal = signal;
  });

  if (child.stdout) child.stdout.on('data', (d) => appendLog('stdout', d));
  if (child.stderr) child.stderr.on('data', (d) => appendLog('stderr', d));

  let stopped = false;
  const cleanupSync = () => {
    if (stopped) return;
    stopped = true;
    try {
      if (child.exitCode === null && child.signalCode === null) {
        process.kill(-child.pid, 'SIGKILL');
      }
    } catch {
      // Ignore already exited
    }
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // Ignore cleanup race
    }
  };

  process.once('exit', cleanupSync);

  const stop = async () => {
    if (stopped) return;
    stopped = true;
    process.removeListener('exit', cleanupSync);
    await killProcessTree(child);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  };

  try {
    const health = await pollHealth(baseUrl, timeoutMs, () => childStatus, getLogs);
    return {
      baseUrl,
      port,
      n8nApiKey,
      isExternal: false,
      health,
      dbPath,
      tmpDir,
      spawnLabel: spawnSpec.label,
      getLogs,
      stop,
    };
  } catch (err) {
    await stop();
    throw err;
  }
}
