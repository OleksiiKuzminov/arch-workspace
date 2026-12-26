import { cleanCell, knowledge, parseTable } from './knowledge.mjs';
import fs from 'node:fs';
import path from 'node:path';
import MarkdownIt from 'markdown-it';
import { parse } from 'yaml';
import { closed, listed, STATUSES } from './overview.mjs';
import { files, INACTIVE, project, read, REF_KINDS, validDate } from './project.mjs';

const markdown = new MarkdownIt();
const id = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;
const kinds = REF_KINDS;
const day = 86400000;
export const slash = file => file.split(path.sep).join('/');

export function affected(edges, changed) {
  const seen = new Set(changed);
  const reverse = new Map();
  for (const [from,to] of edges) {
    if (!reverse.has(to)) reverse.set(to, []);
    reverse.get(to).push(from);
  }
  for (const item of seen) for (const next of reverse.get(item) || []) seen.add(next);
  return [...seen].sort();
}

// Find questions written as "Open question:" outside code. Those that point to the register are tracked there.
function untracked(tokens, offset) {
  const found = [];
  let start = 0;
  for (const token of tokens) {
    if (token.map) start = token.map[0];
    let line = start + offset + 1, current;
    for (const child of token.children || []) {
      if (['softbreak','hardbreak'].includes(child.type)) line++;
      const text = child.type === 'text' ? child.content.split(/(?=open question:)/i) : [child.attrGet('href') || child.content];
      for (const part of text) {
        if (child.type === 'text' && /^open question:/i.test(part)) found.push(current = {line, tracked:false});
        if (current && registered(part)) current.tracked = true;
      }
    }
  }
  return found.filter(q => !q.tracked).map(q => q.line);
}
const registered = text => /open-questions\.md/.test(text);

// Find what a template asks to replace, such as <Workflow name>, outside code. HTML tags and addresses are not placeholders.
const leftover = /<(?!details )[A-Za-z][\w-]*(?: [\w-]+)+>|<(?:title|option|justification|workflow-id)>|\b(?:TBD|TODO|replace-me)\b|Example only: replace/;
function unfilled(tokens, offset) {
  const found = new Set();
  let start = 0;
  for (const token of tokens) {
    if (token.map) start = token.map[0];
    let line = start + offset + 1;
    for (const child of token.children || []) {
      if (['softbreak','hardbreak'].includes(child.type)) line++;
      if (child.type === 'text' && leftover.test(child.content)) found.add(line);
    }
  }
  return [...found];
}

// The scaffolder fills in the ID, title, owner and dates. A record with nothing else is still its template.
const templates = {system:'system-card.md', integration:'integration-spec.md', workflow:'workflow.md', decision:'adr.md',
  requirement:'requirement.md', spike:'spike.md', review:'review.md', design:'rfc.md'};
function prose(text) {
  return text.replaceAll('\r\n','\n').replace(/^---\n[\s\S]*?\n---\n/,'').replace(/^# .*$/m,'').trim();
}
function untouched(root, n) {
  const template = path.join(root,'templates',n.kind === 'capability' ? 'catalog-entry.yaml' : templates[n.kind] || '');
  if (!n.kind || !fs.statSync(template,{throwIfNoEntry:false})?.isFile()) return false;
  if (n.kind !== 'capability') return prose(read(path.join(root,n.rel))) === prose(read(template));
  const facts = file => JSON.stringify({...parse(read(file)), id:0, name:0, owner:0, status:0, 'last-reviewed':0});
  return facts(path.join(root,n.rel)) === facts(template);
}

export function inspect(root, today = new Date().toISOString().slice(0,10)) {
  const findings = [], edges = [], nodes = new Map();
  function note(category, file, message, severity = 'warning', owner = 'unassigned') {
    findings.push({category, file:slash(path.join(root,file)), owner, severity, message});
  }
  const { docs, absolute, local } = project(root, (file, msg) => note('references',file,msg,'error'));
  for (const d of docs.values()) {
    if (d.rel.endsWith('/README.md') || d.rel === 'docs/systems/catalog.md') continue;
    nodes.set(d.id, d);
  }
  for (const file of files(absolute('catalog'))) {
    if (!file.endsWith('.yaml') || path.basename(file) === 'catalog.yaml') continue;
    let c;
    try { c = parse(read(file), {maxAliasCount:0}); } catch {}
    if (typeof c?.id !== 'string' || !id.test(c.id) || nodes.has(c.id)) {
      note('references',local(file),'Invalid or duplicate capability ID','error');
      continue;
    }
    nodes.set(c.id, {...c, kind:'capability', rel:local(file)});
  }
  for (const folder of ['docs', 'architecture']) {
    if (!fs.existsSync(absolute(folder))) continue;
    for (const file of files(absolute(folder)).filter(f => f.endsWith('.mmd'))) {
      const rel = local(file);
      const diagId = 'diagram:' + rel;
      nodes.set(diagId, { id: diagId, kind: 'diagram', rel });
    }
  }
  // The starter's own pages do not age in a project. Their review clock starts once the project takes ownership.
  const inherited = n => fs.existsSync(absolute('.workspace-base.json')) && n.owner === 'Workspace maintainers';
  const byFile = new Map([...nodes.values()].map(n => [n.rel, n.id]));
  const links = new Map();
  const empty = new Set();
  function connect(from,to) {
    if (from !== to) links.set(from + ':' + to, [from,to]);
  }
  for (const n of nodes.values()) {
    if (n.kind === 'diagram') {
      const candidates = new Set([
        n.rel.replace(/\.mmd$/, '.md'),
        path.posix.join(path.posix.dirname(n.rel), 'contract.md'),
        path.posix.join(path.posix.dirname(n.rel), 'workflow.md')
      ]);
      for (const candidate of candidates) {
        if (byFile.has(candidate)) connect(byFile.get(candidate), n.id);
      }
      continue;
    }
    const report = (category, msg, severity) => note(category,n.rel,msg,severity,n.owner);
    if (untouched(root,n)) {
      empty.add(n.id);
      report('template','Still an empty template. Fill it in or delete it');
    }
    const interval = n['review-interval-days'] ?? 90;
    const date = n['last-reviewed'];
    if (!Number.isSafeInteger(interval) || interval < 1) {
      report('freshness','Use a positive integer review interval','error');
    } else if (n.status !== 'retired' && !inherited(n)) {
      if (!validDate(date)) report('freshness','Review date missing or invalid');
      else {
        const age = Math.round((Date.parse(today) - Date.parse(date))/day);
        if (age < 0) report('freshness','Review date is in the future');
        if (age >= interval) report('freshness','Owner review due after ' + interval + ' days');
        n.due = new Date(Date.parse(date) + interval*day).toISOString().slice(0,10);
      }
    }
    if (n.kind === 'decision' && n.status === 'proposed' && !empty.has(n.id)) report('decisions','Decision awaiting owner review','info');
    if (n.kind && n.owner === 'unassigned' && !empty.has(n.id)) report('ownership','Assign an accountable role');
    for (const type of kinds) {
      const field = type + '_refs';
      if (!(field in n)) continue;
      if (!Array.isArray(n[field])) {
        if (n.kind === 'capability') report('references','Expected a list for ' + field,'error');
        continue;
      }
      for (const target of n[field]) {
        const ref = nodes.get(target);
        if (ref?.kind !== type) {
          if (n.kind === 'capability') report('references','Missing or wrong type for ' + field,'error');
          continue;
        }
        connect(n.id,target);
        if (n.status !== 'retired' && INACTIVE.includes(ref.status)) {
          report('consistency','Review dependency on inactive ' + target);
        }
      }
    }
    // Report where a question is, never its text.
    const ask = (count, where = '') => {
      if (count && !INACTIVE.includes(n.status)) {
        report('questions','Answer or register ' + count + ' open question' + (count > 1 ? 's' : '') + where,'info');
      }
    };
    if (n.kind === 'capability' && Array.isArray(n.open_questions)) {
      ask(n.open_questions.filter(q => !registered(String(q))).length);
    }
    if (!n.rel.endsWith('.md')) continue;
    const source = read(absolute(n.rel));
    const header = /^---\r?\n[\s\S]*?\r?\n---\r?\n/.exec(source)?.[0] || '';
    const tokens = markdown.parse(source.slice(header.length),{});
    if (n.rel !== 'docs/open-questions.md') {
      const lines = untracked(tokens,header.split('\n').length - 1);
      ask(lines.length,', line' + (lines.length > 1 ? 's ' : ' ') + lines.join(', '));
    }
    if (['accepted','approved'].includes(n.status)) {
      const lines = unfilled(tokens,header.split('\n').length - 1);
      if (lines.length) {
        report('template','Marked ' + n.status + ', but template text or a placeholder is left on line' + (lines.length > 1 ? 's ' : ' ') + lines.join(', '));
      }
    }
    for (const token of tokens) {
      for (const child of token.children || []) {
        const href = child.attrGet('href') || child.attrGet('src');
        if (!href || /^(https?:|#|mailto:)/i.test(href)) continue;
        try {
          const rel = path.posix.join(path.posix.dirname(n.rel),decodeURIComponent(href.split(/[?#]/)[0]));
          if (byFile.has(rel)) connect(n.id, byFile.get(rel));
        } catch { report('references','Invalid link encoding','error'); }
      }
    }
  }
  edges.push(...links.values());
  const connected = new Set(edges.flat());
  for (const n of nodes.values()) {
    if ((n.kind || n.rel.startsWith('architecture/design/')) && !connected.has(n.id) && !empty.has(n.id) && n.status !== 'retired') {
      note('orphans',n.rel,'No dependency or incoming link outside generated indexes','warning',n.owner);
    }
  }

  // Read IDs only. Never copy free text from questions or source records into diagnostics.
  const table = file => (fs.existsSync(absolute(file)) ? parseTable(read(absolute(file))) : []);
  for (const row of table('docs/open-questions.md')) {
    if (!closed(row[5])) {
      const name = cleanCell(row[0]);
      const label = id.test(name) ? name : 'question';
      note('questions','docs/open-questions.md','Follow up ' + label,'info',row[2]);
      if (!listed(row[5])) {
        note('questions','docs/open-questions.md','Use a listed status for ' + label + ', or it stays open: ' + STATUSES.join(', '),'warning',row[2]);
      }
    }
  }
  // Two branches can take the same next number, and Git merges both rows without a conflict.
  for (const file of ['docs/open-questions.md','docs/plan.md']) {
    const names = table(file).map(row => cleanCell(row[0])).filter(name => id.test(name));
    for (const name of new Set(names.filter((n,i) => names.indexOf(n) !== i))) {
      note('consistency',file,'Repeated ID ' + name + '. Give one of the rows a new ID');
    }
  }
  if (fs.existsSync(absolute('workspace.yaml'))) {
    try {
      const ws = parse(read(absolute('workspace.yaml')),{maxAliasCount:0});
      const ids = file => table(file).map(row => cleanCell(row[0]));
      const compare = (file,left,right) => {
        if (JSON.stringify(left) !== JSON.stringify(right)) note('consistency',file,'Reconcile IDs with workspace.yaml','error');
      };
      // Projects made before 2.1.0 repeat these IDs in workspace.yaml. New ones keep them on their own page.
      if (ws.priorities) compare('docs/plan.md',ids('docs/plan.md'),ws.priorities);
      if (ws.sources) compare('docs/sources.md',ids('docs/sources.md').sort(),ws.sources.map(s=>s.id).sort());
      const pending = ws.onboarding.pending.filter(topic => id.test(topic));
      if (pending.length) note('onboarding','workspace.yaml','Ask init-workspace to continue with: ' + pending.join(', '),'info');
      const ctx = docs.get('context');
      for (const key of ['name','phase','domain']) {
        if (ctx?.project?.[key] != null && ctx.project[key] !== ws.project[key]) {
          note('consistency',ctx.rel,'Reconcile project.' + key + ' with workspace.yaml','error',ctx.owner);
        }
      }
    } catch { note('consistency','workspace.yaml','Check workspace configuration','error'); }
  }
  const result = {root, nodes, edges, findings, note};
  knowledge(result);
  return result;
}

export function graph(projects) {
  const lines = ['flowchart TD'];
  let seq = 0;
  for (const {root,nodes,edges} of projects) {
    const names = new Map();
    const prefix = root === '.' ? 'Project' : 'Example ' + path.basename(root).replace(/[^a-zA-Z0-9_-]/g,'');
    if (!nodes.size) continue;
    lines.push('  subgraph g' + seq + '["' + prefix + '"]');
    for (const key of nodes.keys()) {
      names.set(key,'n'+seq++);
      lines.push('    ' + names.get(key) + '["' + key + '"]');
    }
    for (const [a,b] of edges) lines.push('    ' + names.get(a) + ' --> ' + names.get(b));
    lines.push('  end');
  }
  if (!seq) lines.push('  empty["No records"]');
  return lines.join('\n') + '\n';
}
