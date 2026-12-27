import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { parse, stringify } from 'yaml';
import { inspect } from '../tools/health.mjs';

function copy(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'arch-init-'));
  t.after(() => fs.rmSync(dir, {recursive:true, force:true}));
  const file = p => path.join(dir, p);
  const read = p => fs.readFileSync(file(p), 'utf8');
  function put(p, text) {
    fs.mkdirSync(path.dirname(file(p)), {recursive:true});
    fs.writeFileSync(file(p), text);
  }
  for (const p of ['.agents/skills/init-workspace/assets', 'workspace.schema.json', 'tools']) {
    fs.cpSync(p, file(p), {recursive:true});
  }
  fs.symlinkSync(path.resolve('node_modules'), file('node_modules'), 'junction');
  for (const p of ['AGENTS.md', 'docs/context.md', 'docs/open-questions.md', '.cursor/mcp.json', '.mcp.json']) {
    put(p, 'existing content');
  }
  function run(mode, expected = 0) {
    const result = spawnSync(process.execPath, ['tools/workspace.mjs',mode], {cwd:dir, encoding:'utf8'});
    assert.ifError(result.error);
    assert.equal(result.status, expected, result.stdout + result.stderr);
    return result.stdout + result.stderr;
  }
  return {file,read,put,run};
}

test('doctor leaves the starter uninitialized and init preserves previous answers', t => {
  const {file,read,put,run} = copy(t);
  assert.match(run('doctor'), /uninitialized/);
  assert.equal(fs.existsSync(file('workspace.yaml')), false);
  put('docs/sources.md', 'handwritten source inventory');
  run('init');
  const data = parse(read('workspace.yaml'));
  data.project.name = 'Fictional project';
  data.onboarding.pending = ['role'];
  data.onboarding.skipped = ['tools'];
  data.sources = [{id:'demo',provider:'Example',alias:'Example repository'}];
  put('workspace.yaml', '# keep this comment\n' + stringify(data));
  put('PROJECT.md', read('PROJECT.md') + '\nManual notes\n');
  const paths = ['workspace.yaml','PROJECT.md','AGENTS.md','docs/context.md','docs/open-questions.md',
    'docs/sources.md','docs/tooling.md','docs/plan.md','docs/stakeholders.md','.cursor/mcp.json'];
  const snapshot = () => paths.map(p => [read(p),fs.statSync(file(p)).mtimeMs]);
  const before = snapshot();
  const report = run('doctor');
  assert.match(report,/Pending topics: role/);
  assert.match(report,/Skipped topics: tools/);
  assert.match(report,/\.mcp\.json present/);
  run('init');
  run('validate');
  assert.deepEqual(snapshot(), before);
  assert.equal(read('docs/sources.md'), 'handwritten source inventory');
  for (const p of ['.cursor/mcp.json','AGENTS.md','docs/context.md','docs/open-questions.md']) {
    assert.equal(read(p),'existing content');
  }
  fs.unlinkSync(file('docs/plan.md'));
  assert.match(run('doctor',1), /docs\/plan.md/);
  assert.equal(fs.existsSync(file('docs/plan.md')),false);
  run('init');
  assert.equal(read('PROJECT.md'),before[1][0]);
  run('validate');
});

test('rejects invalid onboarding records without echoing answers or creating files', t => {
  const {file,read,put,run} = copy(t);
  const data = parse(read('.agents/skills/init-workspace/assets/workspace.yaml'));
  put('workspace.yaml',stringify({...data,unexpected:'private-marker'}));
  assert.doesNotMatch(run('init',1), /private-marker/);
  assert.equal(fs.existsSync(file('PROJECT.md')),false);
  data.onboarding.skipped = ['project'];
  put('workspace.yaml',stringify(data));
  assert.match(run('validate',1),/both pending and skipped/);
  data.onboarding.skipped = [];
  data.sources = ['a','b'].map(alias => ({id:'duplicate',provider:'Example',alias}));
  put('workspace.yaml',stringify(data));
  assert.match(run('validate',1),/duplicate source/);
  put('workspace.yaml','project: [private-marker');
  assert.doesNotMatch(run('doctor',1),/private-marker/);
});

test('init refuses a linked output before writing any file', t => {
  const {file,run} = copy(t);
  fs.symlinkSync(file('docs'),file('docs/plan.md'),'junction');
  assert.match(run('init',1),/regular file/);
  assert.equal(fs.existsSync(file('workspace.yaml')),false);
});

test('validate rejects docs/sources.md revisions contradicting sources.yaml', t => {
  const {read,put,run} = copy(t);
  run('init');
  const data = parse(read('workspace.yaml'));
  data.sources = [{id:'DEMO-1',provider:'snapshot',alias:'Release register'}];
  put('workspace.yaml', stringify(data));
  put('sources.yaml', 'sources:\n  - id: DEMO-1\n    provider: snapshot\n    owner: Release team\n    revision: "1"\n');
  put(
    'docs/sources.md',
    read('docs/sources.md') + '| DEMO-1 | Register | snapshot: Release register | 2 | Release team | Read-only |\n'
  );
  assert.match(run('validate', 1), /DEMO-1/);
  // Contradicting provider column in docs/sources.md must also fail validate
  put('docs/sources.md', read('docs/sources.md').replace('| 2 |', '| 1 |').replace('snapshot: Release register', 'github: Release register'));
  assert.match(run('validate', 1), /provider/i);
  put('docs/sources.md', read('docs/sources.md').replace('github: Release register', 'snapshot: Release register'));
  run('validate', 0);
});

test('work items and sources need only their own page', t => {
  const {file,read,put,run} = copy(t);
  for (const page of ['docs/context.md', 'docs/open-questions.md']) fs.copyFileSync(page, file(page));
  put('catalog/README.md', '');
  run('init');
  const data = parse(read('workspace.yaml'));
  assert.equal('priorities' in data, false);
  assert.equal('sources' in data, false);
  assert.match(run('doctor'), /No entries in docs\/plan\.md/);
  put('docs/plan.md', read('docs/plan.md') + '| PLAN-1 | Current workflow | Lead | None | Interview | Reviewed |\n');
  put('sources.yaml', 'sources:\n  - id: DEMO-1\n    provider: snapshot\n    owner: Release team\n    revision: "1"\n');
  put('docs/sources.md', read('docs/sources.md') + '| DEMO-1 | Register | snapshot: Release register | 1 | Release team | Read-only |\n');
  const report = run('doctor');
  assert.doesNotMatch(report, /No entries in docs\/(?:plan|sources)\.md/);
  assert.deepEqual(inspect(file('.'), '2026-12-25').findings.filter(f => f.category === 'consistency'), []);
  // Projects made before 2.1.0 keep both lists. Theirs must still agree.
  put('workspace.yaml', stringify({...data, priorities: ['OTHER'], sources: []}));
  assert.match(run('validate', 1), /Reconcile source ID and provider for DEMO-1/);
});
