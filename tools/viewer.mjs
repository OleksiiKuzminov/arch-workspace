// npm run viewer: start the optional documentation viewer. It installs what the viewer needs on first use.
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

process.chdir(fileURLToPath(new URL('../', import.meta.url)));
const time = file => fs.statSync(file, { throwIfNoEntry: false })?.mtimeMs ?? 0;

function existingFile(file) {
  return file && fs.existsSync(file) ? fs.realpathSync.native(file) : null;
}

function npmCliBeside(binPath) {
  if (!binPath) return null;
  try {
    const resolved = fs.realpathSync.native(binPath);
    if (resolved.endsWith(`${path.sep}npm-cli.js`) || resolved.endsWith('/npm-cli.js')) return resolved;
    return existingFile(path.join(path.dirname(resolved), 'node_modules', 'npm', 'bin', 'npm-cli.js'));
  } catch {
    return null;
  }
}

function findOnPath(names) {
  const pathEnv = process.env.PATH || process.env.Path || '';
  for (const dir of pathEnv.split(path.delimiter)) {
    if (!dir) continue;
    for (const name of names) {
      const candidate = path.join(dir, name);
      if (fs.existsSync(candidate)) return candidate;
    }
  }
  return null;
}

// Prefer the npm that launched this process, then the npm shipped with this Node install.
function npmCli() {
  const win = process.platform === 'win32';
  const candidates = [
    process.env.npm_execpath,
    path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js'),
    path.join(path.dirname(process.execPath), '..', 'lib', 'node_modules', 'npm', 'bin', 'npm-cli.js'),
    npmCliBeside(findOnPath(win ? ['npm.cmd', 'npm.exe', 'npm'] : ['npm']))
  ];
  for (const candidate of candidates) {
    const found = existingFile(candidate);
    if (found) return found;
  }
  return null;
}

// npm writes its own lock file last, so an older one means a missing, interrupted or outdated install.
function install(folder) {
  const installed = time(path.join(folder, 'node_modules/.package-lock.json'));
  if (installed && installed >= time(path.join(folder, 'package-lock.json'))) return;
  console.log(folder === '.' ? 'Installing the workspace tools.' : 'Installing the viewer. This happens on first use and after an upgrade.');
  const cli = npmCli();
  if (!cli) {
    console.error('npm is missing. Install Node.js 22 or newer, then run this command again.');
    process.exit(1);
  }
  // Run npm through Node so Windows never has to spawn npm.cmd, and inherit stdio so install output stays visible when stdout is not a TTY.
  const npm = spawnSync(process.execPath, [cli, 'ci', '--ignore-scripts', '--no-audit', '--no-fund'], {
    cwd: folder,
    stdio: 'inherit',
    env: { ...process.env, npm_execpath: cli }
  });
  if (npm.error) {
    console.error(npm.error.message);
    process.exit(1);
  }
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
