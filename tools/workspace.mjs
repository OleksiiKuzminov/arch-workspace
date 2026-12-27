import fs from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import Ajv from 'ajv';
import { parse } from 'yaml';
import { parseTable, reconcileSourceRecords, registry } from './knowledge.mjs';

const assets = '.agents/skills/init-workspace/assets/';
const outputs = ['workspace.yaml', 'PROJECT.md', 'docs/stakeholders.md', 'docs/sources.md',
  'docs/tooling.md', 'docs/plan.md'];
const base = ['AGENTS.md', 'docs/context.md', 'docs/open-questions.md'];
const read = file => fs.readFileSync(file, 'utf8');
const stat = file => fs.lstatSync(file, { throwIfNoEntry: false });

function compileValidator() {
  const ajv = new Ajv({ strict: true, allErrors: true });
  return ajv.compile(JSON.parse(read('workspace.schema.json')));
}

function config(file, validate) {
  let data;
  try { data = parse(read(file), { maxAliasCount: 0 }); }
  catch (error) {
    const line = error.linePos?.[0]?.line;
    throw Error(file + ' cannot be read as plain YAML' + (line ? ', line ' + line : ''));
  }
  if (!validate(data)) {
    const issues = validate.errors.map(e => (e.instancePath || '/') + ' ' + e.message +
      (e.params.additionalProperty ? ': ' + e.params.additionalProperty : ''));
    throw Error(file + ' failed validation\n' + issues.join('\n'));
  }
  const {pending, skipped} = data.onboarding;
  if (pending.some(topic => skipped.includes(topic))) throw Error(file + ' has a topic both pending and skipped');
  const sources = data.sources || [];
  if (new Set(sources.map(source => source.id)).size !== sources.length) {
    throw Error(file + ' contains duplicate source IDs');
  }
  return data;
}

function reconcileSources(ws) {
  const entry = stat('sources.yaml');
  if (!entry) return;
  if (!entry.isFile()) throw Error('Expected a regular file at sources.yaml');
  const sources = registry('.');
  if (!sources.size) return;
  reconcileSourceRecords({
    sources,
    sourceDocText: read('docs/sources.md'),
    ws,
    onIssue: (file, message) => { throw Error(file + ': ' + message); }
  });
}

export function runWorkspace(mode) {
  if (!['init', 'doctor', 'validate'].includes(mode)) throw Error('Use init, doctor or validate.');
  const validate = compileValidator();
  const starter = config(assets + 'workspace.yaml', validate);
  if (!stat('docs')?.isDirectory()) throw Error('Expected a local docs directory');
  for (const file of [...base, ...outputs]) {
    const entry = stat(file);
    if (entry && !entry.isFile()) throw Error('Expected a regular file at ' + file);
  }
  const missingBase = base.filter(file => !stat(file));
  if (missingBase.length) throw Error('Missing starter files: ' + missingBase.join(', '));
  const active = stat('workspace.yaml');
  const data = active ? config('workspace.yaml', validate) : starter;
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
    return true;
  }
  if (mode !== 'init') reconcileSources(data);
  console.log('Project configuration is valid.');
  if (mode === 'doctor') {
    const {pending, skipped} = data.onboarding;
    console.log('Pending topics: ' + (pending.join(', ') || 'none'));
    console.log('Skipped topics: ' + (skipped.join(', ') || 'none'));
    for (const key of ['project.name', 'architect.role', 'ai_tools']) {
      const value = key.split('.').reduce((obj, field) => obj[field], data);
      if (!value?.length) console.log('No recorded value for ' + key);
    }
    for (const file of ['docs/sources.md', 'docs/plan.md']) {
      if (!parseTable(read(file)).length) console.log('No entries in ' + file);
    }
    for (const file of ['.mcp.json', '.codex/config.toml', '.agents/mcp_config.json', '.cursor/mcp.json']) {
      console.log(file + (stat(file)?.isFile() ? ' present' : ' absent'));
    }
    console.log('Client configuration presence does not verify connectivity.');
  }
  return true;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.chdir(fileURLToPath(new URL('../', import.meta.url)));
  try { runWorkspace(process.argv[2]); }
  catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
