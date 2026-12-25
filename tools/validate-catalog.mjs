#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import Ajv from 'ajv';
import { parse } from 'yaml';
import { read, files, validDate, project, catalogIndex, roots } from './project.mjs';

const placeholder = /<[^>]+>|\b(?:unassigned|unnamed capability|replace-me|TBD|TODO)\b/i;
function hasValue(value, pattern) {
  if (typeof value === 'string') return pattern.test(value.trim());
  return value !== null && typeof value === 'object' &&
    Object.values(value).some(item => hasValue(item, pattern));
}

export function validateCatalog({ write = false } = {}) {
  const ajv = new Ajv({ allErrors: true, strict: true });
  ajv.addFormat('date', validDate);
  const validate = ajv.compile(JSON.parse(read('catalog/schema.json')));
  const pendingWrites = [];
  let failed = false;

  for (const root of roots()) {
    function report(file, message) {
      failed = true;
      console.error(path.join(root, file) + ': ' + message);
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
    console.log(root + ' — ' + docs.size + ' documents, ' + entries.length + ' capabilities');
  }
  if (!failed && write) {
    for (const [file, content] of pendingWrites) fs.writeFileSync(file, content);
  }
  return !failed;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.chdir(fileURLToPath(new URL('../', import.meta.url)));
  if (!validateCatalog({ write: process.argv.includes('--write') })) process.exitCode = 1;
}
