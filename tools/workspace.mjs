import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import Ajv from 'ajv';
import { parse } from 'yaml';

process.chdir(fileURLToPath(new URL('../', import.meta.url)));
const mode = process.argv[2];
if (!['init', 'doctor', 'validate'].includes(mode)) {
  console.error('Use init, doctor or validate.');
  process.exit(1);
}

const assets = '.agents/skills/init-workspace/assets/';
const outputs = ['workspace.yaml', 'PROJECT.md', 'docs/stakeholders.md', 'docs/sources.md',
  'docs/tooling.md', 'docs/plan.md'];
const base = ['AGENTS.md', 'docs/context.md', 'docs/open-questions.md'];
const read = file => fs.readFileSync(file, 'utf8');
const stat = file => fs.lstatSync(file, { throwIfNoEntry: false });
const ajv = new Ajv({ strict: true, allErrors: true });
const validate = ajv.compile(JSON.parse(read('workspace.schema.json')));

function config(file) {
  let data;
  try { data = parse(read(file), { maxAliasCount: 0 }); }
  catch { throw Error(file + ' cannot be read as plain YAML'); }
  if (!validate(data)) {
    const issues = validate.errors.map(e => (e.instancePath || '/') + ' ' + e.message);
    throw Error(file + ' failed validation\n' + issues.join('\n'));
  }
  const {pending, skipped} = data.onboarding;
  if (pending.some(topic => skipped.includes(topic))) throw Error(file + ' has a topic both pending and skipped');
  if (new Set(data.sources.map(source => source.id)).size !== data.sources.length) {
    throw Error(file + ' contains duplicate source IDs');
  }
  return data;
}

const cleanCell = s => (s ?? '').trim().replace(/^`([\s\S]*)`$/, '$1').trim();
function sameRevision(raw, expected) {
  const c = cleanCell(raw);
  if (!c) return false;
  if (c === expected) return true;
  if (((c.startsWith('"') && c.endsWith('"')) || (c.startsWith("'") && c.endsWith("'"))) && c.slice(1, -1) === expected) {
    return true;
  }
  return false;
}

function reconcileSources(ws) {
  const entry = stat('sources.yaml');
  if (!entry) return;
  if (!entry.isFile()) throw Error('Expected a regular file at sources.yaml');
  let reg;
  try { reg = parse(read('sources.yaml'), { maxAliasCount: 0 }); }
  catch { throw Error('sources.yaml cannot be read as plain YAML'); }
  if (!reg || typeof reg !== 'object' || !Array.isArray(reg.sources)) throw Error('sources.yaml failed validation');
  if (!reg.sources.length) return;
  const rows = read('docs/sources.md')
    .split(/\r?\n/)
    .filter(line => line.startsWith('|'))
    .slice(2)
    .map(row => row.split('|').slice(1, -1).map(s => s.trim()));
  const byId = new Map(rows.map(row => [cleanCell(row[0]), row]));
  for (const s of reg.sources) {
    if (!s || typeof s.id !== 'string' || typeof s.revision !== 'string') throw Error('sources.yaml failed validation');
    if (!ws.sources.some(x => x.id === s.id && x.provider.toLowerCase() === String(s.provider).toLowerCase())) {
      throw Error('Reconcile source ID and provider with workspace.yaml for ' + s.id);
    }
    const row = byId.get(s.id);
    if (!row || !sameRevision(row[3], s.revision)) {
      throw Error('docs/sources.md must match monitored revision in sources.yaml for ' + s.id);
    }
  }
}

function run() {
  const starter = config(assets + 'workspace.yaml');
  if (!stat('docs')?.isDirectory()) throw Error('Expected a local docs directory');
  for (const file of [...base, ...outputs]) {
    const entry = stat(file);
    if (entry && !entry.isFile()) throw Error('Expected a regular file at ' + file);
  }
  const missingBase = base.filter(file => !stat(file));
  if (missingBase.length) throw Error('Missing starter files: ' + missingBase.join(', '));
  const active = stat('workspace.yaml');
  const data = active ? config('workspace.yaml') : starter;
  const missing = outputs.filter(file => !stat(file));
  if (mode === 'init') {
    const today = new Date().toISOString().slice(0, 10);
    const plan = missing.map(file => {
      const template = assets + file + (file === 'workspace.yaml' ? '' : '.in');
      return [file, read(template).replaceAll('{{date}}', today)];
    });
    for (const [file, content] of plan) {
      fs.writeFileSync(file, content, { flag: 'wx' });
      console.log('Created ' + file);
    }
    if (!plan.length) console.log('No missing files. Existing content preserved.');
  } else if (active && missing.length) {
    throw Error('Missing project files: ' + missing.join(', ') + '. Run npm run workspace:init to restore missing templates.');
  } else if (!active) {
    console.log('Starter is uninitialized. Use init-workspace in a project copy.');
    if (mode === 'doctor') console.log('Missing project files: ' + missing.join(', '));
    return;
  }
  if (mode !== 'init') reconcileSources(data);
  console.log('Project configuration is valid.');
  if (mode === 'doctor') {
    const {pending, skipped} = data.onboarding;
    console.log('Pending topics: ' + (pending.join(', ') || 'none'));
    console.log('Skipped topics: ' + (skipped.join(', ') || 'none'));
    for (const key of ['project.name', 'architect.role', 'sources', 'ai_tools', 'priorities']) {
      const value = key.split('.').reduce((obj, field) => obj[field], data);
      if (!value?.length) console.log('No recorded value for ' + key);
    }
    for (const file of ['.codex/config.toml', '.agents/mcp_config.json', '.cursor/mcp.json']) {
      console.log(file + (stat(file)?.isFile() ? ' present' : ' absent'));
    }
    console.log('Client configuration presence does not verify connectivity.');
  }
}

try { run(); }
catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
