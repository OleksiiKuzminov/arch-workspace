import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { roots } from './project.mjs';
import { affected, graph, inspect, slash } from './health.mjs';
import { lintDocs } from './lint-docs.mjs';
import { runWorkspace } from './workspace.mjs';
import { validateCatalog } from './validate-catalog.mjs';

export function clearReports(...names) {
  const dir = 'reports';
  const dirStat = fs.lstatSync(dir, { throwIfNoEntry: false });
  if (!dirStat) return;
  if (!dirStat.isDirectory()) throw Error('Refusing to write through a linked report path');
  for (const name of names) {
    const out = path.join(dir, name);
    const entry = fs.lstatSync(out, { throwIfNoEntry: false });
    if (!entry) continue;
    if (entry.isSymbolicLink() || !entry.isFile()) throw Error('Refusing to write through a linked report path');
    fs.unlinkSync(out);
  }
}

export function storeReport(name, content) {
  const dir = 'reports';
  fs.mkdirSync(dir,{recursive:true});
  const out = path.join(dir,name);
  if (!fs.lstatSync(dir).isDirectory() || fs.lstatSync(out,{throwIfNoEntry:false})?.isSymbolicLink()) {
    throw Error('Refusing to write through a linked report path');
  }
  fs.writeFileSync(out,content);
}

const safe = value => String(value).replace(/[^\p{L}\p{N} ._:/,-]/gu,' ').slice(0,200);
export function link(file) {
  const repo = process.env.GITHUB_REPOSITORY, sha = process.env.GITHUB_SHA;
  const prefix = repo && sha ? 'https://github.com/'+repo+'/blob/'+sha+'/' : '../';
  return '['+safe(file)+']('+prefix+file.split('/').map(encodeURIComponent).join('/')+')';
}

export function render(report) {
  const {today, findings, impact, checks} = report;
  const lines = ['# Workspace health · '+today,'',
    '| Check | Result |','| --- | --- |',
    ...Object.entries(checks).map(([name,value])=>'| '+name+' | '+value+' |'),
    '', '| Category | Severity | Record | Owner | Action |','| --- | --- | --- | --- | --- |'];
  for (const f of findings) lines.push('| '+[f.category,f.severity,link(f.file),safe(f.owner),safe(f.message)].join(' | ')+' |');
  if (!findings.length) lines.push('| All evaluated records | Clear | | | |');
  lines.push('','## Changed records and potential dependents','');
  for (const file of impact) lines.push('- '+link(file));
  if (report.untraced) lines.push('Not traced: the base commit is not in this clone.');
  else if (!impact.length) lines.push('No matched records or no comparison requested.');
  lines.push('','The graph covers declared references and local document links. Review unstructured claims separately.');
  return lines.join('\n')+'\n';
}

const levels = ['error','warning','info'];
const failure = 'Check failed. Fix the errors above and run it again.';

function comparison() {
  const sha = process.env.HEALTH_BASE;
  if (!sha || /^0+$/.test(sha)) return [];
  if (!/^[a-f0-9]{40}$/.test(sha)) throw Error('Expected a full base commit');
  try {
    execFileSync('git',['cat-file','-e',sha + '^{commit}'],{stdio:'ignore'});
  } catch {
    // A force push leaves CI with a base that the new history does not contain.
    console.error('Base commit ' + sha + ' is not in this clone. Changed records were not traced.');
    return null;
  }
  return execFileSync('git',['diff','--name-only','--no-renames','-z',sha,'HEAD'],{encoding:'utf8'}).split('\0').filter(Boolean);
}

export async function run(mode = 'health') {
  process.chdir(fileURLToPath(new URL('../',import.meta.url)));
  if (mode === 'health') clearReports('health.md', 'health.json', 'dependencies.mmd');
  else if (mode === 'graph') clearReports('dependencies.mmd');
  const today = new Date().toISOString().slice(0,10);
  const checks = {}, findings = [], impact = [], printed = new Set();
  if (mode === 'health') {
    checks['lint-docs'] = (await lintDocs({ records: false })) ? 'passed' : 'failed';
    try {
      runWorkspace('validate');
      checks.workspace = 'passed';
    } catch (error) {
      console.error(error.message);
      checks.workspace = 'failed';
    }
    checks['validate-catalog'] = validateCatalog({ log: line => { printed.add(line); console.error(line); } }) ? 'passed' : 'failed';
    if (checks['lint-docs'] === 'failed') {
      // Do not publish document content when a secret or invalid markup was detected.
      const redacted = {today, status: 'failed', checks, findings: [], impact: []};
      storeReport('health.md', '# Workspace health\n\nDocument validation failed. Inspect the redacted check log before publishing results.\n');
      storeReport('health.json', JSON.stringify(redacted, null, 2) + '\n');
      console.error(failure);
      process.exitCode = 1;
      return;
    }
  }
  const projects = roots().map(root => inspect(root,today));
  const changed = comparison();
  for (const p of projects) {
    const file = n => slash(path.join(p.root,n.rel));
    const seeds = [...p.nodes.values()].filter(n=>changed?.includes(file(n))).map(n=>n.id);
    for (const key of affected(p.edges,seeds)) impact.push(file(p.nodes.get(key)));
    findings.push(...p.findings.filter(f => mode === 'health' || mode === f.category));
  }
  findings.sort((a,b) => levels.indexOf(a.severity) - levels.indexOf(b.severity));
  const failed = findings.some(f=>f.severity==='error') || Object.values(checks).includes('failed');
  const report = {today, status: failed ? 'failed' : 'passed', checks, findings, impact: [...new Set(impact)], ...(!changed && {untraced: true})};
  if (mode === 'graph' || mode === 'health') storeReport('dependencies.mmd',graph(projects));
  if (mode === 'health') {
    storeReport('health.md',render(report));
    storeReport('health.json',JSON.stringify(report,null,2)+'\n');
  }
  for (const f of findings) {
    // The record checks above have already printed these.
    if (!printed.has(f.file + ': ' + f.message)) console.log([f.severity,f.category,safe(f.file),safe(f.message)].join(' | '));
  }
  const count = (level,name) => {
    const n = findings.filter(f => f.severity === level).length;
    return n + ' ' + name + (n === 1 ? '' : 's');
  };
  if (failed) {
    console.error(failure);
    process.exitCode = 1;
  } else if (mode === 'health') {
    console.log('Check passed. ' + count('warning','warning') + ', ' + count('info','note') + '. Details: reports/health.md');
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await run(process.argv[2]);
}
