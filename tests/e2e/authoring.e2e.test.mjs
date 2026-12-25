import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  addOpenQuestion,
  assertOk,
  authorBillingProject,
  createProject,
  installProject,
  isWin,
  makeWorkdir,
  materializeStarter,
  read,
  runAuthoringPipeline,
  runNpm,
  writeUserFile
} from './helpers.mjs';

test('architect authoring loop scaffolds records and passes the full check pipeline', { timeout: 180000 }, t => {
  const { dir } = makeWorkdir(t);
  const starter = materializeStarter(dir);
  const { project } = createProject(starter, path.join('..', 'authoring project'), 'Authoring project');
  installProject(project);

  authorBillingProject(project);

  assert.equal(fs.existsSync(path.join(project, 'docs/systems/billing.md')), true);
  assert.equal(fs.existsSync(path.join(project, 'docs/integrations/billing/invoices/contract.md')), true);
  assert.equal(fs.existsSync(path.join(project, 'docs/workflows/invoice-close/workflow.md')), true);
  assert.equal(fs.existsSync(path.join(project, 'catalog/sync-invoices.yaml')), true);
  assert.equal(fs.existsSync(path.join(project, 'architecture/adrs/0002-use-ledger.md')), true);
  assert.match(read(path.join(project, 'docs/systems/catalog.md')), /billing/);
  assert.match(read(path.join(project, 'catalog/catalog.yaml')), /sync-invoices/);

  if (isWin) {
    const sample = read(path.join(project, 'docs/systems/billing.md'));
    assert.equal(sample.includes('\r\n'), true, 'Windows authoring writes CRLF records');
  }

  const results = runAuthoringPipeline(project);
  assert.match(results['lint-docs'].log, /Documentation checks passed/);
  assert.match(results['check:sources'].log, /No sources configured|sources checked/);
  assert.match(results.health.log, /Check passed/);
  assert.match(read(path.join(project, 'reports/dependencies.mmd')), /billing|invoice-close|sync-invoices/);

  const snapshot = path.join(project, 'offline-snapshot.yaml');
  writeUserFile(path.join(project, 'sources.yaml'), [
    'sources:',
    '  - id: BILL-1',
    '    provider: snapshot',
    '    owner: Finance lead',
    '    revision: "1"',
    ''
  ].join('\n'));
  writeUserFile(path.join(project, 'docs/sources.md'), [
    '---',
    'id: project-sources',
    'owner: Finance lead',
    'status: draft',
    `last-reviewed: ${new Date().toISOString().slice(0, 10)}`,
    '---',
    '',
    '# Authoritative sources',
    '',
    '| ID | Purpose | Provider and alias | Revision | Owner role | Access limits |',
    '| --- | --- | --- | --- | --- | --- |',
    '| BILL-1 | Invoice register snapshot | snapshot: billing | 1 | Finance lead | Read-only |',
    ''
  ].join('\n'));
  addOpenQuestion(project, 'Q-source', 'Is the invoice snapshot approved?');
  writeUserFile(snapshot, [
    `generated_at: "${new Date().toISOString()}"`,
    'sources:',
    '  - id: BILL-1',
    '    revision: "1"',
    ''
  ].join('\n'));

  const offline = assertOk(
    runNpm(project, 'check:sources', [], { env: { SYNC_SNAPSHOT: snapshot } }),
    'offline snapshot source check'
  );
  assert.match(offline.log, /sources checked/);
  const report = JSON.parse(read(path.join(project, 'reports/sources.json')));
  assert.equal(report[0].id, 'BILL-1');
  assert.equal(report[0].state, 'unchanged');
});
