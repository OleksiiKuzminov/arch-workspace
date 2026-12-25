import fs from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parse } from 'yaml';
import { validDate } from './project.mjs';
import { registry } from './knowledge.mjs';
import { inspect, affected } from './health.mjs';
import { clearReports, link, storeReport } from './report.mjs';

const SNAPSHOT_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const SNAPSHOT_SKEW_MS = 5 * 60 * 1000;
const TIME_KEYS = ['generated_at', 'captured_at', 'exported_at', 'timestamp', 'as_of', 'date'];

export function freshTimestamp(value, now = Date.now(), maxAgeMs = SNAPSHOT_MAX_AGE_MS) {
  if (typeof value !== 'string') return false;
  let ts;
  if (/^\d{4}-\d\d-\d\d$/.test(value)) {
    if (!validDate(value)) return false;
    ts = Date.parse(value + 'T00:00:00Z');
  } else if (/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(value)) {
    if (!validDate(value.slice(0, 10))) return false;
    ts = Date.parse(value);
  } else {
    return false;
  }
  return Number.isFinite(ts) && ts <= now + SNAPSHOT_SKEW_MS && now - ts <= maxAgeMs;
}

export function loadSnapshot(file, sources, now = Date.now(), maxAgeMs = SNAPSHOT_MAX_AGE_MS) {
  const stat = fs.lstatSync(file, { throwIfNoEntry: false });
  if (!stat || !stat.isFile()) throw Error('Invalid snapshot');
  if (!Number.isFinite(stat.mtimeMs) || stat.mtimeMs > now + SNAPSHOT_SKEW_MS || now - stat.mtimeMs > maxAgeMs) {
    throw Error('Stale snapshot');
  }
  const data = parse(fs.readFileSync(file, 'utf8'), { maxAliasCount: 0 });
  if (!data || typeof data !== 'object' || Array.isArray(data) || !Array.isArray(data.sources)) {
    throw Error('Invalid snapshot');
  }
  const rootStamps = Object.keys(data).filter(k => k !== 'sources');
  for (const key of rootStamps) {
    if (!TIME_KEYS.includes(key)) throw Error('Invalid snapshot');
    if (!freshTimestamp(data[key], now, maxAgeMs)) throw Error('Stale snapshot');
  }
  if (!data.sources.length && !rootStamps.length) throw Error('Stale snapshot');
  const snapshots = new Map();
  for (const item of data.sources) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw Error('Invalid snapshot');
    const itemStamps = Object.keys(item).filter(k => k !== 'id' && k !== 'revision');
    for (const key of itemStamps) {
      if (!TIME_KEYS.includes(key)) throw Error('Invalid snapshot');
      if (!freshTimestamp(item[key], now, maxAgeMs)) throw Error('Stale snapshot');
    }
    if (!rootStamps.length && !itemStamps.length) throw Error('Stale snapshot');
    if (
      typeof item.id !== 'string' ||
      typeof item.revision !== 'string' ||
      !item.revision.trim() ||
      /[\r\n]/.test(item.revision) ||
      snapshots.has(item.id) ||
      sources.get(item.id)?.provider !== 'snapshot'
    ) {
      throw Error('Invalid snapshot');
    }
    snapshots.set(item.id, item.revision);
  }
  return snapshots;
}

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

export async function observe(s, env, fetcher, snapshots, getToken) {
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
  const token = getToken ? await getToken() : await graphToken(env,fetcher);
  const item = await request(fetcher,'https://graph.microsoft.com/v1.0/drives/'+encodeURIComponent(s.drive)+
    '/items/'+encodeURIComponent(s.item)+'?$select=id,eTag',{headers:{Authorization:'Bearer '+token}});
  if (item.id !== s.item) throw Error('Unexpected item');
  return item.eTag;
}

const SCAN_CONCURRENCY = 4;

export async function scan(p, sources, snapshots=new Map(), env=process.env, fetcher=fetch) {
  const entries = [...sources.values()];
  const rows = new Array(entries.length);
  let tokenPromise;
  const getToken = () => (tokenPromise ??= graphToken(env, fetcher));
  let cursor = 0;

  async function worker() {
    while (cursor < entries.length) {
      const index = cursor++;
      const s = entries[index];
      let state = 'unavailable', observed;
      try {
        const value = await observe(s, env, fetcher, snapshots, getToken);
        if (typeof value === 'string' && value.trim() && value.length < 512 && !/[\r\n]/.test(value)) {
          observed = value;
          state = observed === s.revision ? 'unchanged' : 'changed';
        }
      } catch { /* Never log response bodies, headers or authentication errors. */ }
      const ids = affected(p.edges,['source:'+s.id]).filter(key=>p.nodes.get(key)?.kind !== 'source');
      const files = ids.map(key=>p.nodes.get(key).rel);
      rows[index] = {id:s.id,owner:s.owner,baseline:s.revision,observed,state,files};
    }
  }

  await Promise.all(Array.from({ length: Math.min(SCAN_CONCURRENCY, entries.length) }, () => worker()));
  return rows;
}

async function main() {
  process.chdir(fileURLToPath(new URL('../',import.meta.url)));
  clearReports('sources.json', 'source-review.md');
  const p = inspect('.');
  if (p.findings.some(f=>f.severity==='error')) throw Error('Resolve workspace errors first');
  const sources = registry('.');
  const snapshots = process.env.SYNC_SNAPSHOT ? loadSnapshot(process.env.SYNC_SNAPSHOT, sources) : new Map();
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
