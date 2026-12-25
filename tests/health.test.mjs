import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync, execFileSync } from 'node:child_process';
import { inspect, graph, affected } from '../tools/health.mjs';

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),'workspace-health-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  fs.cpSync('examples/release-review',dir,{recursive:true});
  return dir;
}

test('dependency closure terminates on cycles and includes indirect users', () => {
  const p = inspect('examples/release-review','2026-12-25');
  assert.equal(p.findings.some(f=>f.severity==='error'),false);
  assert.match(graph([p]),/register-read/);
  const hits = affected(p.edges,['register']);
  for (const id of ['register-read','check-release','release-check','req-review']) assert.ok(hits.includes(id));
  assert.equal(new Set(hits).size,hits.length);
});

test('freshness has an inclusive boundary and never writes review dates',t=>{
  const dir = fixture(t);
  const file = path.join(dir,'docs/systems/register.md');
  const text = fs.readFileSync(file,'utf8').replace('status: draft','status: draft\nreview-interval-days: 10');
  fs.writeFileSync(file,text);
  const due = day=>inspect(dir,day).findings.some(f=>f.category==='freshness' && f.file.endsWith('register.md'));
  assert.equal(due('2027-01-03'),false);
  assert.equal(due('2027-01-04'),true);
  assert.equal(fs.readFileSync(file,'utf8'),text);
});

test('reports orphan, invalid capability dependency, unanswered question and plan drift',t=>{
  const dir = fixture(t);
  fs.writeFileSync(path.join(dir,'architecture/design/isolated.md'),
    '---\nid: isolated\nowner: team\nstatus: draft\nlast-reviewed: 2026-12-25\ncapability_refs: [missing]\n---\n# Test');
  fs.writeFileSync(path.join(dir,'workspace.yaml'),
    'priorities: [first]\nsources: []\nonboarding: {pending: []}\n');
  const {findings} = inspect(dir,'2026-12-25');
  for (const category of ['orphans','references','questions','consistency']) {
    assert.ok(findings.some(f=>f.category===category),category);
  }
});

test('root starter has zero warnings or errors and flags unlinked standalone .mmd diagrams as orphans', t => {
  const rootHealth = inspect('.', '2026-12-25');
  assert.deepEqual(
    rootHealth.findings.filter(f => f.severity === 'error' || f.severity === 'warning'),
    [],
    'clean root starter must emit zero errors or warnings'
  );

  const dir = fixture(t);
  fs.mkdirSync(path.join(dir, 'architecture/diagrams'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'architecture/diagrams/orphan-view.mmd'), 'flowchart LR\n  A --> B\n');
  const withOrphanDiag = inspect(dir, '2026-12-25');
  assert.equal(
    withOrphanDiag.findings.some(
      f => f.category === 'orphans' && f.file.endsWith('architecture/diagrams/orphan-view.mmd')
    ),
    true,
    'unlinked standalone .mmd diagram must be reported as an orphan'
  );

  // Linking the diagram from a design doc resolves the orphan warning
  const designFile = path.join(dir, 'architecture/design/pilot.md');
  fs.writeFileSync(designFile, fs.readFileSync(designFile, 'utf8') + '\nSee [diagram](../diagrams/orphan-view.mmd).\n');
  const linkedDiag = inspect(dir, '2026-12-25');
  assert.equal(
    linkedDiag.findings.some(
      f => f.category === 'orphans' && f.file.endsWith('architecture/diagrams/orphan-view.mmd')
    ),
    false,
    'linked standalone .mmd diagram must not be reported as an orphan'
  );
});

test('failed health checks never leave previous passing JSON or graph reports in place', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'workspace-report-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const entry of [
    'tools',
    'catalog/schema.json',
    'catalog/catalog.yaml',
    'examples/release-review',
    'workspace.schema.json',
    '.agents/skills/init-workspace/assets'
  ]) {
    fs.cpSync(entry, path.join(dir, entry), { recursive: true });
  }
  const put = (file, content) => {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), content);
  };
  put('AGENTS.md', '# Agents\n');
  for (const id of ['context', 'open-questions']) {
    put(`docs/${id}.md`, `---\nid: ${id}\nowner: team\nstatus: draft\nlast-reviewed: 2026-12-25\n---\n# ${id}\n`);
  }
  for (const file of [
    'docs/systems/catalog.md',
    'docs/integrations/README.md',
    'docs/workflows/README.md',
    'docs/requirements/README.md',
    'architecture/adrs/README.md',
    'architecture/spikes/README.md',
    'architecture/reviews/README.md',
    'architecture/design/README.md'
  ]) {
    put(
      file,
      `---\nid: ${file.split('/')[1]}\nowner: team\nstatus: draft\nlast-reviewed: 2026-12-25\n---\n<!-- generated:start -->\n| ID | Title | Owner | Status | Last reviewed |\n| --- | --- | --- | --- | --- |\n<!-- generated:end -->\n`
    );
  }
  fs.symlinkSync(path.resolve('node_modules'), path.join(dir, 'node_modules'), 'junction');

  const runHealth = (env = {}) =>
    spawnSync(process.execPath, ['tools/report.mjs'], {
      cwd: dir,
      encoding: 'utf8',
      env: { ...process.env, HEALTH_BASE: '', ...env }
    });

  const first = runHealth();
  assert.equal(first.status, 0, first.stdout + first.stderr);
  const firstJson = JSON.parse(fs.readFileSync(path.join(dir, 'reports/health.json'), 'utf8'));
  assert.equal(firstJson.checks['lint-docs'], 'passed');
  assert.ok(fs.existsSync(path.join(dir, 'reports/dependencies.mmd')));

  // 1. Fail lint-docs after a passing run: previous passing health.json / graph must not survive
  const marker = ['ghp', 'SYNTHETIC_PROBE_ONLY'].join('_');
  fs.writeFileSync(path.join(dir, 'docs/leak.txt'), marker);
  const second = runHealth();
  assert.equal(second.status, 1);
  if (fs.existsSync(path.join(dir, 'reports/health.json'))) {
    const failedJson = JSON.parse(fs.readFileSync(path.join(dir, 'reports/health.json'), 'utf8'));
    assert.equal(failedJson.checks['lint-docs'], 'failed');
    assert.equal(JSON.stringify(failedJson).includes(marker), false);
  }
  assert.equal(fs.existsSync(path.join(dir, 'reports/dependencies.mmd')), false);

  // Restore passing state, then trigger an exception via invalid HEALTH_BASE
  fs.unlinkSync(path.join(dir, 'docs/leak.txt'));
  assert.equal(runHealth().status, 0);
  assert.ok(fs.existsSync(path.join(dir, 'reports/health.json')));

  const third = runHealth({ HEALTH_BASE: 'not-a-sha' });
  assert.notEqual(third.status, 0);
  assert.equal(fs.existsSync(path.join(dir, 'reports/health.json')), false);

  // Changing a standalone sequence diagram (.mmd) must trace affected contract, capability and workflow
  const git = (...args) =>
    execFileSync(
      'git',
      ['-C', dir, '-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false', ...args],
      { encoding: 'utf8' }
    ).trim();
  git('init', '-q');
  git('add', '.');
  git('commit', '-qm', 'base');
  const baseSha = git('rev-parse', 'HEAD');

  const seqPath = path.join(dir, 'examples/release-review/docs/integrations/register/sequence.mmd');
  fs.writeFileSync(seqPath, fs.readFileSync(seqPath, 'utf8') + '\n%% note\n');
  git('add', '.');
  git('commit', '-qm', 'update sequence diagram');

  const fourth = runHealth({ HEALTH_BASE: baseSha });
  assert.equal(fourth.status, 0, fourth.stdout + fourth.stderr);
  const fourthJson = JSON.parse(fs.readFileSync(path.join(dir, 'reports/health.json'), 'utf8'));
  for (const expected of [
    'examples/release-review/docs/integrations/register/sequence.mmd',
    'examples/release-review/docs/integrations/register/contract.md',
    'examples/release-review/catalog/check-release.yaml',
    'examples/release-review/docs/workflows/release-check/workflow.md'
  ]) {
    assert.ok(fourthJson.impact.includes(expected), 'missing impact for ' + expected);
  }
});
