import { knowledge } from './knowledge.mjs';
import fs from 'node:fs';
import path from 'node:path';
import MarkdownIt from 'markdown-it';
import { parse } from 'yaml';
import { files, project, read, validDate } from './project.mjs';

const markdown = new MarkdownIt();
const id = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;
const kinds = ['system','integration','decision','workflow','requirement','capability','spike','review'];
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
  const byFile = new Map([...nodes.values()].map(n => [n.rel, n.id]));
  const links = new Map();
  function connect(from,to) {
    if (from !== to) links.set(from + ':' + to, [from,to]);
  }
  for (const n of nodes.values()) {
    if (n.kind === 'diagram') {
      for (const peer of ['contract.md', 'workflow.md']) {
        const candidate = path.posix.join(path.posix.dirname(n.rel), peer);
        if (byFile.has(candidate)) connect(byFile.get(candidate), n.id);
      }
      continue;
    }
    const report = (category, msg, severity) => note(category,n.rel,msg,severity,n.owner);
    const interval = n['review-interval-days'] ?? 90;
    const date = n['last-reviewed'];
    if (!Number.isSafeInteger(interval) || interval < 1) {
      report('freshness','Use a positive integer review interval','error');
    } else if (n.status !== 'retired') {
      if (!validDate(date)) report('freshness','Review date missing or invalid');
      else {
        const age = Math.round((Date.parse(today) - Date.parse(date))/day);
        if (age < 0) report('freshness','Review date is in the future');
        if (age >= interval) report('freshness','Owner review due after ' + interval + ' days');
      }
    }
    if (n.kind === 'decision' && n.status === 'proposed') report('decisions','Decision awaiting owner review','info');
    if (n.kind && n.owner === 'unassigned') report('ownership','Assign an accountable role');
    for (const type of kinds) {
      const field = type + '_refs';
      if (!(field in n)) continue;
      if (!Array.isArray(n[field])) { report('references','Expected a list for ' + field,'error'); continue; }
      for (const target of n[field]) {
        const ref = nodes.get(target);
        if (ref?.kind !== type) {
          report('references','Missing or wrong type for ' + field,'error');
          continue;
        }
        connect(n.id,target);
        if (n.status !== 'retired' && ['retired','superseded','rejected'].includes(ref.status)) {
          report('consistency','Review dependency on inactive ' + target);
        }
      }
    }
    if (!n.rel.endsWith('.md')) continue;
    const body = read(absolute(n.rel)).replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/,'');
    for (const token of markdown.parse(body,{})) {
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
    if (n.kind !== 'diagram' && (n.kind || n.rel.startsWith('architecture/design/')) && !connected.has(n.id) && n.status !== 'retired') {
      note('orphans',n.rel,'No dependency or incoming link outside generated indexes','warning',n.owner);
    }
  }

  // Read IDs only. Never copy free text from questions or source records into diagnostics.
  function table(file) {
    if (!fs.existsSync(absolute(file))) return [];
    const rows = read(absolute(file)).split(/\r?\n/).filter(line => line.startsWith('|'));
    return rows.slice(2).map(row => row.split('|').slice(1,-1).map(s => s.trim()));
  }
  for (const row of table('docs/open-questions.md')) {
    if (!/^(closed|resolved|answered|done)$/i.test(row[5])) {
      note('questions','docs/open-questions.md','Follow up ' + (id.test(row[0]) ? row[0] : 'question'),'info',row[2]);
    }
  }
  if (fs.existsSync(absolute('workspace.yaml'))) {
    try {
      const ws = parse(read(absolute('workspace.yaml')),{maxAliasCount:0});
      const ids = file => table(file).map(row => (row[0] ?? '').trim().replace(/^`([\s\S]*)`$/, '$1').trim());
      const compare = (file,left,right) => {
        if (JSON.stringify(left) !== JSON.stringify(right)) note('consistency',file,'Reconcile IDs with workspace.yaml','error');
      };
      compare('docs/plan.md',ids('docs/plan.md'),ws.priorities);
      compare('docs/sources.md',ids('docs/sources.md').sort(),ws.sources.map(s=>s.id).sort());
      for (const topic of ws.onboarding.pending) {
        if (id.test(topic)) note('onboarding','workspace.yaml','Resume topic ' + topic,'info');
      }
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
