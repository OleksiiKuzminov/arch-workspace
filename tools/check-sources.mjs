import fs from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parse } from 'yaml';
import { registry } from './knowledge.mjs';
import { inspect, affected } from './health.mjs';
import { link, storeReport } from './report.mjs';

async function request(fetcher,url,options) {
  const response = await fetcher(url,{...options,redirect:'error',signal:AbortSignal.timeout(15000)});
  if (!response.ok) throw Error('Source unavailable');
  return response.json();
}

// Only fixed provider hosts can receive credentials. Never follow a download URL.
async function graphToken(env,fetcher) {
  if (env.SYNC_GRAPH_TOKEN) return env.SYNC_GRAPH_TOKEN;
  const { SYNC_TENANT_ID: tenant, SYNC_CLIENT_ID: client, SYNC_CLIENT_SECRET: secret } = env;
  if (!tenant || !/^[\w-]+$/.test(tenant) || !client || !secret) throw Error('Missing configuration');
  const result = await request(fetcher,'https://login.microsoftonline.com/'+tenant+'/oauth2/v2.0/token',{
    method:'POST',body:new URLSearchParams({client_id:client,client_secret:secret,
      grant_type:'client_credentials',scope:'https://graph.microsoft.com/.default'})
  });
  if (!result.access_token) throw Error('Token unavailable');
  return result.access_token;
}

export async function observe(s, env, fetcher, snapshots) {
  if (s.provider === 'snapshot') return snapshots.get(s.id);
  if (s.provider === 'github') {
    if (!env.SYNC_GITHUB_TOKEN) throw Error('Missing configuration');
    const url = new URL('https://api.github.com/repos/'+s.repository+'/commits');
    url.searchParams.set('sha',s.ref);
    url.searchParams.set('per_page','1');
    if (s.path) url.searchParams.set('path',s.path);
    const list = await request(fetcher,url,{headers:{Authorization:'Bearer '+env.SYNC_GITHUB_TOKEN}});
    const revision = list[0]?.sha;
    if (typeof revision !== 'string' || !/^[a-f0-9]{40}$/.test(revision)) throw Error('Missing revision');
    return revision;
  }
  if (s.provider !== 'sharepoint') throw Error('Unsupported source');
  const token = await graphToken(env,fetcher);
  const item = await request(fetcher,'https://graph.microsoft.com/v1.0/drives/'+encodeURIComponent(s.drive)+
    '/items/'+encodeURIComponent(s.item)+'?$select=id,eTag',{headers:{Authorization:'Bearer '+token}});
  if (item.id !== s.item) throw Error('Unexpected item');
  return item.eTag;
}

export async function scan(p, sources, snapshots=new Map(), env=process.env, fetcher=fetch) {
  const rows = [];
  for (const s of sources.values()) {
    let state = 'unavailable', observed;
    try {
      const value = await observe(s,env,fetcher,snapshots);
      if (typeof value === 'string' && value.trim() && value.length < 512 && !/[\r\n]/.test(value)) {
        observed = value;
        state = observed === s.revision ? 'unchanged' : 'changed';
      }
    } catch { /* Never log response bodies, headers or authentication errors. */ }
    const ids = affected(p.edges,['source:'+s.id]).filter(key=>p.nodes.get(key)?.kind !== 'source');
    const files = ids.map(key=>p.nodes.get(key).rel);
    rows.push({id:s.id,owner:s.owner,baseline:s.revision,observed,state,files});
  }
  return rows;
}

async function main() {
  process.chdir(fileURLToPath(new URL('../',import.meta.url)));
  const p = inspect('.');
  if (p.findings.some(f=>f.severity==='error')) throw Error('Resolve workspace errors first');
  const sources = registry('.');
  const snapshots = new Map();
  if (process.env.SYNC_SNAPSHOT) {
    const data = parse(fs.readFileSync(process.env.SYNC_SNAPSHOT,'utf8'),{maxAliasCount:0});
    for (const item of data.sources) {
      if (snapshots.has(item.id) || sources.get(item.id)?.provider !== 'snapshot') throw Error('Invalid snapshot');
      snapshots.set(item.id,item.revision);
    }
  }
  const rows = await scan(p,sources,snapshots);
  const out = ['# Source review · '+new Date().toISOString().slice(0,10),'',
    'Compare the approved baseline and observed metadata in sources.json. A change does not establish approval.'];
  if (!rows.length) out.push('','No sources configured. No external requests made.');
  for (const r of rows) {
    out.push('','## '+r.id+' — '+r.state,'');
    if (r.state === 'unchanged') continue;
    if (r.state === 'unavailable') out.push('Restore approved read access or supply a fresh snapshot. Keep the existing baseline.');
    else out.push('Review the source diff and approval record. Check downstream facts, behavior and tests before proposing a new revision.');
    for (const file of r.files) out.push('- [ ] '+link(file));
  }
  storeReport('sources.json',JSON.stringify(rows,null,2)+'\n');
  storeReport('source-review.md',out.join('\n')+'\n');
  console.log(rows.length+' sources checked. See reports/source-review.md');
  if (rows.some(r=>r.state==='unavailable')) process.exitCode = 1;
  else if (rows.some(r=>r.state==='changed')) process.exitCode = 2;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(()=>{console.error('Source check failed. Validate registry, references and snapshot.');process.exitCode=1;});
}
