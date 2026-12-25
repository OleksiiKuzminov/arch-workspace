import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

// Only framework files may participate. Personal settings and project records never do.
const managed = /^(?:(?:tools|templates|tests|examples\/release-review|\.agents\/skills|\.github\/(?:workflows|maintenance))\/.+|\.github\/pull_request_template\.md|\.gitignore|AGENTS\.md|README\.md|package(?:-lock)?\.json|starter\.json|workspace\.schema\.json|catalog\/schema\.json|docs\/(?:maintenance|knowledge-sync|upgrades)\.md)$/;
const pin = /^[a-f0-9]{40}$/;
const lock = '.workspace-base.json';
const stat = file=>fs.lstatSync(file,{throwIfNoEntry:false});

function git(dir,args, input) {
  return execFileSync('git',['-C',dir,...args],{
    input,stdio:['pipe','pipe','pipe'],maxBuffer:32*1024*1024,
    env:{...process.env,GIT_NO_REPLACE_OBJECTS:'1',GIT_TERMINAL_PROMPT:'0'}
  });
}

function inventory(dir,ref) {
  const result = new Map();
  const raw = git(dir,['ls-tree','-rz','--full-tree',ref]).toString();
  for (const row of raw.split('\0').filter(Boolean)) {
    const [mode,type,oid] = row.slice(0,row.indexOf('\t')).split(' ');
    const name = row.slice(row.indexOf('\t')+1);
    if (!managed.test(name)) continue;
    if (type !== 'blob' || !['100644','100755'].includes(mode) ||
        !/^[\w./-]+$/.test(name) || name.split('/').some(s=>['.','..','.git'].includes(s.toLowerCase()))) {
      throw Error('Unsupported path or file type in managed starter files');
    }
    result.set(name,mode+':'+oid);
  }
  return result;
}

function manifest(repo,ref,tree) {
  if (!tree.has('starter.json')) return null;
  const data = JSON.parse(git(repo,['show',ref+':starter.json']).toString());
  if (data.name!=='arch-workspace' || !/^\d+\.\d+\.\d+$/.test(data.version)) throw Error('Unexpected starter manifest');
  return data.version;
}

export function upgrade({project,repo,from,to,apply=false}) {
  if (!repo || !to || !pin.test(to)) throw Error('Supply --repo and a full --to commit SHA');
  const target = fs.realpathSync(project);
  const source = fs.realpathSync(repo);
  if (git(target,['rev-parse','--show-toplevel']).toString().trim() !== target) throw Error('Run from the project root');
  const record = path.join(target,lock);
  if (stat(record)) {
    if (!stat(record).isFile()) throw Error('Expected regular baseline file');
    const saved = JSON.parse(fs.readFileSync(record,'utf8'));
    if (!pin.test(saved.commit) || (from && from !== saved.commit)) throw Error('Baseline conflict');
    from = saved.commit;
  }
  if (!from || !pin.test(from)) throw Error('Supply --from with the exact original starter commit');
  for (const sha of [from,to]) {
    if (git(source,['cat-file','-t',sha]).toString().trim() !== 'commit') throw Error('Expected commit');
  }
  git(source,['merge-base','--is-ancestor',from,to]);
  const before = inventory(source,from), after = inventory(source,to), current = inventory(target,'HEAD');
  const version = manifest(source,to,after);
  if (!version) throw Error('Target requires starter.json');
  const plan = {from,to,previous:manifest(source,from,before) || 'legacy',version,
    changes:[],conflicts:[],alreadyCurrent:[],createEmptyRegistry:!stat(path.join(target,'sources.yaml')),applied:false};
  for (const file of new Set([...before.keys(),...after.keys()])) {
    const a=before.get(file), b=after.get(file), c=current.get(file);
    if (a===b) continue;
    // Keep a customized ignore list if it already excludes generated reports.
    if (file === '.gitignore' && a!==c && c &&
        fs.readFileSync(path.join(target,file),'utf8').split(/\r?\n/).includes('/reports/')) {
      plan.alreadyCurrent.push(file);
      continue;
    }
    if (b===c) { plan.alreadyCurrent.push(file); continue; }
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
  const patch = plan.changes.length ? git(source,['diff','--no-ext-diff','--no-textconv','--no-renames',
    '--binary','--full-index',from,to,'--',...plan.changes]) : null;
  if (patch) git(target,['apply','--check','--whitespace=nowarn','-'],patch);
  const tmp = fs.mkdtempSync(path.join(target,'.upgrade-'));
  try {
    const next = path.join(tmp,'next.json');
    fs.writeFileSync(next, JSON.stringify({commit:to,version},null,2)+'\n',{flag:'wx'});
    if (patch) git(target,['apply','--whitespace=nowarn','-'],patch);
    if (plan.createEmptyRegistry) fs.writeFileSync(path.join(target,'sources.yaml'),'sources: []\n',{flag:'wx'});
    fs.renameSync(next,record);
    plan.applied = true;
  } finally { fs.rmSync(tmp,{recursive:true,force:true}); }
  return plan;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const {values} = parseArgs({options:{
      repo:{type:'string'}, from:{type:'string'}, to:{type:'string'}, apply:{type:'boolean'}
    }});
    const result = upgrade({project:process.cwd(),...values});
    console.log(JSON.stringify(result,null,2));
    if (result.conflicts.length) process.exitCode = 2;
  } catch (error) {
    console.error(error.stderr || error instanceof SyntaxError ?
      'Upgrade stopped. Check local repositories, clean branch, baseline and target ancestry.' : error.message);
    process.exitCode = 1;
  }
}
