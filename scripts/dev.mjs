import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const vite = spawn(process.execPath, ['node_modules/vite/bin/vite.js'], { stdio: 'inherit', windowsHide: true });
let desktop;
let closing = false;
function close(code = 0) {
  if (closing) return;
  closing = true;
  desktop?.kill();
  vite.kill();
  process.exitCode = code;
}
process.on('SIGINT', () => close());
process.on('SIGTERM', () => close());
vite.on('error', error => { console.error(error.message); close(1); });
vite.on('exit', code => { if (!closing) close(code || 1); });
try {
  let ready = false;
  for (let attempt = 0; attempt < 100 && !closing; attempt++) {
    try { ready = (await fetch('http://127.0.0.1:5173', { signal: AbortSignal.timeout(1000) })).ok; } catch {}
    if (ready) break;
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  if (!ready || closing) throw new Error('Não foi possível iniciar a interface do NEXUS.');
  const env = { ...process.env, NEXUS_DEV_URL: 'http://127.0.0.1:5173' };
  delete env.ELECTRON_RUN_AS_NODE;
  desktop = spawn(require('electron'), ['.'], { stdio: 'inherit', env, windowsHide: true });
  desktop.on('error', error => { console.error(error.message); close(1); });
  desktop.on('exit', code => close(code || 0));
} catch (error) {
  console.error(error.message);
  close(1);
}
