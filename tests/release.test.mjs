import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import { omitted } from '../tools/create.mjs';
import { managed } from '../tools/upgrade.mjs';

const git = (...args) => spawnSync('git', args, { encoding: 'utf8' });
const { version } = JSON.parse(fs.readFileSync('starter.json', 'utf8'));
const tag = 'refs/tags/v' + version;
const copied = ['workspace.yaml', '.workspace-base.json'].some(file => fs.existsSync(file));
const skip = copied ? 'only the starter has releases'
  : git('rev-parse', '--verify', '--quiet', tag).status !== 0 && 'v' + version + ' is not tagged yet';

test('files that projects receive do not change under a released version', { skip }, () => {
  const diff = git('diff', '--name-only', '--no-renames', '-z', tag);
  assert.equal(diff.status, 0, diff.stderr);
  const received = file => managed.test(file) && !omitted.some(item => item.endsWith('/') ? file.startsWith(item) : file === item);
  assert.deepEqual(diff.stdout.split('\0').filter(received), [],
    'v' + version + ' is already released. Raise the version in starter.json, see "Release the starter" in README.md');
});
