// npm run viewer: start the optional documentation viewer. It installs what the viewer needs on first use.
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

process.chdir(fileURLToPath(new URL('../', import.meta.url)));
const time = file => fs.statSync(file, { throwIfNoEntry: false })?.mtimeMs ?? 0;

// npm writes its own lock file last, so an older one means a missing, interrupted or outdated install.
function install(folder) {
  const installed = time(path.join(folder, 'node_modules/.package-lock.json'));
  if (installed && installed >= time(path.join(folder, 'package-lock.json'))) return;
  console.log(folder === '.' ? 'Installing the workspace tools.' : 'Installing the viewer. This happens on first use and after an upgrade.');
  const npm = spawnSync('npm', ['ci', '--ignore-scripts', '--no-audit', '--no-fund'], { cwd: folder, stdio: 'inherit', shell: process.platform === 'win32' });
  if (npm.status !== 0) process.exit(npm.status || 1);
}
install('.');
await import('./setup.mjs'); // Stops here with a clear line when Node.js is too old.
install('viewer');

const args = process.argv.slice(2);
if (!args.some(arg => arg.startsWith('--open') || arg === '--no-open')) args.push('--open');
const astro = spawn(process.execPath, ['viewer/node_modules/astro/bin/astro.mjs', 'dev', '--root', 'viewer', ...args.filter(arg => arg !== '--no-open')], {
  stdio: 'inherit',
  // No usage data leaves the computer, and the server stops with this command also when an agent starts it.
  env: { ...process.env, ASTRO_TELEMETRY_DISABLED: '1', ASTRO_DEV_BACKGROUND: '0' }
});
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => astro.kill(signal));
astro.on('exit', code => { process.exitCode = code ?? 0; });
