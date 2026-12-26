import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

// Only framework files may participate. The README, personal settings and project records never do.
// The workflow that publishes the starter's preview site must not reach a project.
export const managed = /^(?!\.github\/workflows\/pages\.yml$)(?:(?:tools|templates|tests|viewer|examples\/release-review|\.agents\/skills|\.claude\/skills|\.github\/(?:workflows|maintenance))\/.+|\.github\/pull_request_template\.md|\.gitignore|AGENTS\.md|CLAUDE\.md|LICENSE|package(?:-lock)?\.json|starter\.json|workspace\.schema\.json|catalog\/(?:schema\.json|README\.md)|docs\/glossary\.md|docs\/systems\/README\.md|architecture\/(?:README\.md|diagrams\/README\.md))$/;
const pin = /^[a-f0-9]{40}$/;
const release = /^v\d+\.\d+\.\d+$/;
const lock = '.workspace-base.json';
const stat = file=>fs.lstatSync(file,{throwIfNoEntry:false});

function git(dir,args, input) {
  return execFileSync('git',['-C',dir,...args],{
    input,stdio:['pipe','pipe','pipe'],maxBuffer:32*1024*1024,
    env:{...process.env,GIT_NO_REPLACE_OBJECTS:'1',GIT_TERMINAL_PROMPT:'0'}
  });
}

function readBlobs(dir, oids) {
  const map = new Map();
  if (!oids.length) return map;
  const unique = [...new Set(oids)];
  const buf = git(dir, ['cat-file', '--batch'], unique.join('\n') + '\n');
  let offset = 0;
  for (const expectedOid of unique) {
    const nl = buf.indexOf(0x0a, offset);
    if (nl === -1) throw Error('Unexpected git blob output');
    const [oid, type, rawSize] = buf.subarray(offset, nl).toString('utf8').split(' ');
    const size = Number(rawSize);
    if (oid !== expectedOid || type !== 'blob' || !Number.isSafeInteger(size)) {
      throw Error('Unexpected git blob metadata');
    }
    const start = nl + 1;
    map.set(oid, buf.subarray(start, start + size).toString('utf8'));
    offset = start + size + 1;
  }
  return map;
}

function entries(dir,ref) {
  return git(dir,['ls-tree','-rz','--full-tree',ref]).toString().split('\0').filter(Boolean).map(row => {
    const [mode,type,oid] = row.slice(0,row.indexOf('\t')).split(' ');
    return {mode,type,oid,name:row.slice(row.indexOf('\t')+1)};
  });
}

// What the project has committed. It is only compared with the starter's files, so any name or type is fine here.
function committed(dir) {
  return new Map(entries(dir,'HEAD').map(({mode,type,oid,name}) =>
    [name,type === 'blob' && mode !== '120000' ? 'file:'+oid : mode+':'+oid]));
}

function inventory(dir,ref) {
  const result = new Map();
  const skillLinks = [];
  const unsupported = name => Error('Unsupported path or file type in the starter release: ' + JSON.stringify(name));
  for (const {mode,type,oid,name} of entries(dir,ref)) {
    if (!managed.test(name)) continue;
    if (type !== 'blob' || !/^[\w./-]+$/.test(name) || name.split('/').some(s=>['.','..','.git'].includes(s.toLowerCase()))) {
      throw unsupported(name);
    }
    if (mode === '120000') {
      if (!/^\.claude\/skills\/[A-Za-z0-9][A-Za-z0-9_-]*$/.test(name)) {
        throw unsupported(name);
      }
      skillLinks.push({ name, mode, oid });
      continue;
    }
    if (!['100644','100755'].includes(mode)) throw unsupported(name);
    // Git on Windows drops the executable bit. That is not a local change.
    result.set(name,'file:'+oid);
  }
  if (skillLinks.length) {
    const targets = readBlobs(dir, skillLinks.map(l => l.oid));
    for (const { name, mode, oid } of skillLinks) {
      if (targets.get(oid) !== '../../.agents/skills/' + path.posix.basename(name)) {
        throw unsupported(name);
      }
      result.set(name, mode + ':' + oid);
    }
  }
  return result;
}

function manifest(repo,ref,tree) {
  if (!tree.has('starter.json')) return null;
  const data = JSON.parse(git(repo,['show',ref+':starter.json']).toString());
  if (data.name!=='arch-workspace' || !/^\d+\.\d+\.\d+$/.test(data.version)) throw Error('Unexpected starter manifest');
  return data.version;
}

function ignoreRules(text) {
  return text.split(/\r?\n/).filter(line => line.trim() !== '' && !line.trimStart().startsWith('#'));
}

function ignoreSatisfied(source, from, to, targetFile, hasBefore, hasAfter) {
  if (!hasAfter) return false;
  const beforeRules = hasBefore ? ignoreRules(git(source, ['show', from + ':.gitignore']).toString()) : [];
  const afterRules = ignoreRules(git(source, ['show', to + ':.gitignore']).toString());
  const targetRules = ignoreRules(fs.readFileSync(targetFile, 'utf8'));
  const added = afterRules.filter(r => !beforeRules.includes(r));
  const removed = beforeRules.filter(r => !afterRules.includes(r));
  if (removed.some(r => targetRules.includes(r))) return false;
  if (!added.every(r => targetRules.includes(r))) return false;
  if (added.some(r => r.startsWith('!'))) {
    let last = -1;
    for (const r of afterRules) {
      if (!targetRules.includes(r)) continue;
      const idx = targetRules.indexOf(r, last + 1);
      if (idx < last) return false;
      last = idx;
    }
  }
  return true;
}

export function upgrade({project,repo,from,to,apply=false}) {
  if (!repo || !to || !(pin.test(to) || release.test(to))) {
    throw Error('Supply the starter folder and a release tag or full commit SHA: --repo ../arch-workspace --to v2.3.0');
  }
  let omitted;
  const target = fs.realpathSync.native(project);
  const source = fs.realpathSync.native(repo);
  const tag = release.test(to) && to;
  if (tag) {
    try { to = git(source,['rev-parse','--verify','--quiet','refs/tags/'+tag+'^{commit}']).toString().trim(); }
    catch { throw Error('No release ' + tag + ' in ' + source + '. Run git fetch --tags there first'); }
  }
  // Git prints forward slashes on Windows. Compare resolved paths.
  if (fs.realpathSync.native(git(target,['rev-parse','--show-toplevel']).toString().trim()) !== target) throw Error('Run from the project root');
  const record = path.join(target,lock);
  if (stat(record)) {
    if (!stat(record).isFile()) throw Error('Expected regular baseline file');
    const saved = JSON.parse(fs.readFileSync(record,'utf8'));
    if (!pin.test(saved.commit) || (from && from !== saved.commit)) throw Error('Baseline conflict');
    from = saved.commit;
    omitted = saved.omitted;
    if (omitted !== undefined && !(Array.isArray(omitted) && omitted.every(item => typeof item === 'string' && item))) {
      throw Error('Expected a list of omitted paths in ' + lock);
    }
  }
  if (!from || !pin.test(from)) throw Error('Supply --from with the exact original starter commit');
  for (const sha of [from,to]) {
    if (git(source,['cat-file','-t',sha]).toString().trim() !== 'commit') throw Error('Expected commit');
  }
  try {
    git(source,['merge-base','--is-ancestor',from,to]);
  } catch {
    throw Error('Target commit must descend from baseline');
  }
  const before = inventory(source,from), after = inventory(source,to), current = committed(target);
  const version = manifest(source,to,after);
  if (!version) throw Error('Target requires starter.json');
  if (tag && tag !== 'v' + version) throw Error('Tag ' + tag + ' points to version ' + version + '. Check the release with its owner');
  const plan = {from,to,previous:manifest(source,from,before) || 'legacy',version,
    changes:[],conflicts:[],alreadyCurrent:[],createEmptyRegistry:!stat(path.join(target,'sources.yaml')),applied:false};
  // A project file or link that stands where the starter needs a folder.
  const inTheWay = file => {
    for (let dir = path.posix.dirname(file); dir !== '.'; dir = path.posix.dirname(dir)) if (current.has(dir)) return dir;
  };
  for (const file of new Set([...before.keys(),...after.keys()])) {
    const a=before.get(file), b=after.get(file), c=current.get(file);
    if (a===b) continue;
    // The project was created without these files, so their upstream changes do not concern it.
    if (omitted?.some(item => item.endsWith('/') ? file.startsWith(item) : file === item)) continue;
    // Keep a customized ignore list only when it already incorporates all ignore rule deltas.
    if (file === '.gitignore' && a!==c && c &&
        ignoreSatisfied(source, from, to, path.join(target, file), Boolean(a), Boolean(b))) {
      plan.alreadyCurrent.push(file);
      continue;
    }
    if (b===c) { plan.alreadyCurrent.push(file); continue; }
    const blocker = inTheWay(file);
    if (blocker) {
      if (!plan.conflicts.includes(blocker)) plan.conflicts.push(blocker);
      continue;
    }
    // Never delete files or replace a local customization.
    if (!b || a!==c || (!a && stat(path.join(target,file)))) plan.conflicts.push(file);
    else plan.changes.push(file);
  }
  if (git(target,['status','--porcelain','--untracked-files=normal']).length) {
    plan.conflicts.push('Project has uncommitted changes');
  }
  if (!apply || plan.conflicts.length || from===to) return plan;
  const branch = git(target,['branch','--show-current']).toString().trim();
  if (!branch || ['main','master'].includes(branch)) throw Error('Use a dedicated upgrade branch');
  // git apply stops halfway when a folder is read-only, as .agents is in some agents' sandboxes. Try each folder first.
  for (const dir of new Set(plan.changes.map(file=>path.posix.dirname(file)))) {
    let existing = dir;
    while (!stat(path.join(target,existing))) existing = path.posix.dirname(existing);
    try { fs.rmdirSync(fs.mkdtempSync(path.join(target,existing,'.upgrade-'))); }
    catch {
      throw Error('Cannot write to ' + existing + ', so nothing was changed.\n' +
        'If an AI agent ran this, its sandbox may protect that folder. Approve the command, or run it in your own terminal.');
    }
  }
  const patch = plan.changes.length ? git(source,['diff','--no-ext-diff','--no-textconv','--no-renames',
    '--binary','--full-index',from,to,'--',...plan.changes]) : null;
  if (patch) git(target,['apply','--check','--whitespace=nowarn','-'],patch);
  const tmp = fs.mkdtempSync(path.join(target,'.upgrade-'));
  let patched = false;
  let seededRegistry = false;
  try {
    const next = path.join(tmp,'next.json');
    fs.writeFileSync(next, JSON.stringify({commit:to,version,omitted},null,2)+'\n',{flag:'wx'});
    if (patch) {
      git(target,['apply','--whitespace=nowarn','-'],patch);
      patched = true;
    }
    if (plan.createEmptyRegistry) {
      fs.writeFileSync(path.join(target,'sources.yaml'),'sources: []\n',{flag:'wx'});
      seededRegistry = true;
    }
    fs.renameSync(next,record);
    plan.applied = true;
  } catch (error) {
    if (seededRegistry) fs.rmSync(path.join(target,'sources.yaml'),{force:true});
    if (patched && patch) git(target,['apply','-R','--whitespace=nowarn','-'],patch);
    throw error;
  } finally { fs.rmSync(tmp,{recursive:true,force:true}); }
  return plan;
}

function summary({previous,version,to,changes,conflicts,createEmptyRegistry,applied}) {
  const list = (label,items)=>items.map(item=>'  ' + label + '  ' + item);
  const lines = ['Upgrade from ' + previous + ' to ' + version + ', commit ' + to];
  if (conflicts.length) {
    lines.push(...list('conflict',conflicts),'Nothing can be applied until these are resolved. The upgrade guide explains how.');
  } else if (!changes.length && !createEmptyRegistry && !applied) lines.push('No files to change.');
  else {
    lines.push(...list('change',changes),...(createEmptyRegistry ? list('create',['sources.yaml']) : []));
    lines.push(applied ? 'Applied. Run npm ci --ignore-scripts and npm run check, then review the diff.'
      : 'Preview only, nothing was changed. Add --apply on a separate branch to apply it.');
  }
  return lines.join('\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const {values} = parseArgs({options:{
      repo:{type:'string'}, from:{type:'string'}, to:{type:'string'}, apply:{type:'boolean'}, json:{type:'boolean'}
    }});
    const result = upgrade({project:process.cwd(),...values});
    console.log(values.json ? JSON.stringify(result,null,2) : summary(result));
    if (result.conflicts.length) process.exitCode = 2;
  } catch (error) {
    console.error(error.stderr?.length || error instanceof SyntaxError ?
      'Upgrade stopped. Check local repositories, clean branch, baseline and target ancestry.' : error.message);
    process.exitCode = 1;
  }
}
