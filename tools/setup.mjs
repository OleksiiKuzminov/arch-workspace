// Loaded before the other tools by the npm scripts, so a missing step gives one clear line and not a stack trace.
import fs from 'node:fs';

const root = new URL('../', import.meta.url);
const pkg = JSON.parse(fs.readFileSync(new URL('package.json', root), 'utf8'));
const needed = Number(/\d+/.exec(pkg.engines.node)[0]);
const packages = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies });

function stop(message) {
  console.error(message);
  process.exit(1);
}

if (Number(process.versions.node.split('.')[0]) < needed) {
  stop('This workspace needs Node.js ' + needed + ' or newer. You have ' + process.versions.node + '. Get a newer version from https://nodejs.org');
}
if (packages.some(name => !fs.existsSync(new URL('node_modules/' + name, root)))) {
  stop('Dependencies are missing. Run this first: npm ci --ignore-scripts');
}
