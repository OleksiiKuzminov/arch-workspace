import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { parse } from 'yaml';
import { inspect } from '../tools/health.mjs';

function setup(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'arch-new-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const item of ['tools', 'templates', 'catalog/schema.json', 'catalog/catalog.yaml']) {
    fs.cpSync(item, path.join(dir, item), { recursive: true });
  }
  fs.symlinkSync(path.resolve('node_modules'), path.join(dir, 'node_modules'), 'junction');
  for (const file of [
    'docs/systems/catalog.md',
    'docs/integrations/README.md',
    'docs/workflows/README.md',
    'docs/requirements/README.md',
    'architecture/adrs/README.md',
    'architecture/spikes/README.md',
    'architecture/reviews/README.md',
    'architecture/design/README.md'
  ]) {
    const full = path.join(dir, file);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(
      full,
      `---\nid: ${file.split('/')[1]}-idx\nowner: team\nstatus: draft\nlast-reviewed: 2026-12-25\n---\n<!-- generated:start -->\n<!-- generated:end -->\n`
    );
  }
  const run = (tool, ...args) =>
    spawnSync(process.execPath, ['tools/' + tool + '.mjs', ...args], {
      cwd: dir,
      encoding: 'utf8'
    });
  assert.equal(run('validate-catalog', '--write').status, 0);
  return { dir, run };
}

test('scaffolds records from templates, auto-numbers ADRs, updates indexes, and Passes validation', t => {
  const { dir, run } = setup(t);

  // 1. System card
  assert.equal(run('new', 'system', 'billing', '--owner', 'Finance team', '--title', 'Billing Core').status, 0);
  assert.equal(fs.existsSync(path.join(dir, 'docs/systems/billing.md')), true);

  // 2. Integration contract (requires parent system to exist)
  assert.equal(run('new', 'integration', 'invoices', '--system', 'missing-sys').status, 1);
  assert.equal(run('new', 'integration', 'invoices', '--system', 'billing', '--owner', 'Finance team').status, 0);
  assert.equal(fs.existsSync(path.join(dir, 'docs/integrations/billing/invoices/contract.md')), true);

  // 3. Workflow, requirement, spike, review, rfc, capability
  assert.equal(run('new', 'workflow', 'invoice-close', '--owner', 'Finance team').status, 0);
  assert.equal(run('new', 'requirement', 'req-close-sla', '--owner', 'Finance team').status, 0);
  assert.equal(run('new', 'spike', 'spike-batching', '--owner', 'Finance team').status, 0);
  assert.equal(run('new', 'review', 'rev-close', '--owner', 'Finance team').status, 0);
  assert.equal(run('new', 'rfc', 'rfc-close-v2', '--owner', 'Finance team').status, 0);
  assert.equal(
    run(
      'new',
      'capability',
      'sync-invoices',
      '--owner',
      'Global Finance & Treasury Operations Architecture Board Role ($100M+ Tier)',
      '--title',
      'Synchronize high-volume multi-currency invoice batches ($& pattern safe) across regional ledgers'
    ).status,
    0
  );
  const capText = fs.readFileSync(path.join(dir, 'catalog/sync-invoices.yaml'), 'utf8');
  assert.equal(capText.includes('($& pattern safe)'), true, 'expected literal $& preserved in capability name');

  // 4. ADRs auto-number sequentially (ADR-0001, ADR-0002)
  assert.equal(run('new', 'adr', 'use-ledger', '--owner', 'Finance team').status, 0);
  assert.equal(run('new', 'adr', 'event-outbox', '--owner', 'Finance team').status, 0);
  assert.equal(fs.existsSync(path.join(dir, 'architecture/adrs/0001-use-ledger.md')), true);
  assert.equal(fs.existsSync(path.join(dir, 'architecture/adrs/0002-event-outbox.md')), true);

  // 5. Refuses duplicate IDs and invalid slugs without overwriting
  assert.equal(run('new', 'system', 'billing').status, 1);
  assert.equal(run('new', 'system', '../escape').status, 1);

  // 6. Entire workspace passes lint-docs and validate-catalog immediately after scaffolding
  const lint = run('lint-docs');
  assert.equal(lint.status, 0, lint.stdout + lint.stderr);
  const cat = run('validate-catalog');
  assert.equal(cat.status, 0, cat.stdout + cat.stderr);
});

test('decision, design, spike and review scaffolds offer reference fields that link the record', t => {
  const { dir, run } = setup(t);
  assert.equal(run('new', 'requirement', 'req-close').status, 0);
  const expected = {
    adr: ['requirement_refs', 'system_refs', 'spike_refs', 'design_refs', 'review_refs'],
    rfc: ['requirement_refs', 'spike_refs', 'workflow_refs', 'system_refs', 'integration_refs',
      'capability_refs', 'decision_refs'],
    spike: ['requirement_refs', 'system_refs', 'integration_refs'],
    review: ['design_refs', 'requirement_refs', 'decision_refs']
  };
  const folders = { adr: 'adrs/0001-', rfc: 'design/', spike: 'spikes/', review: 'reviews/' };
  for (const [kind, fields] of Object.entries(expected)) {
    assert.equal(run('new', kind, kind + '-probe').status, 0);
    const file = path.join(dir, 'architecture', folders[kind] + kind + '-probe.md');
    const text = fs.readFileSync(file, 'utf8').replaceAll('\r\n', '\n');
    const meta = parse(text.split('---\n')[1]);
    assert.deepEqual(Object.keys(meta).filter(k => k.endsWith('_refs')), fields, kind);
    fs.writeFileSync(file, text.replace('requirement_refs: []', 'requirement_refs: [req-close]'));
  }
  const { findings } = inspect(dir, new Date().toISOString().slice(0, 10));
  assert.deepEqual(findings.filter(f => ['orphans', 'references'].includes(f.category)), []);
});

test('a record that is still its template is reported once, until someone fills it in', t => {
  const { dir, run } = setup(t);
  const kinds = ['system', 'workflow', 'adr', 'requirement', 'spike', 'review', 'rfc', 'capability'];
  for (const kind of kinds) assert.equal(run('new', kind, kind + '-probe').status, 0);
  assert.equal(run('new', 'integration', 'orders', '--system', 'system-probe').status, 0);
  const empty = () => inspect(dir, new Date().toISOString().slice(0, 10)).findings.filter(f => f.category === 'template');
  assert.equal(empty().length, kinds.length + 1);
  assert.ok(empty().every(f => f.severity === 'warning'));
  const file = path.join(dir, 'docs/workflows/workflow-probe/workflow.md');
  const { findings } = inspect(dir, new Date().toISOString().slice(0, 10));
  assert.deepEqual(findings.filter(f => f.file.includes('workflow-probe')).map(f => f.category), ['template']);
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('## Sources and roles', '## Sources and roles\n\nThe agent opens the request.'));
  assert.ok(!empty().some(f => f.file.includes('workflow-probe')));
});
