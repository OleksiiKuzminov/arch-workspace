import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  assertOk,
  authorBillingProject,
  createProject,
  freePort,
  git,
  initGitProject,
  installProject,
  makeWorkdir,
  materializeStarter,
  read,
  runNpm,
  startViewer,
  stopViewer,
  waitForHttp,
  writeUserFile
} from './helpers.mjs';

test('upgrade preserves customized project files and viewer serves authored records', { timeout: 720000 }, async t => {
  const { dir } = makeWorkdir(t);
  const starter = materializeStarter(dir);
  const { project } = createProject(starter, path.join('..', 'upgrade viewer project'), 'Upgrade viewer');
  installProject(project);
  authorBillingProject(project);
  writeUserFile(path.join(project, 'PROJECT.md'), `${read(path.join(project, 'PROJECT.md')).replaceAll('\r\n', '\n').trimEnd()}\n\nProject-only architect notes.\n`);
  writeUserFile(
    path.join(project, 'README.md'),
    `${read(path.join(project, 'README.md')).replaceAll('\r\n', '\n').trimEnd()}\n\nCustom project README kept across upgrades.\n`
  );
  initGitProject(project);
  git(project, 'switch', '-qc', 'upgrade/e2e');

  const baseline = JSON.parse(read(path.join(project, '.workspace-base.json')));
  writeUserFile(path.join(starter, 'templates/adr.md'), `${read(path.join(starter, 'templates/adr.md')).replaceAll('\r\n', '\n').trimEnd()}\n\nStarter upgrade marker.\n`);
  git(starter, 'add', '-A');
  git(starter, 'commit', '-qm', 'next starter revision');
  const next = git(starter, 'rev-parse', 'HEAD');

  const preview = assertOk(
    runNpm(project, 'workspace:upgrade', ['--repo', starter, '--to', next]),
    'upgrade preview'
  );
  assert.match(preview.log, /Preview only|templates\/adr\.md|Upgrade from/);
  assert.equal(git(project, 'status', '--porcelain'), '');

  const applied = assertOk(
    runNpm(project, 'workspace:upgrade', ['--repo', starter, '--to', next, '--apply']),
    'upgrade apply'
  );
  assert.match(applied.log, /Applied|templates\/adr\.md|Upgrade from/);
  assert.match(read(path.join(project, 'templates/adr.md')), /Starter upgrade marker/);
  assert.match(read(path.join(project, 'PROJECT.md')), /Project-only architect notes/);
  assert.match(read(path.join(project, 'README.md')), /Custom project README kept across upgrades/);
  assert.match(read(path.join(project, 'README.md')), /## Guided onboarding/);
  assert.equal(JSON.parse(read(path.join(project, '.workspace-base.json'))).commit, next);
  assert.equal(JSON.parse(read(path.join(project, '.workspace-base.json'))).commit === baseline.commit, false);
  git(project, 'add', '-A');
  git(project, 'commit', '-qm', 'Apply starter upgrade');
  assertOk(runNpm(project, 'check'), 'check after upgrade');

  const port = await freePort();
  const viewer = startViewer(project, port);
  t.after(async () => { await stopViewer(viewer.child); });
  try {
    // Windows first-use viewer install can take several minutes before Astro listens.
    const home = await waitForHttp(`http://127.0.0.1:${port}/`, 300000, viewer.child);
    const homeHtml = await home.text();
    assert.match(homeHtml, /Upgrade viewer|Search|Health|records/i);
    assert.doesNotMatch(homeHtml, /href="[^"]*\\[^"]*"/);

    const system = await waitForHttp(`http://127.0.0.1:${port}/systems/billing/`, 60000, viewer.child);
    const systemHtml = await system.text();
    assert.match(systemHtml, /Billing ledger|billing/i);
    assert.match(systemHtml, /mermaid|flowchart LR/i);
    assert.doesNotMatch(systemHtml, /href="[^"]*\\[^"]*"/);

    const search = await waitForHttp(`http://127.0.0.1:${port}/search.json`, 60000, viewer.child);
    const payload = await search.json();
    assert.equal(typeof payload, 'object');
  } catch (error) {
    error.message += `\nViewer log:\n${viewer.getLog()}`;
    throw error;
  } finally {
    await stopViewer(viewer.child);
  }

  const leftover = path.join(project, 'viewer-lock-probe.txt');
  fs.writeFileSync(leftover, 'cleanup probe\n');
  fs.unlinkSync(leftover);
  assert.equal(fs.existsSync(path.join(project, 'viewer/package.json')), true);
});
