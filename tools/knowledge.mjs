import fs from 'node:fs';
import path from 'node:path';
import { parse } from 'yaml';
import { read } from './project.mjs';

const key = /^[a-zA-Z0-9][a-zA-Z0-9_-]*$/;
const sha = /^[a-f0-9]{40}$/;
const text = s => typeof s === 'string' && s.trim() !== '' && !/[\r\n]/.test(s);
const validKey = s => text(s) && key.test(s);
const object = value => value && typeof value === 'object' && !Array.isArray(value);
const scalar = x => text(x) || typeof x === 'boolean' || Number.isFinite(x);
const common = ['id','owner','provider','revision'];
const fields = {
  github: ['repository','ref','path'],
  sharepoint: ['drive','item'],
  snapshot: []
};
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const cleanCell = s => (s ?? '').trim().replace(/^`([\s\S]*)`$/, '$1').trim();
export function parseTable(content) {
  return content
    .split(/\r?\n/)
    .filter(line => line.startsWith('|'))
    .slice(2)
    .map(row => row.split('|').slice(1, -1).map(s => s.trim()));
}

export function sameRevision(raw, expected) {
  const c = cleanCell(raw);
  if (!c) return false;
  if (c === expected) return true;
  if (((c.startsWith('"') && c.endsWith('"')) || (c.startsWith("'") && c.endsWith("'"))) && c.slice(1, -1) === expected) {
    return true;
  }
  return false;
}

export function reconcileSourceRecords({ sources, sourceDocText = null, ws = null, onIssue }) {
  if (!sources.size) return;
  if (sourceDocText !== null) {
    const rows = parseTable(sourceDocText);
    const byId = new Map();
    for (const row of rows) {
      const rowId = cleanCell(row[0]);
      if (!rowId) continue;
      if (byId.has(rowId)) {
        onIssue('docs/sources.md', 'Duplicate source ID ' + (validKey(rowId) ? rowId : 'entry'));
      }
      byId.set(rowId, row);
    }
    for (const s of sources.values()) {
      const row = byId.get(s.id);
      if (!row) {
        onIssue('docs/sources.md', 'Record monitored source ' + s.id, s.owner);
        continue;
      }
      if (!sameRevision(row[3], s.revision)) {
        onIssue('docs/sources.md', 'Reconcile revision with sources.yaml for ' + s.id, s.owner);
      }
      const prov = (row[2] ?? '').toLowerCase();
      const otherProviders = Object.keys(fields).filter(k => k !== s.provider);
      if (!prov || (otherProviders.some(k => prov.includes(k)) && !prov.includes(s.provider))) {
        onIssue('docs/sources.md', 'Reconcile provider with sources.yaml for ' + s.id, s.owner);
      }
    }
  }
  // Projects made before 2.1.0 also list sources in workspace.yaml.
  if (ws !== null && 'sources' in ws) {
    for (const s of sources.values()) {
      if (!Array.isArray(ws.sources) || !ws.sources.some(x => x.id === s.id && String(x.provider).toLowerCase() === s.provider)) {
        onIssue('sources.yaml', 'Reconcile source ID and provider for ' + s.id, s.owner);
      }
    }
  }
}

function citedRevisions(body, id) {
  const re = new RegExp(
    `(?:^|[^\\w-])\`?${esc(id)}\`?[,:]?\\s+(?:revision|rev|version|commit)\\s+(?:\`([^\`\\r\\n]+)\`|"([^"\\r\\n]+)"|'([^'\\r\\n]+)'|([^\\s.,;:)"'\`]+))`,
    'gi'
  );
  const found = [];
  let m;
  while ((m = re.exec(body)) !== null) found.push(m[1] ?? m[2] ?? m[3] ?? m[4]);
  return found;
}

export function registry(root) {
  const file = path.join(root,'sources.yaml');
  const sources = new Map();
  if (!fs.existsSync(file)) return sources;
  const data = parse(read(file),{maxAliasCount:0});
  if (!object(data) || Object.keys(data).length !== 1 || !Array.isArray(data.sources)) throw Error('Invalid registry');
  for (const s of data.sources) {
    if (!object(s) || !validKey(s.id) || sources.has(s.id) || !text(s.owner) || !text(s.revision) ||
        !Object.hasOwn(fields,s.provider) || Object.keys(s).some(k=>![...common,...fields[s.provider]].includes(k))) {
      throw Error('Invalid source');
    }
    if (s.provider === 'github' && (!text(s.repository) || !/^[\w.-]+\/[\w.-]+$/.test(s.repository) ||
        s.repository.split('/').some(v=>v==='.'||v==='..') || !text(s.ref) || !sha.test(s.revision) ||
        (s.path !== undefined && !text(s.path)))) throw Error('Invalid GitHub source');
    if (s.provider === 'sharepoint' && ![s.drive,s.item].every(v=>text(v) && /^[\w!.-]+$/.test(v) && !/^\.+$/.test(v))) {
      throw Error('Invalid SharePoint source');
    }
    sources.set(s.id,s);
  }
  return sources;
}

export function knowledge(p) {
  const {root,nodes,edges,note} = p;
  let sources;
  try { sources = registry(root); }
  catch { note('sources','sources.yaml','Invalid source registry. Check unique IDs and provider fields','error'); return; }
  const claims = new Map();
  const seenEdges = new Set(edges.map(([a, b]) => a + ':' + b));
  const linkSource = (from, to) => {
    const k = from + ':' + to;
    if (!seenEdges.has(k)) {
      seenEdges.add(k);
      edges.push([from, to]);
    }
  };
  for (const n of nodes.values()) {
    const report = (type,message) => note(type,n.rel,message,'error',n.owner);
    if (n.source_refs !== undefined && !Array.isArray(n.source_refs)) report('references','Expected a source_refs list');
    for (const ref of Array.isArray(n.source_refs) ? n.source_refs : []) {
      if (text(ref)) {
        for (const s of sources.values()) {
          const revs = citedRevisions(ref, s.id);
          if (!revs.length) continue;
          linkSource(n.id, 'source:' + s.id);
          if (revs.some(r => r !== s.revision)) report('consistency', 'Review citation against baseline for ' + s.id);
        }
        continue;
      }
      if (!object(ref) || !validKey(ref.id) || !text(ref.revision) || !sources.has(ref.id)) {
        report('references','Invalid tracked source reference'); continue;
      }
      linkSource(n.id,'source:'+ref.id);
      if (sources.get(ref.id).revision !== ref.revision) report('consistency','Review citation against baseline for ' + ref.id);
    }
    if (sources.size && n.rel.endsWith('.md') && n.rel !== 'docs/sources.md') {
      const fullPath = path.join(root, n.rel);
      if (fs.existsSync(fullPath)) {
        const body = read(fullPath).replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, '');
        for (const s of sources.values()) {
          const revs = citedRevisions(body, s.id);
          if (!revs.length) continue;
          linkSource(n.id, 'source:' + s.id);
          if (revs.some(r => r !== s.revision)) report('consistency', 'Review citation against baseline for ' + s.id);
        }
      }
    }
    if (n.facts === undefined) continue;
    if (!object(n.facts)) { report('consistency','Expected a facts mapping'); continue; }
    for (const [name,value] of Object.entries(n.facts)) {
      if (!/^[\w.-]+$/.test(name) || !scalar(value)) { report('consistency','Invalid shared fact'); continue; }
      if (!claims.has(name)) claims.set(name,[]);
      claims.get(name).push({n,value});
    }
  }
  for (const [name,items] of claims) {
    if (new Set(items.map(i=>i.value)).size < 2) continue;
    for (const {n} of items) note('consistency',n.rel,'Conflicting fact ' + name,'error',n.owner);
  }
  for (const s of sources.values()) {
    const id = 'source:'+s.id;
    nodes.set(id,{id,rel:'sources.yaml',kind:'source',owner:s.owner});
    if (!edges.some(([,to])=>to===id)) note('orphans','sources.yaml','No tracked citations for ' + s.id,'warning',s.owner);
  }
  const sourceDoc = path.join(root, 'docs/sources.md');
  const sourceDocText = sources.size && fs.existsSync(sourceDoc) ? read(sourceDoc) : null;
  const config = path.join(root, 'workspace.yaml');
  let ws = null;
  if (sources.size && fs.existsSync(config)) {
    try { ws = parse(read(config), { maxAliasCount: 0 }); }
    catch { note('consistency', 'workspace.yaml', 'Cannot reconcile tracked sources', 'error'); }
  }
  reconcileSourceRecords({
    sources,
    sourceDocText,
    ws,
    onIssue: (file, message, owner) => note('consistency', file, message, 'error', owner)
  });
}
