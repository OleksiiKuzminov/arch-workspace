import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { parse } from 'yaml';
import {
  assertOk,
  createProject,
  git,
  installProject,
  makeWorkdir,
  materializeStarter,
  read,
  runNpm
} from './helpers.mjs';

test('fresh user setup creates isolated projects in a path with spaces', { timeout: 180000 }, t => {
  const { dir } = makeWorkdir(t);
  const starter = materializeStarter(dir);

  const doctorStarter = assertOk(runNpm(starter, 'workspace:doctor'), 'starter doctor');
  assert.match(doctorStarter.log, /uninitialized/);

  const firstFolder = path.join('..', 'billing project');
  const { project: billing, created } = createProject(starter, firstFolder, 'Billing close');
  assert.match(created.log, /Next steps:/);
  assert.match(created.log, /npm ci --ignore-scripts/);
  assert.equal(path.basename(billing), 'billing project');
  assert.match(read(path.join(billing, 'README.md')), /^# Billing close\r?\n/);
  assert.equal(fs.existsSync(path.join(billing, 'tests')), false);
  assert.equal(fs.existsSync(path.join(billing, 'examples')), false);
  assert.equal(fs.existsSync(path.join(billing, 'PROJECT.md')), true);
  assert.equal(fs.existsSync(path.join(billing, 'docs/plan.md')), true);
  assert.equal(fs.existsSync(path.join(billing, 'docs/sources.md')), true);

  const baseline = JSON.parse(read(path.join(billing, '.workspace-base.json')));
  assert.match(baseline.commit, /^[a-f0-9]{40}$/);
  assert.equal(baseline.version, JSON.parse(read(path.join(starter, 'starter.json'))).version);

  installProject(billing);
  const doctor = assertOk(runNpm(billing, 'workspace:doctor'), 'project doctor');
  assert.match(doctor.log, /Project configuration is valid/);
  assert.match(doctor.log, /Pending topics:/);
  const validate = assertOk(runNpm(billing, 'validate-workspace'), 'validate-workspace');
  assert.match(validate.log, /Project configuration is valid/);
  assertOk(runNpm(billing, 'check'), 'fresh project check');

  const secondFolder = path.join('..', 'payroll project');
  const { project: payroll } = createProject(starter, secondFolder, 'Payroll archive');
  installProject(payroll);
  assert.match(read(path.join(payroll, 'README.md')), /^# Payroll archive\r?\n/);
  assert.notEqual(
    parse(read(path.join(billing, 'workspace.yaml'))).project.name,
    parse(read(path.join(payroll, 'workspace.yaml'))).project.name
  );
  assertOk(runNpm(payroll, 'workspace:doctor'), 'second project doctor');
  assertOk(runNpm(payroll, 'validate-workspace'), 'second project validate');
  assertOk(runNpm(payroll, 'check'), 'second project check');

  const preserved = read(path.join(billing, 'PROJECT.md')) + '\nManual architect notes stay here.\n';
  fs.writeFileSync(path.join(billing, 'PROJECT.md'), preserved);
  const init = assertOk(runNpm(billing, 'workspace:init'), 'workspace:init preserves files');
  assert.match(init.log, /No missing files|Existing content preserved/);
  assert.equal(read(path.join(billing, 'PROJECT.md')), preserved);

  fs.unlinkSync(path.join(billing, 'docs/tooling.md'));
  const missing = runNpm(billing, 'workspace:doctor');
  assert.notEqual(missing.status, 0, missing.log);
  assert.match(missing.log, /docs\/tooling\.md/);
  assertOk(runNpm(billing, 'workspace:init'), 'workspace:init restores missing templates');
  assert.equal(fs.existsSync(path.join(billing, 'docs/tooling.md')), true);
  assertOk(runNpm(billing, 'validate-workspace'), 'validate after restore');

  git(billing, 'init', '-q', '-b', 'main');
  git(billing, 'add', '-A');
  git(billing, 'commit', '-qm', 'Create project workspace');
  assert.equal(git(billing, 'status', '--porcelain'), '');
});
