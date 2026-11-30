import { spawn } from 'node:child_process';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const devUrl = 'http://127.0.0.1:3000';

function checkServerReady(url) {
  return new Promise((resolve) => {
    const req = http.get(url, (res) => {
      res.resume();
      resolve(res.statusCode >= 200 && res.statusCode < 500);
    });
    req.on('error', () => resolve(false));
    req.setTimeout(600, () => {
      req.destroy();
      resolve(false);
    });
  });
}

async function waitForServer(url, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await checkServerReady(url)) return true;
    await new Promise((r) => setTimeout(r, 250));
  }
  return false;
}

const isAlreadyUp = await checkServerReady(devUrl);
let viteProc = null;

if (!isAlreadyUp) {
  const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  viteProc = spawn(npmCmd, ['run', 'dev'], {
    cwd: rootDir,
    stdio: 'inherit',
  });
}

const ready = await waitForServer(devUrl);
if (!ready) {
  console.error(`Timed out waiting for Vite dev server at ${devUrl}`);
  if (viteProc) viteProc.kill();
  process.exit(1);
}

const electronBin = path.join(
  rootDir,
  'node_modules',
  '.bin',
  process.platform === 'win32' ? 'electron.cmd' : 'electron'
);

const electronProc = spawn(electronBin, ['.'], {
  cwd: rootDir,
  stdio: 'inherit',
  env: {
    ...process.env,
    VITE_DEV_SERVER_URL: devUrl,
  },
});

electronProc.on('close', (code) => {
  if (viteProc) viteProc.kill();
  process.exit(code ?? 0);
});

process.on('SIGINT', () => {
  electronProc.kill('SIGINT');
  if (viteProc) viteProc.kill('SIGINT');
});
