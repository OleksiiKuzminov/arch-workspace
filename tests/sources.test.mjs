import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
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

test('failed source checks remove previous passing reports', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'source-cli-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const item of ['tools', 'examples/release-review']) {
    if (item === 'tools') fs.cpSync('tools', path.join(dir, 'tools'), { recursive: true });
    else fs.cpSync(item, dir, { recursive: true });
  }
  fs.symlinkSync(path.resolve('node_modules'), path.join(dir, 'node_modules'), 'junction');
  const snap = path.join(dir, 'snapshot.yaml');
  fs.writeFileSync(snap, `generated_at: "${new Date().toISOString()}"\nsources:\n  - id: DEMO-1\n    revision: "1"\n`);

  const runCheck = (env = {}) =>
    spawnSync(process.execPath, ['tools/check-sources.mjs'], {
      cwd: dir,
      encoding: 'utf8',
      env: { ...process.env, ...env }
    });

  const first = runCheck({ SYNC_SNAPSHOT: snap });
  assert.equal(first.status, 0, first.stdout + first.stderr);
  assert.ok(fs.existsSync(path.join(dir, 'reports/sources.json')));

  fs.writeFileSync(path.join(dir, 'sources.yaml'), 'sources: [{id: broken}]');
  const second = runCheck({ SYNC_SNAPSHOT: snap });
  assert.equal(second.status, 1);
  assert.equal(fs.existsSync(path.join(dir, 'reports/sources.json')), false);
});

test('rejects offline snapshots with 2001 file mtime or stale timestamps even when revision matches', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'source-stale-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.cpSync('tools', path.join(dir, 'tools'), { recursive: true });
  fs.cpSync('examples/release-review', dir, { recursive: true });
  fs.symlinkSync(path.resolve('node_modules'), path.join(dir, 'node_modules'), 'junction');

  const runCheck = snapFile =>
    spawnSync(process.execPath, ['tools/check-sources.mjs'], {
      cwd: dir,
      encoding: 'utf8',
      env: { ...process.env, SYNC_SNAPSHOT: snapFile }
    });

  // 1. Snapshot file whose filesystem mtime is in 2001
  const oldMtimeSnap = path.join(dir, 'mtime-2001.yaml');
  fs.writeFileSync(oldMtimeSnap, 'sources:\n  - id: DEMO-1\n    revision: "1"\n');
  const y2001 = new Date('2001-09-09T01:46:40Z');
  fs.utimesSync(oldMtimeSnap, y2001, y2001);
  const resMtime = runCheck(oldMtimeSnap);
  assert.equal(resMtime.status, 1, '2001 mtime snapshot must be rejected');

  // 2. Freshly written file whose embedded generated_at timestamp is in 2001
  const oldMetaSnap = path.join(dir, 'meta-2001.yaml');
  fs.writeFileSync(oldMetaSnap, 'generated_at: "2001-09-09T01:46:40Z"\nsources:\n  - id: DEMO-1\n    revision: "1"\n');
  const resMeta = runCheck(oldMetaSnap);
  assert.equal(resMeta.status, 1, '2001 generated_at snapshot must be rejected');

  // 2b. Freshly written file omitting all recorded timestamps must also be rejected
  const noStampSnap = path.join(dir, 'no-timestamp.yaml');
  fs.writeFileSync(noStampSnap, 'sources:\n  - id: DEMO-1\n    revision: "1"\n');
  const resNoStamp = runCheck(noStampSnap);
  assert.equal(resNoStamp.status, 1, 'snapshot without recorded timestamp must be rejected even with fresh mtime');

  // 2c. Per-item fresh timestamp without top-level timestamp is accepted
  const itemStampSnap = path.join(dir, 'item-timestamp.yaml');
  fs.writeFileSync(
    itemStampSnap,
    `sources:\n  - id: DEMO-1\n    revision: "1"\n    captured_at: "${new Date().toISOString()}"\n`
  );
  assert.equal(runCheck(itemStampSnap).status, 0, 'per-item fresh timestamp should pass');

  // 3. Fresh snapshot within allowed age window succeeds
  const freshSnap = path.join(dir, 'fresh.yaml');
  fs.writeFileSync(freshSnap, `generated_at: "${new Date().toISOString()}"\nsources:\n  - id: DEMO-1\n    revision: "1"\n`);
  const resFresh = runCheck(freshSnap);
  assert.equal(resFresh.status, 0, resFresh.stdout + resFresh.stderr);
});

test('flags docs/sources.md and free-text source_refs that contradict monitored revisions', t => {
  const dir = copy(t);
  const sourcesDoc = path.join(dir, 'docs/sources.md');

  // Contradicting revision in docs/sources.md must fail validation
  fs.writeFileSync(
    sourcesDoc,
    [
      '---',
      'id: project-sources',
      'owner: Example release team',
      'status: draft',
      'last-reviewed: 2026-12-25',
      '---',
      '',
      '# Authoritative sources',
      '',
      '| ID | Purpose | Provider and alias | Revision | Owner role | Access limits |',
      '| --- | --- | --- | --- | --- | --- |',
      '| DEMO-1 | Fictional register | snapshot: demo | 2 | Example release team | Read-only |',
      ''
    ].join('\n')
  );
  let res = inspect(dir, '2026-12-25');
  assert.ok(
    res.findings.some(f => f.severity === 'error' && f.category === 'consistency' && f.file.endsWith('docs/sources.md')),
    'expected consistency error when docs/sources.md revision contradicts sources.yaml'
  );

  // Matching revision (including backtick-wrapped revision) passes
  fs.writeFileSync(
    sourcesDoc,
    fs.readFileSync(sourcesDoc, 'utf8').replace('| 2 |', '| `1` |')
  );
  res = inspect(dir, '2026-12-25');
  assert.equal(
    res.findings.some(f => f.severity === 'error' && f.file.endsWith('docs/sources.md')),
    false
  );

  // Free-text source_refs string contradicting monitored source revision must also fail
  const capFile = path.join(dir, 'catalog/check-release.yaml');
  const capText = fs.readFileSync(capFile, 'utf8');
  fs.writeFileSync(capFile, capText.replace('[{id: DEMO-1, revision: "1"}]', '["DEMO-1 revision 2"]'));
  res = inspect(dir, '2026-12-25');
  assert.ok(
    res.findings.some(f => f.severity === 'error' && f.category === 'consistency' && f.file.endsWith('check-release.yaml')),
    'expected consistency error when free-text source_refs contradicts sources.yaml'
  );
  fs.writeFileSync(capFile, capText);

  // Markdown prose citing contradicting revision for monitored source must also fail
  const sysFile = path.join(dir, 'docs/systems/register.md');
  fs.writeFileSync(sysFile, fs.readFileSync(sysFile, 'utf8').replace('DEMO-1 revision 1', 'DEMO-1 revision 9'));
  res = inspect(dir, '2026-12-25');
  assert.ok(
    res.findings.some(f => f.severity === 'error' && f.category === 'consistency' && f.file.endsWith('register.md')),
    'expected consistency error when document prose contradicts monitored source revision'
  );
});

test('caches Microsoft Graph OAuth token across multiple SharePoint sources in one scan', async t => {
  const dir = copy(t);
  fs.writeFileSync(
    path.join(dir, 'sources.yaml'),
    [
      'sources:',
      '  - {id: sp1, owner: ops, provider: sharepoint, drive: d1, item: i1, revision: e1}',
      '  - {id: sp2, owner: ops, provider: sharepoint, drive: d1, item: i2, revision: e2}',
      '  - {id: sp3, owner: ops, provider: sharepoint, drive: d1, item: i3, revision: e3}'
    ].join('\n') + '\n'
  );
  const sources = registry(dir);
  const env = {
    SYNC_TENANT_ID: 'tenant-1',
    SYNC_CLIENT_ID: 'client-1',
    SYNC_CLIENT_SECRET: 'secret-1'
  };
  let tokenCalls = 0;
  let itemCalls = 0;
  const fetcher = async url => {
    const u = new URL(url);
    if (u.hostname === 'login.microsoftonline.com') {
      tokenCalls++;
      return { ok: true, json: async () => ({ access_token: 'tok-cached' }) };
    }
    itemCalls++;
    const itemId = u.pathname.split('/').pop();
    return { ok: true, json: async () => ({ id: itemId, eTag: 'e' + itemId.slice(1) }) };
  };
  const rows = await scan(inspect(dir), sources, new Map(), env, fetcher);
  assert.equal(tokenCalls, 1, 'expected exactly 1 OAuth token request for 3 SharePoint items');
  assert.equal(itemCalls, 3);
  assert.deepEqual(rows.map(r => [r.id, r.state]), [
    ['sp1', 'unchanged'],
    ['sp2', 'unchanged'],
    ['sp3', 'unchanged']
  ]);
});
