import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { parse, stringify } from 'yaml';
import { read } from '../tools/project.mjs';

const example = 'examples/release-review';
const capability = example + '/catalog/check-release.yaml';
const original = parse(read(capability));
const pilot = { ...original, ...JSON.parse(read('tests/fixtures/pilot.json')) };
const invalid = JSON.parse(read('tests/fixtures/invalid.json'));

function sandbox(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'arch-test-'));
  t.after(() => fs.rmSync(dir, {recursive:true, force:true}));
  // Use minimal indexes so projects can run these tests with their own catalog.
  for (const name of ['tools','catalog/schema.json',example]) {
    fs.cpSync(name, path.join(dir,name), {recursive:true});
  }
  fs.symlinkSync(path.resolve('node_modules'), path.join(dir,'node_modules'), 'junction');
  function put(file, content) {
    fs.mkdirSync(path.dirname(path.join(dir, file)), {recursive:true});
    fs.writeFileSync(path.join(dir,file), content);
  }
  for (const file of ['docs/systems/catalog.md','docs/integrations/README.md','docs/workflows/README.md',
      'docs/requirements/README.md','architecture/adrs/README.md','architecture/spikes/README.md',
      'architecture/reviews/README.md','architecture/design/README.md']) {
    put(file, '---\nid: ' + file.split('/')[1] + '\nowner: example\nstatus: draft\nlast-reviewed: 2026-12-25\n---\n<!-- generated:start -->\n<!-- generated:end -->\n');
  }
  function run(tool='validate-catalog', ...args) {
    const result = spawnSync(process.execPath, ['tools/'+tool+'.mjs', ...args], {cwd:dir, encoding:'utf8'});
    assert.ifError(result.error);
    return { status: result.status, log: result.stdout+result.stderr };
  }
  function ok(result) { assert.equal(result.status, 0, result.log); }
  ok(run('validate-catalog', '--write'));
  return { dir, put, run, ok };
}

test('empty starter and isolated example, stale indexes and regeneration', t => {
  const { put, run, ok } = sandbox(t);
  ok(run());
  put('catalog/catalog.yaml','entries: [{id: ghost}]\n');
  assert.match(run().log,/stale index/);
  ok(run('validate-catalog','--write'));
  ok(run());
  put('catalog/another.yaml',stringify(original));
  assert.match(run().log,/filename/);
});

test('failed index regeneration leaves all generated files untouched', t => {
  const { put, run, ok } = sandbox(t);
  // Add a valid new system so root docs/systems/catalog.md needs regeneration,
  // and simultaneously introduce a validation error in example capability.
  put(
    'docs/systems/billing.md',
    '---\nid: billing\nowner: finance\nstatus: draft\nlast-reviewed: 2026-12-25\n---\n# Billing\n'
  );
  put('catalog/catalog.yaml', '# stale marker\nentries: []\n');
  const brokenCap = { ...original, name: 'Updated title before failure', system_refs: ['missing-system'] };
  put(capability, stringify(brokenCap));

  const generated = [
    'docs/systems/catalog.md',
    'catalog/catalog.yaml',
    example + '/catalog/catalog.yaml',
    example + '/docs/systems/catalog.md'
  ];
  // Read from sandbox directory via a helper: inspect via fs inside sandbox? Let's expose dir from sandbox!
  const bad = run('validate-catalog', '--write');
  assert.equal(bad.status, 1);

  // When we restore the broken capability and run WITHOUT --write,
  // root docs/systems/catalog.md and catalog/catalog.yaml MUST STILL BE STALE
  // because the failed --write run must not have modified them!
  put(capability, stringify(original));
  const checkAfterFailure = run('validate-catalog');
  assert.equal(checkAfterFailure.status, 1, 'failed --write must not have updated stale indexes');
  assert.match(checkAfterFailure.log, /docs\/systems\/catalog\.md: stale index/);
  assert.match(checkAfterFailure.log, /catalog\/catalog\.yaml: stale index/);

  // Also check semantic error in same root with valid capability title change does not rewrite catalog.yaml
  const brokenSameRoot = {
    ...pilot,
    id: 'billing-Sync',
    name: 'Changed name that must not be written',
    system_refs: ['missing-system']
  };
  put('catalog/billing-Sync.yaml', stringify(brokenSameRoot));
  assert.equal(run('validate-catalog', '--write').status, 1);
  put('catalog/billing-Sync.yaml', stringify({ ...brokenSameRoot, system_refs: ['billing'], workflow_refs: [], integration_refs: [], decision_refs: [], requirement_refs: [], external_calls: [], status: 'draft', automation: { readiness: 'unassessed', blockers: [], prerequisites: [] } }));
  // Before a clean --write, catalog/catalog.yaml must still be stale (did not get written during failed --write)
  assert.match(run('validate-catalog').log, /catalog\/catalog\.yaml: stale index/);

  ok(run('validate-catalog', '--write'));
  ok(run('validate-catalog'));
});

test('approved documentation can stay manual', t => {
  const { put, run, ok } = sandbox(t);
  put(capability,stringify({...original,status:'approved',automation:{...original.automation,readiness:'manual-only'}}));
  ok(run('validate-catalog','--write'));
  ok(run());
});

test('pilot candidate passes with retries disabled and fails for invalid claims', t => {
  const { put, run, ok } = sandbox(t);
  put(capability,stringify(pilot));
  ok(run('validate-catalog','--write'));
  ok(run());
  for (const [label, field, value] of invalid) {
    const copy = structuredClone(pilot);
    const keys = field.split('.');
    const last = keys.pop();
    keys.reduce((obj,key) => obj[key],copy)[last] = value;
    put(capability,stringify(copy));
    const result = run('validate-catalog','--write');
    assert.equal(result.status,1,label);
    assert.match(result.log,/check-release\.yaml/,label);
  }
  for (const readiness of ['pilot-ready', 'production-ready']) {
    for (const mutate of [
      c => { c.implementation.type = 'manual'; },
      c => { c.execution.identity_type = 'personal'; },
      c => { c.external_calls = [{ ...c.external_calls[0], auth: 'interactive session' }]; }
    ]) {
      const copy = structuredClone(pilot);
      copy.automation.readiness = readiness;
      mutate(copy);
      put(capability, stringify(copy));
      const result = run('validate-catalog');
      assert.equal(result.status, 1, readiness + ' rejected manual/interactive claim');
      assert.match(result.log, /check-release\.yaml/);
    }
  }
});

test('missing metadata and broken links fail', t => {
  const { put, run, ok } = sandbox(t);
  put('docs/missing.md','# Missing metadata');
  assert.match(run().log,/invalid front matter/);
  put('docs/missing.md','[missing](no-file.md)');
  assert.match(run('lint-docs').log,/invalid local link/);

  // Broken same-file and cross-file #heading-anchor links must also fail lint-docs
  put(
    'docs/target.md',
    '---\nid: anchor-target\nowner: team\nstatus: draft\nlast-reviewed: 2026-12-25\n---\n# Target page\n\n## Valid section\n'
  );
  put(
    'docs/missing.md',
    '---\nid: anchor-caller\nowner: team\nstatus: draft\nlast-reviewed: 2026-12-25\n---\n# Caller\n\n[bad local](#missing-heading)\n'
  );
  assert.match(run('lint-docs').log, /invalid local link/);

  put(
    'docs/missing.md',
    '---\nid: anchor-caller\nowner: team\nstatus: draft\nlast-reviewed: 2026-12-25\n---\n# Caller\n\n[bad cross](target.md#missing-section)\n'
  );
  assert.match(run('lint-docs').log, /invalid local link/);

  put(
    'docs/missing.md',
    '---\nid: anchor-caller\nowner: team\nstatus: draft\nlast-reviewed: 2026-12-25\n---\n# Caller\n\n[ok local](#caller) and [ok cross](target.md#valid-section)\n'
  );
  ok(run('lint-docs'));
});

test('validates documentation inside nested reports directories while excluding root /reports/', t => {
  const { put, run, ok } = sandbox(t);
  // Root /reports/ holds generated artifacts and must stay excluded
  put('reports/health.md', '# Generated health report without front matter\n[unverified](nowhere.md)\n');

  // Nested reports directories inside docs/ or architecture/ or examples/ must be validated
  put('docs/reports/audit.md', '# Missing front matter\n\n[broken](missing.md)\n');
  put(example + '/docs/reports/note.md', '# Also missing front matter\n');

  const catRes = run('validate-catalog');
  assert.equal(catRes.status, 1, 'nested docs/reports/ missing front matter must fail validate-catalog');
  assert.match(catRes.log, /docs\/reports\/audit\.md: invalid front matter/);
  assert.match(catRes.log, /examples\/release-review\/docs\/reports\/note\.md: invalid front matter/);
  assert.doesNotMatch(catRes.log, /^reports\/health\.md/m);

  const lintRes = run('lint-docs');
  assert.equal(lintRes.status, 1, 'nested docs/reports/ broken link must fail lint-docs');
  assert.match(lintRes.log, /docs\/reports\/audit\.md: invalid local link/);
  assert.doesNotMatch(lintRes.log, /^reports\/health\.md/m);

  // Valid nested documents pass while root /reports/ remains ignored
  put(
    'docs/reports/audit.md',
    '---\nid: audit-report\nowner: security\nstatus: draft\nlast-reviewed: 2026-12-25\n---\n# Audit\n'
  );
  put(
    example + '/docs/reports/note.md',
    '---\nid: release-report-note\nowner: Example release team\nstatus: draft\nlast-reviewed: 2026-12-25\n---\n# Note\n'
  );
  ok(run('validate-catalog'));
  ok(run('lint-docs'));
});

test('redacts detected values in all client configs', t => {
  const { put, run } = sandbox(t);
  const probes = [
    ['ghp', 'SYNTHETIC_PROBE_ONLY'].join('_'),
    ['eyJhbGciOiJIUzI1NiJ9', 'eyJzdWIiOiJ0ZXN0In0', 'c2lnbmF0dXJlX3Byb2Jl'].join('.'),
    ['postgres://svc_user', 'SyntheticPass123@db.example.invalid/app'].join(':'),
    ['sk-ant-api03', 'SYNTHETIC_CLAUDE_KEY_PROBE'].join('-')
  ];
  const files = ['.cursor/mcp.json', '.codex/config.toml', '.agents/mcp_config.json', '.mcp.json'];
  files.forEach((file, i) => put(file, probes[i]));
  const result = run('lint-docs');
  assert.equal(result.status, 1);
  assert.equal(result.log.match(/redacted/g)?.length, 4);
  for (const probe of probes) assert.equal(result.log.includes(probe), false);
});

test('keeps .claude/skills synchronized with .agents/skills and validates CLAUDE.md and .mcp.json', t => {
  assert.equal(fs.existsSync('CLAUDE.md'), true, 'expected root CLAUDE.md');
  assert.match(read('CLAUDE.md'), /^@AGENTS\.md$/m, 'CLAUDE.md must import @AGENTS.md');
  assert.deepEqual(JSON.parse(read('.mcp.json')), { mcpServers: {} });

  // Every canonical skill in .agents/skills must be linked in .claude/skills
  const canonicalSkills = fs
    .readdirSync('.agents/skills', { withFileTypes: true })
    .filter(e => e.isDirectory() && fs.existsSync(path.join('.agents/skills', e.name, 'SKILL.md')))
    .map(e => e.name);
  assert.ok(canonicalSkills.length >= 16);
  // Some clients show the agent only skill names. AGENTS.md says when to use each one.
  assert.deepEqual(canonicalSkills.filter(name => !read('AGENTS.md').includes('| `' + name + '` |')), []);
  for (const name of canonicalSkills) {
    assert.equal(
      fs.realpathSync(path.join('.claude/skills', name, 'SKILL.md')),
      fs.realpathSync(path.join('.agents/skills', name, 'SKILL.md')),
      `expected .claude/skills/${name}/SKILL.md to resolve to .agents/skills/${name}/SKILL.md`
    );
  }

  // Sandbox check: adding a new .agents/skills/<name>/SKILL.md fails validate-catalog until --write syncs .claude/skills/<name>
  const { dir, put, run, ok } = sandbox(t);
  put(
    '.agents/skills/custom-arch/SKILL.md',
    '---\nname: custom-arch\ndescription: Custom test skill.\n---\n# Custom\n'
  );
  assert.match(run('validate-catalog').log, /\.claude\/skills\/custom-arch/);
  ok(run('validate-catalog', '--write'));
  assert.equal(
    fs.realpathSync(path.join(dir, '.claude/skills/custom-arch/SKILL.md')),
    fs.realpathSync(path.join(dir, '.agents/skills/custom-arch/SKILL.md'))
  );
  ok(run('validate-catalog'));

  // Removing a canonical skill's SKILL.md while leaving its empty folder still flags a stale link
  put(
    '.agents/skills/second-arch/SKILL.md',
    '---\nname: second-arch\ndescription: Second test skill.\n---\n# Second\n'
  );
  ok(run('validate-catalog', '--write'));
  fs.unlinkSync(path.join(dir, '.agents/skills/custom-arch/SKILL.md'));
  assert.match(run('validate-catalog').log, /stale Claude Code skill link/);
  ok(run('validate-catalog', '--write'));
  assert.equal(fs.lstatSync(path.join(dir, '.claude/skills/custom-arch'), { throwIfNoEntry: false }), undefined);
  ok(run('validate-catalog'));

  // Removing the last remaining canonical skill still flags and prunes dangling .claude/skills link
  fs.rmSync(path.join(dir, '.agents/skills/second-arch'), { recursive: true, force: true });
  assert.match(run('validate-catalog').log, /stale Claude Code skill link/);
  ok(run('validate-catalog', '--write'));
  assert.equal(fs.lstatSync(path.join(dir, '.claude/skills/second-arch'), { throwIfNoEntry: false }), undefined);
  ok(run('validate-catalog'));

  // Windows core.symlinks=false Git stub file is safely replaced by --write; unrelated files/dirs are refused
  put(
    '.agents/skills/stub-arch/SKILL.md',
    '---\nname: stub-arch\ndescription: Stub recovery test skill.\n---\n# Stub\n'
  );
  put('.claude/skills/stub-arch', '../../.agents/skills/stub-arch');
  assert.match(run('validate-catalog').log, /\.claude\/skills\/stub-arch/);
  ok(run('validate-catalog', '--write'));
  assert.equal(
    fs.realpathSync(path.join(dir, '.claude/skills/stub-arch/SKILL.md')),
    fs.realpathSync(path.join(dir, '.agents/skills/stub-arch/SKILL.md'))
  );
  fs.unlinkSync(path.join(dir, '.claude/skills/stub-arch'));
  put('.claude/skills/stub-arch', 'not a git symlink stub');
  assert.match(run('validate-catalog', '--write').log, /refusing to overwrite non-symlink/);
  assert.equal(fs.readFileSync(path.join(dir, '.claude/skills/stub-arch'), 'utf8'), 'not a git symlink stub');

  // Symlinked .claude/skills parent directory is refused before writing
  const linkedParent = sandbox(t);
  linkedParent.put(
    '.agents/skills/esc-arch/SKILL.md',
    '---\nname: esc-arch\ndescription: Parent symlink test.\n---\n# Esc\n'
  );
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'arch-outside-'));
  t.after(() => fs.rmSync(outside, { recursive: true, force: true }));
  fs.mkdirSync(path.join(linkedParent.dir, '.claude'), { recursive: true });
  fs.symlinkSync(outside, path.join(linkedParent.dir, '.claude/skills'), 'dir');
  assert.match(linkedParent.run('validate-catalog', '--write').log, /linked or non-directory/);
  assert.deepEqual(fs.readdirSync(outside), []);
});

test('document status must come from the short list for its kind', t => {
  const { dir, put, run, ok } = sandbox(t);
  const page = status => `---\nid: billing\nowner: finance\nstatus: ${status}\nlast-reviewed: 2026-12-25\n---\n# Billing\n`;
  const adr = status => page(status).replace('id: billing', 'id: ADR-0009');
  for (const [file, make, good, bad] of [
    ['docs/systems/billing.md', page, ['reviewed', 'approved', 'rejected', 'superseded', 'retired'], ['banana', 'accepted']],
    ['architecture/adrs/0009-ledger.md', adr, ['proposed', 'accepted', 'rejected', 'deprecated', 'superseded'], ['draft', 'approved']]
  ]) {
    for (const status of good) { put(file, make(status)); ok(run('validate-catalog', '--write')); }
    for (const status of bad) {
      put(file, make(status));
      const result = run('validate-catalog');
      assert.equal(result.status, 1, status);
      assert.ok(result.log.includes(file + ': use a listed status'), result.log);
    }
    fs.rmSync(path.join(dir, file));
  }
});

test('secret scan accepts ordinary hyphenated names', t => {
  const { put, run, ok } = sandbox(t);
  put('notes.md', '# Notes\n\nrisk-assessment-for-payments\ntask-decomposition-strategy\ndisk-encryption-at-rest\n');
  ok(run('lint-docs'));
});

test('secret scan still finds sk- keys wherever a key can start', t => {
  const { put, run } = sandbox(t);
  const key = ['sk', 'proj-SyntheticProbeOnly01'].join('-');
  put('notes.md', ['# Notes', key, 'KEY=' + key, '"' + key + '"', 'openai_' + key, 'key:' + key].join('\n') + '\n');
  const result = run('lint-docs');
  assert.equal(result.status, 1);
  assert.match(result.log, /notes\.md: possible secret, redacted, lines 2, 3, 4, 5, 6/);
  assert.equal(result.log.includes(key), false);
});

test('secret scan finds common credentials in any text file', t => {
  const { put, run } = sandbox(t);
  const mixed = ['Synthetic', 'Probe', '2026'].join(''), lower = 'a1b2c3d4e5'.repeat(4);
  const probes = {
    gitlab: ['glpat', 'a1b2c3d4e5a1b2c3d4e5'].join('-'),
    npm: ['npm', lower.slice(0, 36)].join('_'),
    password: 'password: ' + mixed + '!',
    bold: '**Password:** ' + mixed.toLowerCase() + '!',
    connection: 'Server=db;User ID=sa;Password=' + mixed + ';',
    key: 'API_KEY=' + lower.slice(0, 32),
    json: '{"client_secret": "abC8Q~' + lower.slice(0, 34) + '"}',
    header: 'Authorization: Bearer ' + lower,
    azure: 'AccountKey=' + lower + lower + '==',
    words: 'Password: ' + mixed + ' until Friday',
    address: 'https://svc_user:' + mixed + '@git.example.invalid/app.git'
  };
  const names = Object.keys(probes);
  names.forEach(name => put('docs/' + name + '.txt', probes[name] + '\n'));
  const github = ['ghp', 'SYNTHETIC_PROBE_ONLY'].join('_');
  const others = ['notes', 'data.csv', 'page.html', 'view.tsx', '.npmrc'];
  others.forEach(name => put(name, 'first\n' + github + '\n'));
  put('picture.bin', Buffer.concat([Buffer.from([0, 1, 2]), Buffer.from(github)]));
  const { status, log } = run('lint-docs');
  assert.equal(status, 1);
  for (const name of names) assert.ok(log.includes('docs/' + name + '.txt: possible secret, redacted, lines 1'), name);
  for (const name of others) assert.ok(log.split('\n').includes(name + ': possible secret, redacted, lines 2'), name);
  assert.doesNotMatch(log, /picture\.bin/);
  for (const value of [mixed, mixed.toLowerCase(), lower.slice(0, 32), github]) assert.equal(log.includes(value), false);
});

test('secret scan accepts descriptions, placeholders and references', t => {
  const { put, run, ok } = sandbox(t);
  put('notes.md', ['# Notes', '',
    'Password: Argon2id with a salt per user', 'Password: Argon2id', 'token: Base64Encoded256', 'password: ${DB_PASSWORD_2}', 'password: <from the vault>', 'secret: kv/Payments2/database',
    'token: OAuth2', 'token: RS256-signed JWT', 'Token: rotated every 90 days', 'max_tokens: 4096', 'api_key: process.env.Payments2ApiKey',
    'token: ${{ secrets.SYNC_GITHUB_TOKEN }}', 'client_secret=$SYNC_CLIENT_SECRET', 'Authorization: Bearer <token>', 'Send a Bearer token from OAuth2.',
    'https://<user>:<password>@git.example.invalid', 'https://user:${TOKEN}@git.example.invalid', 'npm_config_registry',
    'http://localhost:3000?owner=team@example.invalid'].join('\n') + '\n');
  put('contacts.csv', 'http://localhost:3000,team@example.invalid\n');
  ok(run('lint-docs'));
});

test('secret scan accepts obvious placeholders in addresses', t => {
  const { put, run, ok } = sandbox(t);
  put('notes.md', ['# Notes', '',
    'https://user:password@git.example.invalid/app.git', 'postgres://app:<password>@db.example.invalid/orders', 'postgres://app:${DB_PASSWORD}@db.example.invalid/orders',
    'mysql://app:$DB_PASSWORD@db.example.invalid', 'redis://default:changeme@cache.example.invalid', 'mongodb://app:****@db.example.invalid',
    'amqp://guest:guest@localhost:5672', 'postgres://postgres:postgres@127.0.0.1:5432/app'].join('\n') + '\n');
  ok(run('lint-docs'));
});

test('secret scan still finds passwords that only resemble a placeholder', t => {
  const { put, run } = sandbox(t);
  const at = (scheme, user, value, host = 'db.example.invalid') => scheme + '://' + user + ':' + value + '@' + host;
  put('notes.md', ['# Notes', '',
    at('postgres', 'app', 'password2026'), at('postgres', 'app', '$ynthetic!'), at('https', 'app', 'my-token-4f'),
    at('amqp', 'synthetic', 'synthetic', 'queue.example.invalid'), at('amqp', 'synthetic', 'synthetic', 'localhost.example.invalid'), at('postgres', 'app', '$ynthetic2026')].join('\n') + '\n');
  const result = run('lint-docs');
  assert.equal(result.status, 1);
  assert.match(result.log, /notes\.md: possible secret, redacted, lines 3, 4, 5, 6, 7, 8$/m);
});

test('a line marked not-a-secret passes and is listed every time', t => {
  const { put, run, ok } = sandbox(t);
  const probe = ['ghp', 'SYNTHETIC_PROBE_ONLY'].join('_');
  const marked = 'Sample from the vendor guide: ' + probe + ' (not-a-secret)';
  put('notes.md', '# Notes\n\n' + marked + '\n');
  put('plain.md', '# Plain\n\nThis line is not-a-secret and needs no mark.\n');
  const passed = run('lint-docs');
  ok(passed);
  assert.match(passed.log, /^notes\.md: note, line 3 is marked not-a-secret\./m);
  assert.doesNotMatch(passed.log, /plain\.md/);
  assert.equal(passed.log.includes(probe), false);

  // The mark covers its own line only, and stays visible when the check fails.
  put('notes.md', '# Notes\n\n' + marked + '\n' + probe + '\nnot-a-secret\n');
  const failed = run('lint-docs');
  assert.equal(failed.status, 1);
  assert.match(failed.log, /^notes\.md: possible secret, redacted, lines 4$/m);
  assert.match(failed.log, /^notes\.md: note, line 3 is marked not-a-secret\./m);
});

test('files that Git ignores never fail the checks, and others still do', t => {
  const { dir, put, run, ok } = sandbox(t);
  const git = (cwd, ...args) => {
    const { status, stderr } = spawnSync('git', ['-C', cwd, ...args], { encoding: 'utf8' });
    assert.equal(status, 0, stderr);
  };
  const token = ['ghp', 'SYNTHETIC_PROBE_ONLY'].join('_') + '\n', broken = '# Notes\n\n[broken](missing.md)\n';
  put('.env', token);
  put('repos/service/README.md', broken);
  put('docs/private/draft.md', broken);
  // Without Git there is no way to tell, so everything is read.
  assert.match(run('lint-docs').log, /^\.env: possible secret/m);
  assert.match(run('lint-docs').log, /^repos\/service\/README\.md: invalid local link/m);

  git(dir, 'init', '-q');
  put('.gitignore', 'node_modules\n.env\n/repos/\n/docs/private/\n');
  const quiet = run('lint-docs');
  ok(quiet);
  assert.match(quiet.log, /^\.env: note, possible secret on lines 1\. Git ignores this file/m);
  assert.equal(quiet.log.includes(token.trim()), false);
  assert.doesNotMatch(quiet.log, /repos|private/);
  ok(run('validate-catalog'));

  // Files that are committed anyway, or could be, are still read.
  git(dir, 'add', '-f', 'docs/private/draft.md');
  assert.match(run('lint-docs').log, /^docs\/private\/draft\.md: invalid local link/m);
  assert.match(run('validate-catalog').log, /^docs\/private\/draft\.md: invalid front matter/m);
  git(dir, 'rm', '-q', '-f', 'docs/private/draft.md');
  put('.gitignore', 'node_modules\n/repos/\n');
  assert.match(run('lint-docs').log, /^\.env: possible secret/m);

  // A project inside a folder that another repository ignores is still checked.
  fs.rmSync(path.join(dir, '.git'), { recursive: true });
  const outer = fs.mkdtempSync(path.join(os.tmpdir(), 'arch-outer-'));
  t.after(() => fs.rmSync(outer, { recursive: true, force: true }));
  git(outer, 'init', '-q');
  fs.writeFileSync(path.join(outer, '.gitignore'), '/work/\n');
  fs.cpSync(dir, path.join(outer, 'work'), { recursive: true, verbatimSymlinks: true });
  const nested = spawnSync(process.execPath, ['tools/lint-docs.mjs'], { cwd: path.join(outer, 'work'), encoding: 'utf8' });
  assert.match(nested.stderr, /^\.env: possible secret/m);
});

test('rejects invalid standalone and fenced Mermaid', t => {
  const { put, run } = sandbox(t);
  put('invalid.md','~~~mermaid\nnot a diagram\n~~~\n');
  put('invalid.mmd','not a diagram');
  const result = run('lint-docs');
  assert.equal(result.status,1);
  assert.equal(result.log.match(/invalid Mermaid diagram/g)?.length,2,result.log);
});

test('workflow references resolve to system cards in the same project', t => {
  const { put, run } = sandbox(t);
  const file = example + '/docs/workflows/release-check/workflow.md';
  put(file,read(file).replace('system_refs: [register]', 'system_refs: [missing]'));
  assert.match(run().log,/unresolved system_refs/);
});

test('validates extended *_refs, design index, schema passkey/session auth, and blocks YAML alias expansion', async t => {
  const { put, run, ok } = sandbox(t);
  const Ajv = (await import('ajv')).default;
  const schema = JSON.parse(read('catalog/schema.json'));
  const ajv = new Ajv({ allErrors: true, strict: true });
  ajv.addFormat('date', () => true);
  const validateSchema = ajv.compile(schema);

  // 1. Standalone catalog/schema.json rejects passkey and user session auth for pilot-ready capabilities
  for (const badAuth of ['passkey', 'user session', 'user_session']) {
    const copy = structuredClone(pilot);
    copy.external_calls = [{ ...copy.external_calls[0], auth: badAuth }];
    assert.equal(validateSchema(copy), false, 'schema must reject ready auth: ' + badAuth);
  }

  // 2. Standalone catalog/schema.json accepts optional spike_refs, review_refs and design_refs
  const withRefs = {
    ...structuredClone(original),
    spike_refs: ['spike-replay'],
    review_refs: ['rev-pilot'],
    design_refs: ['rfc-replay']
  };
  assert.equal(validateSchema(withRefs), true, 'schema must allow spike_refs, review_refs and design_refs');

  // 3. lint-docs and validate-catalog catch broken requirement_refs, capability_refs, spike_refs, review_refs and design_refs
  for (const field of ['requirement_refs', 'capability_refs', 'spike_refs', 'review_refs', 'design_refs']) {
    put(
      'docs/bad-ref.md',
      `---\nid: bad-ref\nowner: team\nstatus: draft\nlast-reviewed: 2026-12-25\n${field}: [nonexistent]\n---\n# Bad\n`
    );
    assert.match(run('lint-docs').log, new RegExp('unresolved ' + field));
    assert.match(run('validate-catalog').log, new RegExp('unresolved ' + field));
  }

  // 4. Design doc under architecture/design/ requires regeneration of architecture/design/README.md
  put(
    'docs/bad-ref.md',
    '---\nid: ok-doc\nowner: team\nstatus: draft\nlast-reviewed: 2026-12-25\ndesign_refs: [rfc-bus]\n---\n# Ok\n'
  );
  put(
    'architecture/design/event-bus.md',
    '---\nid: rfc-bus\nowner: team\nstatus: draft\nlast-reviewed: 2026-12-25\n---\n# RFC: Event bus\n'
  );
  assert.match(run('validate-catalog').log, /architecture\/design\/README\.md: stale index/);
  ok(run('validate-catalog', '--write'));
  ok(run('lint-docs'));
  ok(run('validate-catalog'));

  // 5. YAML alias expansion in front matter and catalog YAML is rejected
  put(
    'docs/alias.md',
    '---\nid: &a alias-doc\nowner: *a\nstatus: draft\nlast-reviewed: 2026-12-25\n---\n# Alias\n'
  );
  assert.equal(run('lint-docs').status, 1, 'YAML alias in front matter must be rejected');
  put('docs/alias.md', '---\nid: alias-doc\nowner: team\nstatus: draft\nlast-reviewed: 2026-12-25\n---\n# Alias\n');

  put(
    'catalog/alias-cap.yaml',
    'id: &id alias-cap\nname: *id\n'
  );
  assert.equal(run('validate-catalog').status, 1, 'YAML alias in capability file must be rejected');

  // 6. rfc-writer authoring skill exists
  assert.equal(fs.existsSync('.agents/skills/rfc-writer/SKILL.md'), true, 'expected rfc-writer skill');
});

test('each authoring skill has discoverable metadata', () => {
  const skills = '.agents/skills';
  for (const name of fs.readdirSync(skills)) {
    const source = read(path.join(skills,name,'SKILL.md')).replaceAll('\r\n','\n');
    const header = parse(source.split('---\n')[1]);
    assert.equal(header.name,name);
    assert.ok(header.description.trim());
  }
});
