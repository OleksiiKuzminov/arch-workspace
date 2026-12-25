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
      'docs/requirements/README.md','architecture/adrs/README.md','architecture/spikes/README.md','architecture/reviews/README.md']) {
    put(file, '---\nid: ' + file.split('/')[1] + '\nowner: example\nstatus: draft\nlast-reviewed: 2026-12-25\n---\n<!-- generated:start -->\n<!-- generated:end -->\n');
  }
  function run(tool='validate-catalog', ...args) {
    const result = spawnSync(process.execPath, ['tools/'+tool+'.mjs', ...args], {cwd:dir, encoding:'utf8'});
    assert.ifError(result.error);
    return { status: result.status, log: result.stdout+result.stderr };
  }
  function ok(result) { assert.equal(result.status, 0, result.log); }
  ok(run('validate-catalog', '--write'));
  return { put, run, ok };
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
});

test('missing metadata and broken links fail', t => {
  const { put, run } = sandbox(t);
  put('docs/missing.md','# Missing metadata');
  assert.match(run().log,/invalid front matter/);
  put('docs/missing.md','[missing](no-file.md)');
  assert.match(run('lint-docs').log,/invalid local link/);
});

test('redacts detected values in all client configs', t => {
  const { put, run } = sandbox(t);
  const marker = ['ghp','SYNTHETIC_PROBE_ONLY'].join('_');
  for (const file of ['.cursor/mcp.json','.codex/config.toml','.agents/mcp_config.json']) put(file,marker);
  const result = run('lint-docs');
  assert.equal(result.status,1);
  assert.equal(result.log.match(/redacted/g)?.length,3);
  assert.equal(result.log.includes(marker),false);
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

test('each authoring skill has discoverable metadata', () => {
  const skills = '.agents/skills';
  for (const name of fs.readdirSync(skills)) {
    const source = read(path.join(skills,name,'SKILL.md')).replaceAll('\r\n','\n');
    const header = parse(source.split('---\n')[1]);
    assert.equal(header.name,name);
    assert.ok(header.description.trim());
  }
});
