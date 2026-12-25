import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const repoRoot = fs.realpathSync.native(fileURLToPath(new URL('../..', import.meta.url)));
export const isWin = process.platform === 'win32';
export const today = () => new Date().toISOString().slice(0, 10);

const skipCopy = new Set(['.git', 'node_modules', 'reports']);

export function toCrlf(text) {
  return String(text).replace(/\r?\n/g, '\r\n');
}

export function maybeCrlf(text) {
  return isWin ? toCrlf(text) : String(text).replace(/\r\n/g, '\n');
}

export function read(file) {
  return fs.readFileSync(file, 'utf8');
}

export function writeUserFile(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, maybeCrlf(content));
}

export function editUserFile(file, change) {
  writeUserFile(file, change(read(file).replaceAll('\r\n', '\n')));
}

function copyFilter(src) {
  const rel = path.relative(repoRoot, src);
  if (!rel) return true;
  const parts = rel.split(path.sep);
  if (parts.includes('node_modules') || skipCopy.has(parts[0])) return false;
  return true;
}

export function git(dir, ...args) {
  const result = spawnSync('git', [
    '-C', dir,
    '-c', 'user.name=E2E Architect',
    '-c', 'user.email=e2e@example.invalid',
    '-c', 'commit.gpgsign=false',
    '-c', 'core.autocrlf=false',
    ...args
  ], { encoding: 'utf8' });
  if (result.status !== 0) {
    throw new Error(`git ${args.join(' ')} failed in ${dir}\n${result.stdout}${result.stderr}`);
  }
  return (result.stdout || '').trim();
}

export function linkNodeModules(target) {
  const dest = path.join(target, 'node_modules');
  if (fs.existsSync(dest)) return;
  fs.symlinkSync(path.join(repoRoot, 'node_modules'), dest, 'junction');
}

function existingFile(file) {
  return file && fs.existsSync(file) ? fs.realpathSync.native(file) : null;
}

function npmCliBeside(binPath) {
  if (!binPath) return null;
  try {
    const resolved = fs.realpathSync.native(binPath);
    if (resolved.endsWith(`${path.sep}npm-cli.js`) || resolved.endsWith('/npm-cli.js')) return resolved;
    const beside = path.join(path.dirname(resolved), 'node_modules', 'npm', 'bin', 'npm-cli.js');
    return existingFile(beside);
  } catch {
    return null;
  }
}

function findOnPath(names) {
  const pathEnv = process.env.PATH || process.env.Path || '';
  for (const dir of pathEnv.split(path.delimiter)) {
    if (!dir) continue;
    for (const name of names) {
      const candidate = path.join(dir, name);
      if (fs.existsSync(candidate)) return candidate;
    }
  }
  return null;
}

function resolveNpmCli() {
  const candidates = [
    process.env.npm_execpath,
    path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js'),
    path.join(path.dirname(process.execPath), '..', 'lib', 'node_modules', 'npm', 'bin', 'npm-cli.js'),
    npmCliBeside(findOnPath(isWin ? ['npm.cmd', 'npm.exe', 'npm'] : ['npm']))
  ];
  for (const candidate of candidates) {
    const found = existingFile(candidate);
    if (found) return found;
  }
  return null;
}

function quoteWinArg(value) {
  const text = String(value);
  if (!/[\s"]/u.test(text)) return text;
  return `"${text.replace(/"/g, '\\"')}"`;
}

function npmInvocation(args) {
  const cli = resolveNpmCli();
  if (cli) {
    return { command: process.execPath, args: [cli, ...args], shell: false };
  }
  if (isWin) {
    return {
      command: ['npm.cmd', ...args].map(quoteWinArg).join(' '),
      args: [],
      shell: true
    };
  }
  return { command: 'npm', args, shell: false };
}

function npmEnv(extra) {
  const cli = resolveNpmCli();
  return {
    ...process.env,
    HEALTH_BASE: '',
    ASTRO_TELEMETRY_DISABLED: '1',
    npm_config_fund: 'false',
    npm_config_audit: 'false',
    ...(cli ? { npm_execpath: cli } : {}),
    ...extra
  };
}

export function npm(cwd, args, { env, timeout } = {}) {
  const invocation = npmInvocation(args);
  const result = spawnSync(invocation.command, invocation.args, {
    cwd,
    encoding: 'utf8',
    timeout,
    shell: invocation.shell,
    windowsVerbatimArguments: invocation.shell,
    env: npmEnv(env)
  });
  return {
    status: result.status,
    signal: result.signal,
    error: result.error,
    stdout: result.stdout || '',
    stderr: result.stderr || '',
    log: `${result.stdout || ''}${result.stderr || ''}`
  };
}

export function runNpm(cwd, script, extra = [], options) {
  return npm(cwd, ['run', script, ...(extra.length ? ['--', ...extra] : [])], options);
}

export function assertOk(result, label) {
  assert.equal(result.error, undefined, `${label}: ${result.error}`);
  assert.equal(result.status, 0, `${label} failed (${result.status}):\n${result.log}`);
  return result;
}

export function assertFail(result, label, pattern) {
  assert.equal(result.error, undefined, `${label}: ${result.error}`);
  assert.notEqual(result.status, 0, `${label} unexpectedly succeeded:\n${result.log}`);
  if (pattern) assert.match(result.log, pattern, `${label} diagnostics:\n${result.log}`);
  return result;
}

function unlinkJunctions(target) {
  if (!fs.existsSync(target)) return;
  const stack = [target];
  while (stack.length) {
    const current = stack.pop();
    let entries;
    try { entries = fs.readdirSync(current, { withFileTypes: true }); }
    catch { continue; }
    for (const entry of entries) {
      const full = path.join(current, entry.name);
      const stat = fs.lstatSync(full, { throwIfNoEntry: false });
      if (!stat) continue;
      if (stat.isSymbolicLink()) {
        fs.unlinkSync(full);
        continue;
      }
      if (stat.isDirectory()) stack.push(full);
    }
  }
}

export async function rmRetry(target) {
  unlinkJunctions(target);
  for (let attempt = 0; attempt < 12; attempt++) {
    try {
      fs.rmSync(target, { recursive: true, force: true });
      return;
    } catch (error) {
      if (!['EBUSY', 'EPERM', 'ENOTEMPTY', 'EACCES'].includes(error.code) || attempt === 11) throw error;
      unlinkJunctions(target);
      await new Promise(resolve => setTimeout(resolve, 250 * (attempt + 1)));
    }
  }
}

export function makeWorkdir(t, leaf = 'arch workspace e2e') {
  const base = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'arch-e2e-')));
  const dir = path.join(base, leaf);
  fs.mkdirSync(dir, { recursive: true });
  t.after(async () => { await rmRetry(base); });
  return { base, dir };
}

export function materializeStarter(workdir) {
  const starter = path.join(workdir, 'starter checkout');
  fs.cpSync(repoRoot, starter, { recursive: true, verbatimSymlinks: true, filter: copyFilter });
  git(starter, 'init', '-q', '-b', 'main');
  git(starter, 'add', '-A');
  git(starter, 'commit', '-qm', 'E2E starter snapshot');
  linkNodeModules(starter);
  return starter;
}

export function createProject(starter, folder, name) {
  const created = assertOk(
    runNpm(starter, 'workspace:create', [folder, '--name', name]),
    `workspace:create ${folder}`
  );
  assert.match(created.log, /Created a project in /);
  const project = path.resolve(starter, folder);
  assert.equal(fs.existsSync(path.join(project, 'workspace.yaml')), true, 'created workspace.yaml');
  assert.equal(fs.existsSync(path.join(project, '.workspace-base.json')), true, 'created baseline');
  return { project, created };
}

export function installProject(project) {
  return assertOk(npm(project, ['ci', '--ignore-scripts']), `npm ci in ${project}`);
}

export function initGitProject(project) {
  git(project, 'init', '-q', '-b', 'main');
  git(project, 'add', '-A');
  git(project, 'commit', '-qm', 'Create project workspace');
}

export function scaffold(project, kind, id, extra = []) {
  const result = assertOk(runNpm(project, 'new', [kind, id, ...extra]), `npm run new -- ${kind} ${id}`);
  assert.match(result.log, /Created /);
  return result;
}

export function fillSystem(project, id, title, body) {
  const file = path.join(project, 'docs/systems', `${id}.md`);
  editUserFile(file, text => text.replace(
    /## Role in this project\n/,
    `## Role in this project\n\n${body}\n\n`
  ).replace('| Purpose | |', `| Purpose | ${title} |`));
}

export function fillWorkflow(project, id, systemId, body) {
  const file = path.join(project, 'docs/workflows', id, 'workflow.md');
  editUserFile(file, text => text
    .replace('system_refs: []', `system_refs: [${systemId}]`)
    .replace('## Purpose, scope and trigger\n', `## Purpose, scope and trigger\n\n${body}\n\n`));
}

export function fillIntegration(project, systemId, integrationId, body) {
  const nested = path.join(project, 'docs/integrations', systemId, integrationId, 'contract.md');
  const flat = path.join(project, 'docs/integrations', systemId, 'contract.md');
  const file = fs.existsSync(nested) ? nested : flat;
  editUserFile(file, text => text.replace('## Summary\n', `## Summary\n\n${body}\n\n`));
}

export function fillMarkdown(project, rel, headingNeedle, body) {
  editUserFile(path.join(project, rel), text => {
    if (text.includes(headingNeedle)) return text.replace(headingNeedle, `${headingNeedle}\n\n${body}\n`);
    return `${text.trimEnd()}\n\n${body}\n`;
  });
}

export function fillCapability(project, id, fields) {
  const file = path.join(project, 'catalog', `${id}.yaml`);
  const reviewed = today();
  writeUserFile(file, `id: ${id}
name: ${fields.name}
owner: ${fields.owner}
status: draft
last-reviewed: ${reviewed}
source_refs: []
facts: {}
workflow_refs: [${fields.workflow}]
requirement_refs: [${fields.requirement}]
review-interval-days: 90
system_refs: [${fields.system}]
integration_refs: [${fields.integration}]
decision_refs: [${fields.decision}]
trigger: on-demand
inputs:
  - {name: invoice-batch, source: billing, schema: invoice identifiers}
outputs:
  - {name: close-record, format: ledger posting}
external_calls:
  - {system: ${fields.system}, operation: read invoices, access: read, auth: workload identity}
determinism: deterministic
idempotent: true
side_effects: writes a close record after a successful read
human_gates:
  - {when: after finding, who: finance lead, action: review}
evidence_and_audit: [batch id, posting reference]
failure_modes: [denied read stops the close]
runtime_needs:
  network: [${fields.system}]
  tools: [ledger-cli]
  max_duration: 15m
implementation:
  type: manual
  repository: null
  path: null
  revision: null
execution:
  mode: interactive
  identity_type: personal
  requires_interaction: true
  retry_safe: false
automation:
  readiness: adapter-required
  blockers: [Need a workload identity]
  prerequisites: [fixture replay]
open_questions:
  - "Open question: Q-close in docs/open-questions.md"
`);
}

export function addOpenQuestion(project, id, text) {
  const file = path.join(project, 'docs/open-questions.md');
  editUserFile(file, content => {
    const row = `| ${id} | ${text} | Finance lead | invoice-close | Confirm identity | Open | |\n`;
    return content.trimEnd() + '\n' + row;
  });
}

export function authorBillingProject(project) {
  const owner = ['--owner', 'Finance lead'];
  scaffold(project, 'system', 'billing', [...owner, '--title', 'Billing ledger']);
  scaffold(project, 'integration', 'invoices', [...owner, '--system', 'billing', '--title', 'Invoice read API']);
  scaffold(project, 'workflow', 'invoice-close', [...owner, '--title', 'Invoice close']);
  scaffold(project, 'requirement', 'req-close-sla', [...owner, '--title', 'Close invoices within one business day']);
  scaffold(project, 'spike', 'spike-batching', [...owner, '--title', 'Can invoice close run in batches']);
  scaffold(project, 'review', 'rev-close', [...owner, '--title', 'Invoice close design review']);
  scaffold(project, 'rfc', 'rfc-close-v2', [...owner, '--title', 'Invoice close automation']);
  scaffold(project, 'adr', 'use-ledger', [...owner, '--title', 'Use the billing ledger as system of record']);
  scaffold(project, 'capability', 'sync-invoices', [...owner, '--title', 'Synchronize invoice batches']);

  fillSystem(project, 'billing', 'Billing ledger', [
    'The billing ledger stores invoices for the close workflow.',
    '',
    'See [invoice close](../workflows/invoice-close/workflow.md) and [invoice API](../integrations/billing/invoices/contract.md).',
    '',
    '```mermaid',
    'flowchart LR',
    '  CRM --> Billing',
    '  Billing --> Ledger',
    '```'
  ].join('\n'));

  fillIntegration(project, 'billing', 'invoices', [
    'Reads posted invoices for the close workflow. Authentication uses a workload identity.',
    '',
    '```mermaid',
    'sequenceDiagram',
    '  Close->>Billing: read invoices',
    '  Billing-->>Close: invoice batch',
    '```'
  ].join('\n'));

  fillWorkflow(project, 'invoice-close', 'billing', [
    'Finance closes posted invoices at day end. Trigger: scheduled close.',
    '',
    'The operator reads [billing](../../systems/billing.md) through [invoices](../../integrations/billing/invoices/contract.md).'
  ].join('\n'));

  fillMarkdown(project, 'docs/requirements/req-close-sla.md', '# Close invoices within one business day',
    'Posted invoices reach a closed state within one business day.\n\nLinked workflow: [invoice close](../workflows/invoice-close/workflow.md).');
  fillMarkdown(project, 'architecture/spikes/spike-batching.md', '# Can invoice close run in batches',
    'Compare single-invoice close with batched close against the billing ledger.');
  fillMarkdown(project, 'architecture/reviews/rev-close.md', '# Invoice close design review',
    'Review the invoice close RFC against the close SLA.');
  fillMarkdown(project, 'architecture/design/rfc-close-v2.md', '# RFC: Invoice close automation',
    'Propose a batched close that still requires a finance review gate.');
  fillMarkdown(project, 'architecture/adrs/0002-use-ledger.md', '## Context and problem statement',
    'Invoice close needs one system of record. The billing ledger already stores posted invoices.');

  addOpenQuestion(project, 'Q-close', 'Which identity closes invoices unattended?');
  fillCapability(project, 'sync-invoices', {
    name: 'Synchronize invoice batches',
    owner: 'Finance lead',
    workflow: 'invoice-close',
    requirement: 'req-close-sla',
    system: 'billing',
    integration: 'billing-invoices',
    decision: 'ADR-0002'
  });

  writeUserFile(path.join(project, 'docs/workflows/invoice-close/close.mmd'), [
    'flowchart TD',
    '  Start --> ReadInvoices',
    '  ReadInvoices --> CloseBatch',
    ''
  ].join('\n'));
  editUserFile(path.join(project, 'docs/workflows/invoice-close/workflow.md'), text =>
    `${text.trimEnd()}\n\nSee the [close diagram](close.mmd).\n`);

  assertOk(runNpm(project, 'indexes'), 'npm run indexes');
}

export function runAuthoringPipeline(project) {
  const commands = [
    ['indexes', []],
    ['fix', []],
    ['graph', []],
    ['lint-docs', []],
    ['validate-catalog', []],
    ['validate-workspace', []],
    ['workspace:doctor', []],
    ['check:references', []],
    ['check:freshness', []],
    ['check:orphans', []],
    ['check:consistency', []],
    ['check:sources', []],
    ['health', []],
    ['check', []]
  ];
  const results = {};
  for (const [script] of commands) {
    results[script] = assertOk(runNpm(project, script), `npm run ${script}`);
  }
  assert.equal(fs.existsSync(path.join(project, 'reports/health.md')), true);
  assert.equal(fs.existsSync(path.join(project, 'reports/dependencies.mmd')), true);
  return results;
}

export function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(error => error ? reject(error) : resolve(port));
    });
    server.on('error', reject);
  });
}

export async function waitForHttp(url, timeoutMs = 180000, child) {
  const start = Date.now();
  let last = '';
  while (Date.now() - start < timeoutMs) {
    if (child && child.exitCode !== null) {
      throw new Error(`Viewer exited with ${child.exitCode} before ${url} responded`);
    }
    try {
      const response = await fetch(url);
      if (response.ok) return response;
      last = `${response.status} ${response.statusText}`;
    } catch (error) {
      last = error.message;
    }
    await new Promise(resolve => setTimeout(resolve, 400));
  }
  throw new Error(`Timed out waiting for ${url}: ${last}`);
}

export function startViewer(project, port) {
  const invocation = npmInvocation(['run', 'viewer', '--', '--no-open', '--port', String(port), '--host', '127.0.0.1']);
  const child = spawn(invocation.command, invocation.args, {
    cwd: project,
    env: npmEnv(),
    stdio: ['ignore', 'pipe', 'pipe'],
    shell: invocation.shell,
    windowsVerbatimArguments: invocation.shell,
    detached: !isWin
  });
  let log = '';
  child.stdout.on('data', chunk => { log += chunk; });
  child.stderr.on('data', chunk => { log += chunk; });
  return { child, getLog: () => log };
}

function killTree(child, signal) {
  if (!child?.pid) return;
  if (isWin) {
    spawnSync('taskkill', ['/pid', String(child.pid), '/t', '/f'], { stdio: 'ignore' });
    return;
  }
  try { process.kill(-child.pid, signal); } catch { try { child.kill(signal); } catch { /* already gone */ } }
}

export async function stopViewer(child) {
  if (!child) return;
  killTree(child, 'SIGTERM');
  await Promise.race([
    new Promise(resolve => child.once('exit', resolve)),
    new Promise(resolve => setTimeout(resolve, 8000))
  ]);
  if (child.exitCode === null) killTree(child, 'SIGKILL');
  child.stdout?.destroy();
  child.stderr?.destroy();
  child.unref();
}

export function linkViewerModules(project) {
  const source = path.join(repoRoot, 'viewer/node_modules');
  const dest = path.join(project, 'viewer/node_modules');
  if (!fs.existsSync(source) || fs.existsSync(dest)) return false;
  fs.symlinkSync(source, dest, 'junction');
  return true;
}
