import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  assertFail,
  assertOk,
  authorBillingProject,
  createProject,
  editUserFile,
  installProject,
  makeWorkdir,
  materializeStarter,
  read,
  runNpm,
  scaffold,
  writeUserFile
} from './helpers.mjs';

test('broken records fail the CLI and recover after the architect fixes them', { timeout: 180000 }, t => {
  const { dir } = makeWorkdir(t);
  const starter = materializeStarter(dir);
  const { project } = createProject(starter, path.join('..', 'recovery project'), 'Recovery project');
  installProject(project);
  authorBillingProject(project);
  assertOk(runNpm(project, 'check'), 'healthy starting check');

  const system = path.join(project, 'docs/systems/billing.md');
  const originalSystem = read(system);
  editUserFile(system, text => `${text.trimEnd()}\n\nSee [missing contract](../integrations/billing/missing.md).\n`);
  assertFail(runNpm(project, 'lint-docs'), 'broken markdown link', /invalid local link/);
  assertFail(runNpm(project, 'check'), 'check catches broken link', /Check failed|invalid local link|Document validation failed/);
  writeUserFile(system, originalSystem.replaceAll('\r\n', '\n'));
  assertOk(runNpm(project, 'lint-docs'), 'lint after restoring link');

  editUserFile(system, text => text.replace('status: draft', 'status: banana'));
  assertFail(runNpm(project, 'validate-catalog'), 'invalid front matter status', /use a listed status/);
  writeUserFile(system, originalSystem.replaceAll('\r\n', '\n'));
  assertOk(runNpm(project, 'validate-catalog'), 'catalog after restoring status');

  const capability = path.join(project, 'catalog/sync-invoices.yaml');
  const originalCap = read(capability);
  writeUserFile(capability, originalCap.replaceAll('\r\n', '\n').replace('name: Synchronize invoice batches', 'name: '));
  assertFail(runNpm(project, 'validate-catalog'), 'invalid catalog schema', /sync-invoices\.yaml/);
  writeUserFile(capability, originalCap.replaceAll('\r\n', '\n'));
  assertOk(runNpm(project, 'validate-catalog'), 'catalog after restoring capability');

  scaffold(project, 'system', 'archive', ['--owner', 'Finance lead', '--title', 'Archive store']);
  editUserFile(path.join(project, 'docs/systems/archive.md'), text =>
    text.replace('## Role in this project\n', '## Role in this project\n\nHolds closed invoice batches for audit.\n\n'));
  assertOk(runNpm(project, 'indexes'), 'indexes after orphan system');
  const orphans = runNpm(project, 'check:orphans');
  assert.match(orphans.log, /archive\.md|orphans/);
  assert.match(orphans.log, /No dependency or incoming link|orphan/i);

  editUserFile(system, text => `${text.trimEnd()}\n\nClosed batches move to [archive](archive.md).\n`);
  const recoveredOrphans = assertOk(runNpm(project, 'check:orphans'), 'orphans after linking archive');
  assert.doesNotMatch(recoveredOrphans.log, /docs\/systems\/archive\.md/);

  assertOk(runNpm(project, 'indexes'), 'indexes after recovery');
  const health = assertOk(runNpm(project, 'check'), 'check after recovery');
  assert.match(health.log, /Check passed/);
  assert.equal(fs.existsSync(path.join(project, 'reports/health.json')), true);
});
