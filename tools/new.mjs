import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { parse, stringify } from 'yaml';
import { files, read } from './project.mjs';
import { validateCatalog } from './validate-catalog.mjs';

const ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9_-]*$/;
const RESERVED = new Set(['README', 'catalog', 'replace-me']);

const KINDS = ['system', 'integration', 'workflow', 'adr', 'requirement', 'spike', 'review', 'rfc', 'capability'];
const USAGE = `Create a record from its template: npm run new -- <kind> <id> [--title "<title>"] [--owner "<role>"]

Kinds: ${KINDS.join(', ')}

  npm run new -- system crm --title "Customer database" --owner "Sales operations lead"
  npm run new -- integration orders --system crm
  npm run new -- workflow refund-request`;

function slug(text) {
  return String(text ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

function humanize(slug) {
  const words = slug.replace(/[-_]+/g, ' ').trim();
  return words ? words[0].toUpperCase() + words.slice(1) : slug;
}

function yamlScalar(value) {
  return stringify(value, { lineWidth: 0 }).trim();
}

function existingIds() {
  const ids = new Set();
  for (const folder of ['docs', 'architecture']) {
    if (!fs.existsSync(folder)) continue;
    for (const file of files(folder).filter(f => f.endsWith('.md'))) {
      const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/.exec(read(file));
      if (!m) continue;
      try {
        const meta = parse(m[1], { maxAliasCount: 0 });
        if (typeof meta?.id === 'string') ids.add(meta.id);
      } catch { /* Handled by lint-docs. */ }
    }
  }
  if (fs.existsSync('catalog')) {
    for (const file of files('catalog').filter(f => f.endsWith('.yaml') && path.basename(f) !== 'catalog.yaml')) {
      try {
        const cap = parse(read(file), { maxAliasCount: 0 });
        if (typeof cap?.id === 'string') ids.add(cap.id);
      } catch { /* Handled by validate-catalog. */ }
    }
  }
  return ids;
}

function nextAdrNumber(ids) {
  let max = 0;
  if (fs.existsSync('architecture/adrs')) {
    for (const entry of fs.readdirSync('architecture/adrs')) {
      const m = /^(\d{4})-/.exec(entry);
      if (m) max = Math.max(max, Number(m[1]));
    }
  }
  for (const id of ids) {
    const m = /^ADR-(\d+)$/i.exec(id);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return String(max + 1).padStart(4, '0');
}

function ensureSafeDir(targetFile) {
  const parts = path.dirname(targetFile).split(path.sep).filter(Boolean);
  let cur = '';
  for (const part of parts) {
    cur = cur ? path.join(cur, part) : part;
    const st = fs.lstatSync(cur, { throwIfNoEntry: false });
    if (st) {
      if (st.isSymbolicLink() || !st.isDirectory()) throw Error('Refusing to write through a linked or non-directory path');
    } else {
      fs.mkdirSync(cur);
    }
  }
  if (fs.lstatSync(targetFile, { throwIfNoEntry: false })) {
    throw Error('Target file already exists: ' + targetFile);
  }
}

export function scaffold({
  kind,
  id,
  system,
  owner = 'unassigned',
  title,
  today = new Date().toISOString().slice(0, 10),
  updateIndexes = true
}) {
  const normalizedKind = kind === 'decision' ? 'adr' : kind === 'design' ? 'rfc' : kind;
  if (!KINDS.includes(normalizedKind)) {
    throw Error('Choose a valid kind: ' + KINDS.join(', '));
  }
  if (!id || !ID_RE.test(id) || RESERVED.has(id)) {
    const hint = slug(id);
    throw Error('Use letters, numbers, hyphens and underscores for the id' +
      (hint && !RESERVED.has(hint) ? ', for example ' + hint : '') + '. Put the readable name in --title');
  }
  if (typeof owner !== 'string' || !owner.trim() || /[\r\n]/.test(owner)) {
    throw Error('Supply a valid single-line owner role');
  }
  const ids = existingIds();
  const label = title?.trim() || humanize(id);
  if (/[\r\n]/.test(label)) throw Error('Supply a single-line title');

  let outFile;
  let content;
  let recordId = id;

  if (normalizedKind === 'system') {
    outFile = path.join('docs/systems', id + '.md');
    content = read('templates/system-card.md')
      .replace('id: <system-id>', () => 'id: ' + id)
      .replace('owner: unassigned', () => 'owner: ' + yamlScalar(owner))
      .replace('last-reviewed: YYYY-MM-DD', () => 'last-reviewed: ' + today)
      .replace('# <System id>: <System name>', () => `# ${id}: ${label}`);
  } else if (normalizedKind === 'integration') {
    const parentSystem = system || id;
    if (!ID_RE.test(parentSystem) || !fs.existsSync(path.join('docs/systems', parentSystem + '.md'))) {
      const name = ID_RE.test(parentSystem) ? parentSystem : '<system>';
      throw Error('No system card called ' + name + '. Create it first: npm run new -- system ' + name +
        (system ? '' : '\nIf the system exists under another id, name it: npm run new -- integration ' + id + ' --system <system>'));
    }
    if (system && id !== system) {
      recordId = id.startsWith(system + '-') ? id : `${system}-${id}`;
      outFile = path.join('docs/integrations', system, id, 'contract.md');
    } else {
      recordId = `${parentSystem}-contract`;
      outFile = path.join('docs/integrations', parentSystem, 'contract.md');
    }
    content = read('templates/integration-spec.md')
      .replace('id: <system-id>-<api-id>', () => 'id: ' + recordId)
      .replace('system_refs: [<system-id>]', () => `system_refs: [${parentSystem}]`)
      .replace('owner: unassigned', () => 'owner: ' + yamlScalar(owner))
      .replace('last-reviewed: YYYY-MM-DD', () => 'last-reviewed: ' + today)
      .replace('# Integration: <this project> <-> <System id>', () => `# Integration: ${label} (${parentSystem})`);
  } else if (normalizedKind === 'workflow') {
    outFile = path.join('docs/workflows', id, 'workflow.md');
    content = read('templates/workflow.md')
      .replace('id: <workflow-id>', () => 'id: ' + id)
      .replace('owner: unassigned', () => 'owner: ' + yamlScalar(owner))
      .replace('last-reviewed: YYYY-MM-DD', () => 'last-reviewed: ' + today)
      .replace('# <Workflow name>', () => '# ' + label);
  } else if (normalizedKind === 'adr') {
    const num = nextAdrNumber(ids);
    recordId = 'ADR-' + num;
    outFile = path.join('architecture/adrs', `${num}-${id.toLowerCase()}.md`);
    content = read('templates/adr.md')
      .replaceAll('ADR-NNNN', () => recordId)
      .replace('owner: unassigned', () => 'owner: ' + yamlScalar(owner))
      .replace('last-reviewed: YYYY-MM-DD', () => 'last-reviewed: ' + today)
      .replace('date: YYYY-MM-DD', () => 'date: ' + today)
      .replace('<short decision title>', () => label);
  } else if (normalizedKind === 'requirement') {
    outFile = path.join('docs/requirements', id + '.md');
    content = read('templates/requirement.md')
      .replace('id: <requirement-id>', () => 'id: ' + id)
      .replace('owner: unassigned', () => 'owner: ' + yamlScalar(owner))
      .replace('last-reviewed: YYYY-MM-DD', () => 'last-reviewed: ' + today)
      .replace('# <Observable outcome>', () => '# ' + label);
  } else if (normalizedKind === 'spike') {
    outFile = path.join('architecture/spikes', id + '.md');
    content = read('templates/spike.md')
      .replace('id: <spike-id>', () => 'id: ' + id)
      .replace('owner: unassigned', () => 'owner: ' + yamlScalar(owner))
      .replace('last-reviewed: YYYY-MM-DD', () => 'last-reviewed: ' + today)
      .replace('# <Question to resolve>', () => '# ' + label);
  } else if (normalizedKind === 'review') {
    outFile = path.join('architecture/reviews', id + '.md');
    content = read('templates/review.md')
      .replace('id: <review-id>', () => 'id: ' + id)
      .replace('owner: unassigned', () => 'owner: ' + yamlScalar(owner))
      .replace('last-reviewed: YYYY-MM-DD', () => 'last-reviewed: ' + today)
      .replace('# <Review subject and revision>', () => '# ' + label);
  } else if (normalizedKind === 'rfc') {
    outFile = path.join('architecture/design', id + '.md');
    content = read('templates/rfc.md')
      .replace('id: <rfc-id>', () => 'id: ' + id)
      .replace('owner: unassigned', () => 'owner: ' + yamlScalar(owner))
      .replace('last-reviewed: YYYY-MM-DD', () => 'last-reviewed: ' + today)
      .replace('# RFC: <title>', () => '# RFC: ' + label);
  } else if (normalizedKind === 'capability') {
    outFile = path.join('catalog', id + '.yaml');
    content = read('templates/catalog-entry.yaml')
      .replace('id: replace-me', () => 'id: ' + id)
      .replace('name: Unnamed capability', () => 'name: ' + yamlScalar(label))
      .replace('owner: unassigned', () => 'owner: ' + yamlScalar(owner))
      .replace('last-reviewed: null', () => 'last-reviewed: ' + today);
  }

  if (ids.has(recordId)) {
    throw Error('Duplicate record identifier already exists: ' + recordId);
  }

  ensureSafeDir(outFile);
  fs.writeFileSync(outFile, content, { flag: 'wx' });
  if (updateIndexes && !validateCatalog({ write: true })) {
    fs.rmSync(outFile, { force: true });
    throw Error('Validation failed after scaffolding ' + outFile);
  }
  return { id: recordId, file: outFile.split(path.sep).join('/') };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.chdir(fileURLToPath(new URL('../', import.meta.url)));
  try {
    const { values, positionals } = parseArgs({
      allowPositionals: true,
      options: {
        owner: { type: 'string' },
        title: { type: 'string' },
        system: { type: 'string' },
        help: { type: 'boolean', short: 'h' }
      }
    });
    const [kind, id, ...rest] = positionals;
    const { help, ...options } = values;
    if (help || !kind) console.log(USAGE);
    else {
      if (rest.length) throw Error('Supply one id. Quote a title or role that contains spaces');
      const created = scaffold({ kind, id, ...options });
      console.log(`Created ${created.file} (${created.id})`);
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
