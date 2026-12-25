import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { inspect } from '../tools/health.mjs';
import { registry } from '../tools/knowledge.mjs';
import { scan } from '../tools/check-sources.mjs';

const root = 'examples/release-review';
function copy(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),'source-check-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  fs.cpSync(root,dir,{recursive:true});
  return dir;
}

test('snapshot comparison includes indirect impact and never advances baseline',async()=>{
  const sources = registry(root);
  const p = inspect(root);
  for (const [value,state] of [['1','unchanged'],['2','changed'],[null,'unavailable']]) {
    const [row] = await scan(p,sources,new Map([['DEMO-1',value]]),{},()=>assert.fail('unexpected request'));
    assert.equal(row.state,state);
    assert.ok(row.files.includes('docs/workflows/release-check/workflow.md'));
    assert.equal(row.baseline,'1');
  }
});

test('pinned providers request only metadata and distinguish failures from drift',async t=>{
  const dir = copy(t);
  fs.writeFileSync(path.join(dir,'sources.yaml'), 'sources:\n'+
    '  - {id: code, owner: dev, provider: github, repository: example/repo, ref: main, path: a/b, revision: "'+'a'.repeat(40)+'"}\n'+
    '  - {id: doc, owner: ops, provider: sharepoint, drive: drive, item: item, revision: old}\n');
  const sources = registry(dir);
  const env = {SYNC_GITHUB_TOKEN:'first', SYNC_GRAPH_TOKEN:'second'};
  const calls = [];
  const ok = async (url,options)=>{
    calls.push([new URL(url),options]);
    return {ok:true,json:async()=>calls.length===1 ? [{sha:'a'.repeat(40)}] : {id:'item',eTag:'new'}};
  };
  const rows = await scan(inspect(dir),sources,new Map(),env,ok);
  assert.deepEqual(rows.map(r=>r.state),['unchanged','changed']);
  assert.equal(calls[0][0].hostname,'api.github.com');
  assert.equal(calls[0][0].searchParams.get('path'),'a/b');
  assert.equal(calls[1][0].hostname,'graph.microsoft.com');
  assert.equal(calls[1][0].searchParams.get('$select'),'id,eTag');
  assert.ok(calls.every(([,options])=>options.redirect==='error'));
  const failed = await scan(inspect(dir),sources,new Map(),env,async()=>{throw Error('private marker');});
  assert.ok(failed.every(r=>r.state==='unavailable'));
  assert.ok(!JSON.stringify(failed).includes('private marker'));
  const absent = await scan(inspect(dir),sources,new Map(),{},ok);
  assert.ok(absent.every(r=>r.state==='unavailable'));
  assert.equal(calls.length,2);
});

test('detects mismatched revisions, conflicting claims and invalid source IDs',t=>{
  const dir = copy(t);
  const file = path.join(dir,'catalog/check-release.yaml');
  const original = fs.readFileSync(file,'utf8');
  fs.writeFileSync(file, original.replace('revision: "1"','revision: "2"').replace('access: read','access: write'));
  const {findings} = inspect(dir);
  assert.equal(findings.filter(f=>f.message.includes('Conflicting fact')).length,2);
  assert.ok(findings.some(f=>f.message.includes('citation')));
  fs.writeFileSync(file, original.replace('DEMO-1','ghost'));
  assert.ok(inspect(dir).findings.some(f=>f.message.includes('Invalid tracked')));
  fs.writeFileSync(path.join(dir,'sources.yaml'),'sources: [{id: bad, provider: example}]');
  assert.throws(()=>registry(dir));
});
