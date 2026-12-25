import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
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
