import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { parse, stringify } from 'yaml';

export const read = file => fs.readFileSync(file, 'utf8');

// Untracked paths that Git ignores, folders with a slash at the end. They stay out of the checks and indexes.
export function ignored(dir) {
  try {
    const names = execFileSync('git', ['ls-files', '--others', '--ignored', '--exclude-standard', '--directory', '-z'],
      { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 * 1024 * 1024 }).split('\0').filter(Boolean);
    // An outer repository ignores the whole project. That says nothing about the files in it.
    return names.includes('./') ? [] : names.map(name => path.join(dir, name));
  } catch {
    return []; // No Git here, so read everything.
  }
}

export function files(dir) {
  const rootReports = path.resolve('reports');
  const skipped = new Set(ignored(dir).map(name => name.replace(/[\\/]$/, '')));
  const paths = [];
  function walk(current) {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const file = path.join(current, entry.name);
      if (skipped.has(file)) continue;
      if (entry.isDirectory()) {
        if (['.git', 'node_modules'].includes(entry.name)) continue;
        if (entry.name === 'reports' && path.resolve(file) === rootReports) continue;
        walk(file);
      }
      if (entry.isFile()) paths.push(file);
    }
  }
  walk(dir);
  return paths.sort();
}

export function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(value)) return false;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value;
}

export const REF_KINDS = [
  'system',
  'integration',
  'decision',
  'workflow',
  'requirement',
  'capability',
  'spike',
  'review',
  'design'
];

const indexes = {
  system: 'docs/systems/catalog.md',
  integration: 'docs/integrations/README.md',
  workflow: 'docs/workflows/README.md',
  decision: 'architecture/adrs/README.md',
  requirement: 'docs/requirements/README.md',
  spike: 'architecture/spikes/README.md',
  review: 'architecture/reviews/README.md',
  design: 'architecture/design/README.md'
};

function kindOf(file) {
  if (file.endsWith('/README.md') || file === 'docs/systems/catalog.md') return;
  if (/^docs\/systems\/[^/]+\.md$/.test(file)) return 'system';
  if (/^docs\/integrations\/.+\/contract\.md$/.test(file)) return 'integration';
  if (/^docs\/workflows\/[^/]+\/workflow\.md$/.test(file)) return 'workflow';
  if (file.startsWith('architecture/adrs/')) return 'decision';
  if (file.startsWith('architecture/spikes/')) return 'spike';
  if (file.startsWith('architecture/reviews/')) return 'review';
  if (file.startsWith('architecture/design/')) return 'design';
  if (file.startsWith('docs/requirements/')) return 'requirement';
}

// Capabilities have their own list in catalog/schema.json.
const statuses = {
  decision: ['proposed', 'accepted', 'rejected', 'deprecated', 'superseded'],
  document: ['draft', 'reviewed', 'approved', 'rejected', 'superseded', 'retired']
};
export const INACTIVE = ['retired', 'superseded', 'rejected', 'deprecated'];

const idPattern = /^[a-zA-Z0-9][a-zA-Z0-9_-]*$/;
const nonblank = x => typeof x === 'string' && x.trim().length > 0;
const cell = x => x.replaceAll('|', '\\|').replace(/\s+/g, ' ');
const posix = p => p.split(path.sep).join('/');

export function project(root, rawReport, write = false, pending = null) {
  let hadError = false;
  const report = (file, message) => {
    hadError = true;
    rawReport(file, message);
  };
  const staged = pending ?? [];
  const docs = new Map();
  const absolute = file => path.join(root, file);
  const local = file => posix(path.relative(root, file));
  for (const folder of ['docs', 'architecture']) {
    if (!fs.existsSync(absolute(folder))) continue;
    for (const file of files(absolute(folder)).filter(f => f.endsWith('.md'))) {
      const rel = local(file);
      const source = read(file).replaceAll('\r\n', '\n');
      const match = /^---\n([\s\S]*?)\n---\n/.exec(source);
      let meta;
      try { meta = match && parse(match[1], { maxAliasCount: 0 }); } catch { /* Report without echoing input. */ }
      if (!match) {
        report(rel, 'invalid front matter, start the file with id, owner, status and last-reviewed between --- lines');
        continue;
      }
      const wrong = !meta ? ['the YAML syntax'] : ['id', 'owner', 'status'].filter(k => !nonblank(meta[k]) || (k === 'id' && !idPattern.test(meta.id)));
      if (meta && !validDate(meta['last-reviewed'])) wrong.push('last-reviewed (YYYY-MM-DD)');
      if (wrong.length) {
        report(rel, 'invalid front matter, check ' + wrong.join(', '));
        continue;
      }
      if (docs.has(meta.id)) report(rel, 'duplicate document id ' + meta.id + ', also in ' + docs.get(meta.id).rel + '. Give one of them a new id');
      const kind = kindOf(rel);
      const allowed = statuses[kind] || statuses.document;
      if (!allowed.includes(meta.status)) report(rel, 'use a listed status: ' + allowed.join(', '));
      const title = /^#\s+(.+)$/m.exec(source)?.[1] || meta.id;
      if (kind === 'system' && path.basename(rel, '.md') !== meta.id) report(rel, 'system id must match filename');
      if (kind === 'workflow' && rel.split('/')[2] !== meta.id) report(rel, 'workflow id must match folder');
      docs.set(meta.id, { ...meta, kind, rel, title });
    }
  }

  const capabilityIds = new Set();
  if (fs.existsSync(absolute('catalog'))) {
    for (const file of files(absolute('catalog'))) {
      const rel = local(file);
      if (!/^catalog\/[A-Za-z0-9_-]+\.yaml$/.test(rel) || rel === 'catalog/catalog.yaml') continue;
      try {
        const cap = parse(read(file), { maxAliasCount: 0 });
        if (typeof cap?.id === 'string' && idPattern.test(cap.id) && !docs.has(cap.id)) {
          capabilityIds.add(cap.id);
        }
      } catch { /* Reported by validate-catalog / health. */ }
    }
  }

  function refs(file, data) {
    for (const kind of REF_KINDS) {
      const key = kind + '_refs';
      if (!(key in data)) continue;
      if (!Array.isArray(data[key])) { report(file, key + ' must be a list'); continue; }
      for (const id of data[key]) {
        const valid = kind === 'capability' ? capabilityIds.has(id) : docs.get(id)?.kind === kind;
        // Name the ID only when it looks like one. Anything else could be pasted content.
        if (!valid) report(file, 'unresolved ' + key + (idPattern.test(id) ? ' ' + id : ''));
      }
    }
  }
  for (const doc of docs.values()) {
    refs(doc.rel, doc);
    if (doc.kind === 'integration' && (!Array.isArray(doc.system_refs) || !doc.system_refs.includes(doc.rel.split('/')[2]))) {
      report(doc.rel, 'contract must reference its parent system');
    }
    if (doc.kind === 'workflow' && !Array.isArray(doc.system_refs)) report(doc.rel, 'declare system_refs');
  }

  function sync(rel, content) {
    const file = absolute(rel);
    const entry = fs.lstatSync(file, { throwIfNoEntry: false });
    if (entry?.isSymbolicLink()) {
      report(rel, 'refusing to use a linked index path');
      return;
    }
    if (entry && read(file).replaceAll('\r\n','\n') === content) return;
    if (write) staged.push([file, content]);
    else report(rel, 'stale index, run npm run indexes');
  }

  for (const [kind, rel] of Object.entries(indexes)) {
    if (!fs.existsSync(absolute(rel))) {
      if (root === '.' || [...docs.values()].some(d => d.kind === kind)) report(rel, 'missing index');
      continue;
    }
    const source = read(absolute(rel)).replaceAll('\r\n','\n');
    const marker = /<!-- generated:start -->[\s\S]*?<!-- generated:end -->/;
    if (!marker.test(source)) { report(rel, 'missing index markers'); continue; }
    const rows = ['<!-- generated:start -->', '| ID | Title | Owner | Status | Last reviewed |', '| --- | --- | --- | --- | --- |'];
    for (const d of [...docs.values()].filter(d => d.kind === kind).sort((a,b) => a.id < b.id ? -1 : 1)) {
      const link = path.posix.relative(path.posix.dirname(rel), d.rel).split('/').map(encodeURIComponent).join('/');
      rows.push('| [' + d.id + '](' + link + ') | ' + [d.title, d.owner, d.status, d['last-reviewed']].map(cell).join(' | ') + ' |');
    }
    rows.push('<!-- generated:end -->');
    sync(rel, source.replace(marker, () => rows.join('\n')));
  }
  if (write && !pending && !hadError) {
    for (const [file, content] of staged) fs.writeFileSync(file, content);
  }
  return { refs, docs, sync, local, absolute };
}

export function catalogIndex(entries) {
  return '# Generated by npm run indexes. Edit the capability files.\n' +
    stringify({ entries: entries.map(({id, name, status}) => ({id, name, status})) });
}

export function roots() {
  const roots = ['.'];
  if (fs.existsSync('examples')) {
    for (const entry of fs.readdirSync('examples', { withFileTypes: true })) {
      const dir = path.join('examples', entry.name);
      if (entry.isDirectory() && fs.existsSync(path.join(dir, 'catalog'))) roots.push(dir);
    }
  }
  return roots;
}
