import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';

// A person who has never read the tools should learn from each message what is wrong and what to do next.
function workspace(t, { installed = true } = {}) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'arch-messages-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const local = new Set(['.git', 'node_modules', 'viewer/node_modules', 'reports', 'tests', 'examples'].map(name => path.resolve(name)));
  fs.cpSync('.', dir, { recursive: true, verbatimSymlinks: true, filter: src => !local.has(path.resolve(src)) });
  // Keep the pages that link to left-out folders out of the way.
  fs.writeFileSync(path.join(dir, 'README.md'), '# Project\n\n## Guided onboarding\n');
  if (installed) fs.symlinkSync(path.resolve('node_modules'), path.join(dir, 'node_modules'), 'junction');
  const env = { ...process.env, HEALTH_BASE: '' };
  const spawn = (args) => {
    const result = spawnSync(process.execPath, args, { cwd: dir, encoding: 'utf8', env });
    return { status: result.status, log: result.stdout + result.stderr };
  };
  const { scripts } = JSON.parse(fs.readFileSync('package.json', 'utf8'));
  const script = (name, ...args) => spawn([...scripts[name].split(' ').slice(1), ...args]);
  const put = (file, text) => {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), text);
  };
  const edit = (file, change) => put(file, change(fs.readFileSync(path.join(dir, file), 'utf8')));
  return { dir, script, put, edit };
}

const page = (id, rest = '') => `---\nid: ${id}\nowner: Architect\nstatus: draft\nlast-reviewed: 2026-12-25\n---\n# ${id}\n${rest}`;

test('every script that needs dependencies says how to install them', t => {
  const { script } = workspace(t, { installed: false });
  const { scripts } = JSON.parse(fs.readFileSync('package.json', 'utf8'));
  for (const [name, command] of Object.entries(scripts)) {
    // The viewer installs what is missing by itself.
    if (!command.startsWith('node ') || ['test', 'workspace:upgrade', 'viewer'].includes(name)) continue;
    const { status, log } = script(name);
    assert.equal(status, 1, name);
    assert.equal(log.trim(), 'Dependencies are missing. Run this first: npm ci --ignore-scripts', name);
  }
});

test('record errors name the field, the ID or the other file', t => {
  const { script, put, edit } = workspace(t);
  const check = () => script('validate-catalog').log;
  put('docs/notes.md', '# Meeting notes\n');
  assert.match(check(), /docs\/notes\.md: invalid front matter, start the file with id, owner, status and last-reviewed between --- lines/);
  put('docs/notes.md', page('notes').replace('owner: Architect\n', '').replace('2026-12-25', '25.12.2026'));
  assert.match(check(), /docs\/notes\.md: invalid front matter, check owner, last-reviewed \(YYYY-MM-DD\)/);
  put('docs/notes.md', page('context'));
  assert.match(check(), /docs\/notes\.md: duplicate document id context, also in docs\/context\.md\. Give one of them a new id/);
  put('docs/notes.md', page('notes').replace('---\n#', 'system_refs: [erp]\n---\n#'));
  assert.match(check(), /docs\/notes\.md: unresolved system_refs erp/);
  edit('docs/notes.md', () => page('notes', '\n| A |\n| --- |\n| [x](nope.md) |\n'));
  assert.match(script('lint-docs').log, /docs\/notes\.md: invalid local link near line 11/);
});

test('unresolved merge conflicts are reported', t => {
  const { script, put, edit } = workspace(t);
  put('docs/notes.md', page('notes', '\n<<<<<<< HEAD\nOne\n=======\nTwo\n>>>>>>> other\n'));
  const { status, log } = script('lint-docs');
  assert.equal(status, 1);
  assert.match(log, /docs\/notes\.md: unresolved merge conflict, line 9$/m);
  // Two people who add records change the same generated table. Regenerating it resolves that conflict.
  edit('docs/systems/catalog.md', text => text.replace('<!-- generated:start -->', '<!-- generated:start -->\n<<<<<<< HEAD\n=======\n>>>>>>> other'));
  assert.match(script('lint-docs').log, /docs\/systems\/catalog\.md: unresolved merge conflict, line \d+, run npm run indexes/);
  assert.equal(script('indexes').status, 0);
  assert.doesNotMatch(script('lint-docs').log, /catalog\.md/);
});

test('settings errors point to the line or the key', t => {
  const { script, edit } = workspace(t);
  assert.equal(script('workspace:init').status, 0);
  edit('workspace.yaml', text => text.replace('  phase: null', '  phase: ['));
  assert.match(script('workspace:doctor').log, /workspace\.yaml cannot be read as plain YAML, line \d+/);
  edit('workspace.yaml', text => text.replace('  phase: [', '  phase: null') + 'team: x\n');
  assert.match(script('workspace:doctor').log, /\/ must NOT have additional properties: team/);
});

test('the check prints each error once, puts problems first and ends with a verdict', t => {
  const { script, put, edit } = workspace(t);
  assert.equal(script('workspace:init').status, 0);
  put('docs/systems/crm.md', page('crm').replace('Architect', 'unassigned'));
  assert.equal(script('indexes').status, 0);
  const passed = script('health');
  assert.equal(passed.status, 0, passed.log);
  const lines = passed.log.trim().split('\n');
  assert.match(lines.at(-1), /^Check passed\. \d+ warnings?, \d+ notes?\. Details: reports\/health\.md$/);
  const kinds = lines.map(line => line.split(' | ')[0]).filter(kind => ['error', 'warning', 'info'].includes(kind));
  assert.deepEqual(kinds, [...kinds].sort((a, b) => ['error', 'warning', 'info'].indexOf(a) - ['error', 'warning', 'info'].indexOf(b)));
  assert.equal(passed.log.match(/\| onboarding \|/g).length, 1);
  assert.match(passed.log, /Ask init-workspace to continue with: project, role/);

  edit('docs/systems/crm.md', text => text.replace('status: draft', 'status: banana'));
  const failed = script('health');
  assert.equal(failed.status, 1);
  assert.equal(failed.log.match(/use a listed status/g).length, 1, failed.log);
  assert.match(failed.log.trim().split('\n').at(-1), /^Check failed\. Fix the errors above and run it again\.$/);
});

test('scaffolding explains names, systems and usage', t => {
  const { script } = workspace(t);
  assert.match(script('new', 'system', 'CRM Core').log, /letters, numbers, hyphens and underscores.*crm-core/i);
  assert.match(script('new', 'integration', 'crm-billing').log, /npm run new -- system crm-billing.*--system/s);
  for (const args of [[], ['--help']]) {
    const { log } = script('new', ...args);
    assert.match(log, /npm run new -- system crm/);
    assert.match(log, /capability/);
  }
});
