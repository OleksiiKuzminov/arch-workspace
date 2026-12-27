#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import Ajv from 'ajv';
import { parse } from 'yaml';
import { read, files, validDate, project, catalogIndex, roots } from './project.mjs';
import { overview } from './overview.mjs';

const placeholder = /<[^>]+>|\b(?:unassigned|unnamed capability|replace-me|TBD|TODO)\b/i;
function hasValue(value, pattern) {
  if (typeof value === 'string') return pattern.test(value.trim());
  return value !== null && typeof value === 'object' &&
    Object.values(value).some(item => hasValue(item, pattern));
}

function planClaudeSkills(write, onError) {
  const actions = [];
  const agentsSkillsDir = path.join('.agents', 'skills');
  const claudeSkillsDir = path.join('.claude', 'skills');

  for (const dir of ['.claude', claudeSkillsDir]) {
    const st = fs.lstatSync(dir, { throwIfNoEntry: false });
    if (st && (st.isSymbolicLink() || !st.isDirectory())) {
      onError(dir.replaceAll('\\', '/'), 'refusing to use a linked or non-directory .claude path');
      return actions;
    }
  }

  const canonical = fs.existsSync(agentsSkillsDir)
    ? fs
        .readdirSync(agentsSkillsDir, { withFileTypes: true })
        .filter(e => e.isDirectory() && fs.existsSync(path.join(agentsSkillsDir, e.name, 'SKILL.md')))
        .map(e => e.name)
        .sort()
    : [];
  const canonicalSet = new Set(canonical);

  if (fs.existsSync(claudeSkillsDir)) {
    for (const entry of fs.readdirSync(claudeSkillsDir, { withFileTypes: true })) {
      if (canonicalSet.has(entry.name) || !entry.isSymbolicLink()) continue;
      const entryPath = path.join(claudeSkillsDir, entry.name);
      const rawTarget = fs.readlinkSync(entryPath);
      if (rawTarget.replaceAll('\\', '/').includes('.agents/skills/') && !fs.existsSync(path.join(entryPath, 'SKILL.md'))) {
        if (write) actions.push(() => fs.rmSync(entryPath, { recursive: true, force: true }));
        else onError(path.posix.join('.claude/skills', entry.name), 'stale Claude Code skill link, run npm run indexes');
      }
    }
  }

  for (const name of canonical) {
    const expectedSkill = fs.realpathSync(path.join(agentsSkillsDir, name, 'SKILL.md'));
    const linkPath = path.join(claudeSkillsDir, name);
    const relDisplay = path.posix.join('.claude/skills', name);
    let matches = false;
    try {
      matches = fs.realpathSync(path.join(linkPath, 'SKILL.md')) === expectedSkill;
    } catch {
      matches = false;
    }
    if (matches) continue;
    if (!write) {
      onError(relDisplay, 'missing or out-of-sync Claude Code skill link, run npm run indexes');
      continue;
    }
    const relTarget = path.posix.relative('.claude/skills', path.posix.join('.agents/skills', name));
    const existing = fs.lstatSync(linkPath, { throwIfNoEntry: false });
    const isGitStub = existing?.isFile() && read(linkPath).trim() === relTarget;
    if (existing && !existing.isSymbolicLink() && !isGitStub) {
      onError(relDisplay, 'refusing to overwrite non-symlink path in .claude/skills');
      continue;
    }
    actions.push(() => {
      if (fs.lstatSync(linkPath, { throwIfNoEntry: false })) fs.unlinkSync(linkPath);
      fs.mkdirSync(claudeSkillsDir, { recursive: true });
      try {
        fs.symlinkSync(relTarget, linkPath, 'dir');
      } catch (err) {
        if (process.platform === 'win32' && err?.code === 'EPERM') {
          fs.symlinkSync(path.resolve(agentsSkillsDir, name), linkPath, 'junction');
        } else {
          throw err;
        }
      }
    });
  }
  return actions;
}

// Git on Windows often checks links out as plain text files. A new project starts with working ones.
export function linkSkills() {
  const actions = planClaudeSkills(true, (file, message) => { throw Error(file + ': ' + message); });
  for (const act of actions) act();
}

export function validateCatalog({ write = false, log = line => console.error(line) } = {}) {
  const ajv = new Ajv({ allErrors: true, strict: true });
  ajv.addFormat('date', validDate);
  const validate = ajv.compile(JSON.parse(read('catalog/schema.json')));
  const pendingWrites = [];
  let failed = false;
  const skillActions = planClaudeSkills(write, (file, message) => {
    failed = true;
    log(file + ': ' + message);
  });

  for (const root of roots()) {
    function report(file, message) {
      failed = true;
      log(path.join(root, file).replaceAll('\\', '/') + ': ' + message);
    }
    const { docs, refs, sync, local, absolute } = project(root, report, write, pendingWrites);
    const entries = [];
    let invalid = false;
    for (const file of files(absolute('catalog'))) {
      const rel = local(file);
      if (!/\.ya?ml$/i.test(file) || rel === 'catalog/catalog.yaml') continue;
      if (!/^catalog\/[A-Za-z0-9_-]+\.yaml$/.test(rel)) {
        report(rel, 'use catalog/<id>.yaml'); invalid = true; continue;
      }
      let data;
      try { data = parse(read(file), { maxAliasCount: 0 }); }
      catch { report(rel, 'invalid YAML'); invalid = true; continue; }
      if (!validate(data)) {
        for (const err of validate.errors) report(rel, (err.instancePath || '/') + ' ' + err.message);
        invalid = true; continue;
      }
      if (data.id !== path.basename(file, '.yaml') || data.id === 'replace-me') {
        report(rel, 'use a unique id matching the filename'); invalid = true; continue;
      }
      refs(rel, data);
      for (const call of data.external_calls) {
        if (!data.system_refs.includes(call.system)) report(rel, 'external call missing from system_refs');
      }
      for (const id of data.integration_refs) {
        const systems = docs.get(id)?.system_refs;
        if (!Array.isArray(systems)) continue;
        for (const system of systems) {
          if (!data.system_refs.includes(system)) report(rel, 'integration system missing from system_refs');
        }
      }
      if (['approved', 'reviewed'].includes(data.status) && hasValue(data, placeholder)) {
        report(rel, 'replace unresolved placeholders before review');
      }
      if (data.automation.readiness.endsWith('-ready')) {
        if (hasValue(data, /^(?:unknown|n\/a|pending)$/i)) report(rel, 'resolve unknowns before automation');
        if (!/^[a-f0-9]{40}$|^sha256:[a-f0-9]{64}$/.test(data.implementation.revision)) {
          report(rel, 'pin a full commit or artifact digest');
        }
        if (/\b(?:manual|human|none|interactive|unimplemented|runbook|prose)\b/i.test(data.implementation.type)) {
          report(rel, 'ready capabilities require a non-manual implementation type');
        }
        if (/\b(?:personal|interactive|human|user|individual|browser|delegated)\b/i.test(data.execution.identity_type)) {
          report(rel, 'ready capabilities require a non-interactive workload identity');
        }
        if (data.external_calls.some(call => /\b(?:interactive|personal|manual|human|browser|prompt|passkey)\b|\buser[\s_-]+session\b/i.test(call.auth))) {
          report(rel, 'ready capabilities require non-interactive authentication');
        }
      }
      entries.push(data);
    }
    if (!invalid) sync('catalog/catalog.yaml', catalogIndex(entries));
    const summary = overview(root, docs);
    if (summary !== null) sync('README.md', summary);
    console.log(root.replaceAll('\\', '/') + ' — ' + docs.size + ' documents, ' + entries.length + ' capabilities');
  }
  if (!failed && write) {
    for (const [file, content] of pendingWrites) fs.writeFileSync(file, content);
    for (const act of skillActions) act();
  }
  return !failed;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.chdir(fileURLToPath(new URL('../', import.meta.url)));
  if (!validateCatalog({ write: process.argv.includes('--write') })) process.exitCode = 1;
}
