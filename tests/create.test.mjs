import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync, spawnSync } from 'node:child_process';
import { parse } from 'yaml';
import { omitted } from '../tools/create.mjs';
import { inspect } from '../tools/health.mjs';
import { upgrade } from '../tools/upgrade.mjs';

const copied = ['workspace.yaml', '.workspace-base.json'].some(file => fs.existsSync(file));
const skip = copied && 'projects are created from the starter only';

function starter(t) {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'arch-create-')));
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  const repo = path.join(base, 'starter');
  const local = new Set(['.git', 'node_modules', 'viewer/node_modules', 'reports'].map(name => path.resolve(name)));
  fs.cpSync('.', repo, { recursive: true, verbatimSymlinks: true, filter: src => !local.has(path.resolve(src)) });
  const git = (dir, ...args) => execFileSync('git', ['-C', dir, '-c', 'user.name=Test',
    '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false', ...args],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const commit = (dir, message) => {
    git(dir, 'add', '-A');
    git(dir, 'commit', '-qm', message);
    return git(dir, 'rev-parse', 'HEAD');
  };
  git(base, 'init', '-q', '-b', 'main', repo);
  const sha = commit(repo, 'starter');
  fs.symlinkSync(path.resolve('node_modules'), path.join(repo, 'node_modules'), 'junction');
  const create = (...args) => {
    const result = spawnSync(process.execPath, ['tools/create.mjs', ...args], { cwd: repo, encoding: 'utf8' });
    return { status: result.status, log: result.stdout + result.stderr };
  };
  return { base, repo, sha, git, commit, create };
}

test('creates a project that holds no starter-only files and passes its own check', { skip }, t => {
  const { base, sha, create } = starter(t);
  const project = path.join(base, 'payments');
  const result = create(project, '--name', 'Payments: phase 2');
  assert.equal(result.status, 0, result.log);
  const read = file => fs.readFileSync(path.join(project, file), 'utf8');
  for (const gone of ['tests', 'examples', 'docs/maintenance.md', 'docs/upgrades.md', 'docs/knowledge-sync.md', '.github/workflows/pages.yml']) {
    assert.equal(fs.existsSync(path.join(project, gone)), false, gone);
  }
  const baseline = JSON.parse(read('.workspace-base.json'));
  assert.equal(baseline.commit, sha);
  assert.equal(baseline.version, JSON.parse(fs.readFileSync('starter.json', 'utf8')).version);
  assert.match(read('README.md'), /^# Payments: phase 2\r?\n/);
  assert.equal(parse(read('workspace.yaml')).project.name, 'Payments: phase 2');
  assert.ok(fs.lstatSync(path.join(project, '.claude/skills/adr-writer')).isSymbolicLink());
  // The starter's own decisions stay in the starter, so the project's first decision is ADR-0002.
  assert.deepEqual(fs.readdirSync(path.join(project, 'architecture/adrs')).sort(), ['0001-record-architecture-decisions.md', 'README.md']);
  assert.doesNotMatch(read('architecture/adrs/README.md'), /ADR-0002/);

  fs.symlinkSync(path.resolve('node_modules'), path.join(project, 'node_modules'), 'junction');
  const check = spawnSync(process.execPath, ['tools/report.mjs'],
    { cwd: project, encoding: 'utf8', env: { ...process.env, HEALTH_BASE: '' } });
  assert.equal(check.status, 0, check.stdout + check.stderr);
});

test('a new project is only asked to review its own pages', { skip }, t => {
  const { base, repo, commit, create } = starter(t);
  for (const page of ['docs/context.md', 'docs/open-questions.md', 'docs/glossary.md']) {
    const file = path.join(repo, page);
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(/^last-reviewed: .*$/m, 'last-reviewed: 2020-01-01'));
  }
  commit(repo, 'an old starter');
  const project = path.join(base, 'payments');
  assert.equal(create(project).status, 0);
  const due = day => inspect(project, day).findings.filter(f => f.category === 'freshness');
  assert.deepEqual(due(new Date().toISOString().slice(0, 10)), []);
  const later = due('2099-01-01');
  assert.ok(later.some(f => f.file.endsWith('docs/context.md')));
  assert.deepEqual(later.filter(f => f.owner === 'Workspace maintainers'), []);
  // Taking ownership of a starter page starts its review clock.
  const glossary = path.join(project, 'docs/glossary.md');
  fs.writeFileSync(glossary, fs.readFileSync(glossary, 'utf8').replace('owner: Workspace maintainers', 'owner: Architect'));
  assert.ok(due('2099-01-01').some(f => f.file.endsWith('docs/glossary.md')));
});

test('a downloaded ZIP and a request for help get instructions', { skip }, t => {
  const { base, repo, create } = starter(t);
  const help = create('--help');
  assert.equal(help.status, 0);
  assert.match(help.log, /npm run workspace:create -- \.\.\/my-project --name/);
  const made = create(path.join(base, 'pay ments'));
  assert.ok(made.log.includes('cd "' + path.join(base, 'pay ments') + '"'), made.log);
  assert.match(made.log, /git init -b main/);
  fs.rmSync(path.join(repo, '.git'), { recursive: true });
  assert.match(create(path.join(base, 'payments')).log, /ZIP.*git clone/s);
});

test('skill links work when Git does not create symlinks, as on Windows', { skip }, t => {
  const { base, repo, create } = starter(t);
  execFileSync('git', ['-C', repo, 'config', 'core.symlinks', 'false']);
  const { status, log } = create(path.join(base, 'payments'));
  assert.equal(status, 0, log);
  assert.match(fs.readFileSync(path.join(base, 'payments/.claude/skills/adr-writer/SKILL.md'), 'utf8'), /name: adr-writer/);
});

test('accepts a freshly cloned empty repository as the target', { skip }, t => {
  const { base, git, create } = starter(t);
  const project = path.join(base, 'cloned');
  git(base, 'init', '-q', '-b', 'main', project);
  const result = create(project);
  assert.equal(result.status, 0, result.log);
  assert.match(fs.readFileSync(path.join(project, 'README.md'), 'utf8'), /^# cloned\r?\n/);
});

test('npm run resolves a relative target from the folder it was typed in', { skip }, t => {
  const { base, repo, create } = starter(t);
  const env = { ...process.env, npm_lifecycle_event: 'workspace:create', INIT_CWD: path.join(repo, 'docs') };
  const result = spawnSync(process.execPath, ['tools/create.mjs', '../../payments'], { cwd: repo, encoding: 'utf8', env });
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.ok(fs.existsSync(path.join(base, 'payments/AGENTS.md')));
  assert.match(create(path.join(base, 'payments')).log, /not empty/);
});

test('refuses unsafe targets and leaves them untouched', { skip }, t => {
  const { base, repo, create } = starter(t);
  const used = path.join(base, 'used');
  fs.mkdirSync(used);
  fs.writeFileSync(path.join(used, 'notes.md'), 'mine');
  assert.match(create(used).log, /not empty.*notes\.md.*new folder/s);
  assert.deepEqual(fs.readdirSync(used), ['notes.md']);
  assert.match(create(path.join(repo, 'inner')).log, /outside the starter/);
  assert.equal(fs.existsSync(path.join(repo, 'inner')), false);
  assert.match(create(path.join(base, 'missing/deep')).log, /parent folder/);
  assert.match(create().log, /target folder/);
  assert.match(create(path.join(base, 'payments'), '--name', 'Two\nlines').log, /single-line/);

  const project = path.join(base, 'payments');
  fs.appendFileSync(path.join(repo, 'AGENTS.md'), '\nlocal edit\n');
  assert.match(create(project).log, /uncommitted changes/);
  assert.equal(fs.existsSync(project), false);
});

test('refuses to create a project from a project copy', { skip }, t => {
  const { base, repo, commit, create } = starter(t);
  fs.writeFileSync(path.join(repo, '.workspace-base.json'), '{}\n');
  commit(repo, 'looks like a copy');
  const project = path.join(base, 'payments');
  assert.match(create(project).log, /Run this from the starter/);
  // A person may have run workspace:init in the starter itself.
  fs.rmSync(path.join(repo, '.workspace-base.json'));
  fs.writeFileSync(path.join(repo, 'workspace.yaml'), 'version: 1\n');
  assert.match(create(project).log, /workspace\.yaml.*workspace:init/s);
  assert.equal(fs.existsSync(project), false);
});

test('upgrades skip the files a project was created without', { skip }, t => {
  const { base, repo, sha, git, commit, create } = starter(t);
  const project = path.join(base, 'payments');
  assert.equal(create(project).status, 0);
  git(base, 'init', '-q', '-b', 'main', project);
  commit(project, 'project');
  git(project, 'switch', '-qc', 'upgrade');

  for (const file of ['README.md', 'templates/adr.md', 'examples/release-review/README.md']) {
    fs.appendFileSync(path.join(repo, file), '\nChanged upstream.\n');
  }
  fs.writeFileSync(path.join(repo, 'tests/added.test.mjs'), '// new\n');
  const to = commit(repo, 'next release');
  const plan = upgrade({ project, repo, to, apply: true });
  assert.equal(plan.from, sha);
  assert.deepEqual(plan.conflicts, []);
  assert.deepEqual(plan.changes, ['templates/adr.md']);
  assert.equal(fs.existsSync(path.join(project, 'tests')), false);
  const baseline = JSON.parse(fs.readFileSync(path.join(project, '.workspace-base.json'), 'utf8'));
  assert.equal(baseline.commit, to);
  assert.deepEqual(baseline.omitted, omitted);
});

test('says what to do when a sandbox blocks the new folder', { skip: skip || process.platform === 'win32' || process.getuid?.() === 0 }, t => {
  const { base, create } = starter(t);
  const parent = path.join(base, 'locked');
  fs.mkdirSync(parent, { mode: 0o555 });
  const result = create(path.join(parent, 'payments'));
  assert.equal(result.status, 1);
  assert.match(result.log, /sandbox/);
  assert.match(result.log, /in your own terminal/);
});
