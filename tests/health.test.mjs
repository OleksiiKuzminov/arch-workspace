import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync, execFileSync } from 'node:child_process';
import { inspect, graph, affected } from '../tools/health.mjs';
import { overview } from '../tools/overview.mjs';
import { catalogIndex } from '../tools/project.mjs';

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

test('collects inline open questions by location without copying their text', t => {
  const dir = fixture(t);
  const file = path.join(dir, 'docs/systems/register.md');
  const before = fs.readFileSync(file, 'utf8').trimEnd();
  const line = before.split('\n').length + 2;
  fs.writeFileSync(file, before + '\n\nOpen question: Who rotates the SYNTHETIC key?\n\n' +
    '- Open question: Is there a sandbox?\n- Mark gaps as `Open question:` in place.\n\n' +
    'Open question: Tracked as [Q1](../open-questions.md).\n');
  const capability = path.join(dir, 'catalog/check-release.yaml');
  fs.writeFileSync(capability, fs.readFileSync(capability, 'utf8').replace(
    'open_questions: ["Open question: Q1 in docs/open-questions.md"]',
    'open_questions: ["Open question: Q1 in docs/open-questions.md", "Which region applies?"]'));
  const questions = inspect(dir, '2026-12-25').findings.filter(f => f.category === 'questions');
  const at = name => questions.filter(f => f.file.endsWith(name)).map(f => f.message);
  assert.deepEqual(at('register.md'), [`Answer or register 2 open questions, lines ${line}, ${line + 2}`]);
  assert.deepEqual(at('check-release.yaml'), ['Answer or register 1 open question']);
  assert.deepEqual(at('open-questions.md'), ['Follow up Q1']);
  assert.ok(questions.every(f => f.severity === 'info' && !f.message.includes('SYNTHETIC')));
});

test('untouched starter has zero warnings or errors', t => {
  const { nodes, findings } = inspect('.', '2026-12-25');
  const started = fs.existsSync('workspace.yaml') ||
    [...nodes.values()].some(n => n.kind && !['0001-record-architecture-decisions.md', '0002-optional-documentation-viewer.md', '0003-mark-harmless-lines.md'].includes(path.basename(n.rel)));
  if (started) return t.skip('this copy holds project records');
  // Review dates move independently of this fixed date, so freshness has its own test.
  assert.deepEqual(
    findings.filter(f => f.category !== 'freshness' && f.severity !== 'info'),
    [],
    'clean root starter must emit zero errors or warnings'
  );
});

test('flags unlinked standalone .mmd diagrams as orphans', t => {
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

// A small workspace of its own, so these tests do not depend on records at the repository root.
function workspace(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'workspace-report-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const entry of [
    'tools',
    'package.json',
    'catalog/schema.json',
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
  put('catalog/catalog.yaml', catalogIndex([]));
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
  return { dir, put };
}

test('project check passes once the project has its own records', t => {
  const { dir, put } = workspace(t);
  // Guard first. Running the starter's tests from here would call this test again.
  const { scripts } = JSON.parse(fs.readFileSync('package.json', 'utf8'));
  assert.doesNotMatch(scripts.check, /\btest\b/, 'project check must not run the starter tests');
  put('docs/systems/crm.md',
    '---\nid: crm\nowner: team\nstatus: draft\nlast-reviewed: 2026-12-25\n---\n# CRM\n');
  const npm = (...args) => spawnSync('npm', ['run', '-s', ...args], {
    cwd: dir, encoding: 'utf8', shell: process.platform === 'win32', env: { ...process.env, HEALTH_BASE: '' }
  });
  assert.equal(npm('indexes').status, 0);
  const result = npm('check');
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stdout, /orphans \| docs\/systems\/crm\.md/);
});

test('failed health checks never leave previous passing JSON or graph reports in place', t => {
  const { dir } = workspace(t);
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

test('a base commit that a force push removed skips tracing and says so', t => {
  const { dir } = workspace(t);
  const git = (...args) => execFileSync('git',
    ['-C', dir, '-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false', ...args]);
  git('init', '-q');
  git('add', '.');
  git('commit', '-qm', 'rewritten history');
  const missing = 'a'.repeat(40);
  const result = spawnSync(process.execPath, ['tools/report.mjs'], {
    cwd: dir, encoding: 'utf8', env: { ...process.env, HEALTH_BASE: missing }
  });
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stderr, new RegExp('Base commit ' + missing + ' is not in this clone'));
  const report = fs.readFileSync(path.join(dir, 'reports/health.md'), 'utf8');
  assert.match(report, /Not traced: the base commit is not in this clone/);
  assert.doesNotMatch(report, /No matched records/);
});

test('reports an ID that two people used for different questions or work items', t => {
  const dir = fixture(t);
  const file = path.join(dir, 'docs/open-questions.md');
  const text = fs.readFileSync(file, 'utf8').trimEnd();
  const repeated = () => inspect(dir, '2026-12-25').findings.filter(f => /^Repeated ID/.test(f.message));
  assert.deepEqual(repeated(), []);
  fs.writeFileSync(file, text + '\n| Q1 | Another SYNTHETIC question? | Release lead | Nothing | None | open | |\n');
  const [found, ...others] = repeated();
  assert.deepEqual(others, []);
  assert.equal(found.message, 'Repeated ID Q1. Give one of the rows a new ID');
  assert.equal(found.severity, 'warning');
  assert.ok(found.file.endsWith('docs/open-questions.md'));
});

test('a question counts as closed when text follows the status word', t => {
  const dir = fixture(t);
  const file = path.join(dir, 'docs/open-questions.md');
  const text = fs.readFileSync(file, 'utf8').trimEnd();
  const messages = status => {
    fs.writeFileSync(file, text + '\n| Q2 | A SYNTHETIC question? | Release lead | Nothing | None | ' + status + ' | |\n');
    return inspect(dir, '2026-12-25').findings.filter(f => f.message.includes('Q2')).map(f => f.severity + ': ' + f.message);
  };
  for (const status of ['Closed', 'done', '**Closed**', 'Closed (ADR-0002)', 'Resolved by ADR-0002', 'Answered: see the contract', 'Closed 2026-12-25', 'Resolved - no change', '`closed`', '(closed)', '[Closed](../architecture/adrs/0001-advisory.md)']) {
    assert.deepEqual(messages(status), [], status);
  }
  for (const status of ['Open', 'open, waiting for the vendor', '']) {
    assert.deepEqual(messages(status), ['info: Follow up Q2'], status);
  }
  // A quiet mistake here would hide a question, so anything else stays open and is named.
  for (const status of ['Closed when the vendor replies', 'Answered?', 'Not closed', 'SYNTHETIC', 'Finished']) {
    assert.deepEqual(messages(status), ['info: Follow up Q2',
      'warning: Use a listed status for Q2, or it stays open: open, closed, resolved, answered, done'], status);
  }
});

test('the summary keeps a work item whose next action only starts with the word done', t => {
  const dir = fixture(t);
  fs.writeFileSync(path.join(dir, 'workspace.yaml'), 'project: {phase: null, objectives: []}\n');
  fs.writeFileSync(path.join(dir, 'README.md'), '# Demo\n<!-- generated:start -->\n<!-- generated:end -->\n');
  const row = (id, next) => '| ' + id + ' | Outcome of ' + id + ' | Team | - | ' + next + ' | Signed |\n';
  fs.writeFileSync(path.join(dir, 'docs/plan.md'), '| ID | Outcome | Owner role | Depends on | Next action | Done when |\n| --- | --- | --- | --- | --- | --- |\n' +
    row('W1', 'Done. Signed on 2026-12-25') + row('W2', 'Done when the owner signs') + row('W3', '**Done**') + row('W4', 'Ask the owner'));
  const summary = overview(dir, new Map());
  assert.deepEqual([...summary.matchAll(/^- (W\d):/gm)].map(m => m[1]), ['W2', 'W4']);
});

test('reports template text left in a document that was approved or accepted', t => {
  const dir = fixture(t);
  const write = (status, body) => fs.writeFileSync(path.join(dir, 'docs/notes.md'),
    '---\nid: notes\nowner: team\nstatus: ' + status + '\nlast-reviewed: 2026-12-25\n---\n' + body);
  const found = file => inspect(dir, '2026-12-25').findings.filter(f => f.category === 'template' && f.file.endsWith(file)).map(f => f.severity + ': ' + f.message);
  const left = '# <Observable outcome>\n\nLimit: TBD\n\nChosen option: "<option>", because it is cheaper.\n';
  write('draft', left);
  assert.deepEqual(found('notes.md'), []);
  write('approved', left);
  assert.deepEqual(found('notes.md'), ['warning: Marked approved, but template text or a placeholder is left on lines 7, 9, 11']);
  write('approved', '# Notes\n\nCall `GET /orders/<order id>` within <5 minutes, see <https://example.invalid/a>.<br>Next.\n\n```\n<Workflow name> TODO\n```\n');
  assert.deepEqual(found('notes.md'), []);

  const adr = path.join(dir, 'architecture/adrs/0001-advisory.md');
  fs.writeFileSync(adr, fs.readFileSync(adr, 'utf8').replace('status: proposed', 'status: accepted').trimEnd() + '\n\nBecause <justification>.\n');
  assert.equal(found('0001-advisory.md').length, 1);
});
