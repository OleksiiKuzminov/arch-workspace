import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { execFileSync, spawnSync } from 'node:child_process';
import { upgrade } from '../tools/upgrade.mjs';

function git(dir,...args) {
  return execFileSync('git',['-C',dir,'-c','user.name=Example','-c','user.email=test@example.invalid',
    '-c','commit.gpgsign=false',...args],{encoding:'utf8'}).trim();
}
function put(dir,file,text) {
  fs.mkdirSync(path.dirname(path.join(dir,file)),{recursive:true});
  fs.writeFileSync(path.join(dir,file),text+'\n');
}
function commit(dir) {
  git(dir,'add','.');
  git(dir,'commit','-qm','fixture');
  return git(dir,'rev-parse','HEAD');
}
function fixture(t) {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(),'starter-upgrade-'));
  t.after(()=>fs.rmSync(parent,{recursive:true,force:true}));
  const project = path.join(parent,'project'), repo = path.join(parent,'source');
  for (const dir of [repo,project]) {
    fs.mkdirSync(dir);
    git(dir,'init','-q','-b','upgrade/test');
    put(dir,'tools/example.mjs','original');
    put(dir,'.gitignore','node_modules/');
    put(dir,'docs/context.md',dir===project?'project-only':'starter');
    put(dir,'.cursor/mcp.json',dir===project?'local settings':'empty');
    put(dir,'.mcp.json',dir===project?'local claude mcp':'empty');
  }
  commit(project);
  const from = commit(repo);
  put(repo,'tools/example.mjs','updated');
  put(repo,'.gitignore','node_modules/\n/reports/');
  put(repo,'templates/add.md','new');
  put(repo,'docs/context.md','other context');
  put(repo,'.cursor/mcp.json','other settings');
  put(repo,'starter.json','{"name":"arch-workspace","version":"1.0.0"}');
  const to = commit(repo);
  return {project,repo,from,to};
}

test('preview is read-only, apply preserves project data, repeat is a no-op',t=>{
  const opts = fixture(t);
  const read = file=>fs.readFileSync(path.join(opts.project,file),'utf8').trim();
  const preview=upgrade(opts);
  assert.equal(preview.applied,false);
  assert.equal(git(opts.project,'status','--porcelain'),'');
  assert.equal(upgrade({...opts,apply:true}).applied,true);
  assert.equal(read('tools/example.mjs'),'updated');
  assert.equal(read('templates/add.md'),'new');
  assert.match(read('.gitignore'),/reports/);
  assert.equal(read('sources.yaml'),'sources: []');
  assert.equal(read('docs/context.md'),'project-only');
  assert.equal(read('.cursor/mcp.json'),'local settings');
  assert.equal(JSON.parse(read('.workspace-base.json')).commit,opts.to);
  commit(opts.project);
  assert.deepEqual(upgrade({...opts,from:undefined,apply:true}).changes,[]);
  assert.equal(git(opts.project,'status','--porcelain'),'');
  assert.throws(()=>upgrade(opts),/Baseline conflict/);
});

test('local edits, dirty worktrees and deletion plans stop the whole upgrade',t=>{
  const opts = fixture(t);
  put(opts.project,'tools/example.mjs','local override');
  assert.ok(upgrade({...opts,apply:true}).conflicts.includes('Project has uncommitted changes'));
  commit(opts.project);
  assert.deepEqual(upgrade({...opts,apply:true}).conflicts,['tools/example.mjs']);
  fs.unlinkSync(path.join(opts.repo,'tools/example.mjs'));
  opts.to = commit(opts.repo);
  assert.ok(upgrade({...opts,apply:true}).conflicts.includes('tools/example.mjs'));
  assert.ok(!fs.existsSync(path.join(opts.project,'starter.json')));
  assert.equal(git(opts.project,'status','--porcelain'),'');
});

test('a README the project has edited neither blocks an upgrade nor changes',t=>{
  const opts = fixture(t);
  put(opts.repo,'README.md','# Starter');
  opts.from = commit(opts.repo);
  put(opts.project,'README.md','# Payments');
  put(opts.project,'tools/example.mjs','updated');
  put(opts.project,'templates/add.md','new');
  put(opts.project,'.gitignore','node_modules/\n/reports/');
  commit(opts.project);
  put(opts.repo,'README.md','# Starter, next release');
  put(opts.repo,'templates/add.md','newer');
  opts.to = commit(opts.repo);
  const plan = upgrade({...opts,apply:true});
  assert.deepEqual(plan.conflicts,[]);
  assert.equal(plan.applied,true);
  assert.equal(fs.readFileSync(path.join(opts.project,'README.md'),'utf8').trim(),'# Payments');
  assert.equal(JSON.parse(fs.readFileSync(path.join(opts.project,'.workspace-base.json'),'utf8')).commit,opts.to);
});

test('a file that lost its executable bit, as on Windows, is not a local change',t=>{
  const opts = fixture(t);
  git(opts.repo,'update-index','--chmod=+x','tools/example.mjs');
  git(opts.repo,'commit','-qm','executable');
  opts.from = git(opts.repo,'rev-parse','HEAD');
  git(opts.project,'config','core.fileMode','false');
  put(opts.project,'tools/example.mjs','updated');
  commit(opts.project);
  put(opts.repo,'tools/example.mjs','newer');
  git(opts.repo,'config','core.fileMode','false');
  opts.to = commit(opts.repo);
  assert.deepEqual(upgrade(opts).conflicts,[]);
  assert.equal(upgrade({...opts,apply:true}).applied,true);
  assert.equal(fs.readFileSync(path.join(opts.project,'tools/example.mjs'),'utf8').trim(),'newer');
});

test('accepts a release tag and records its commit',t=>{
  const opts = fixture(t);
  git(opts.repo,'tag','-a','v1.0.0','-m','release');
  const plan = upgrade({...opts,to:'v1.0.0',apply:true});
  assert.equal(plan.to,opts.to);
  assert.equal(JSON.parse(fs.readFileSync(path.join(opts.project,'.workspace-base.json'),'utf8')).commit,opts.to);
  assert.throws(()=>upgrade({...opts,from:undefined,to:'v9.9.9'}),/v9\.9\.9.*git fetch --tags/s);
  git(opts.repo,'tag','v3.0.0');
  assert.throws(()=>upgrade({...opts,from:undefined,to:'v3.0.0'}),/v3\.0\.0.*1\.0\.0/s);
});

test('refuses floating revisions, reversed ancestry and writes on main',t=>{
  const opts = fixture(t);
  assert.throws(()=>upgrade({...opts,to:'main'}));
  assert.throws(()=>upgrade({...opts,to:opts.from,from:opts.to}), /descend/);
  git(opts.project,'branch','-m','main');
  assert.throws(()=>upgrade({...opts,apply:true}),/dedicated/);
  assert.equal(git(opts.project,'status','--porcelain'),'');
});

test('propagates managed framework docs and Claude skill links while preserving .mcp.json and local skills', t => {
  const opts = fixture(t);
  // Project has its own custom skill using an underscore name in .agents/skills + .claude/skills
  put(opts.project, '.agents/skills/local_skill/SKILL.md', '---\nname: local_skill\ndescription: Local.\n---\n');
  fs.mkdirSync(path.join(opts.project, '.claude/skills'), { recursive: true });
  fs.symlinkSync('../../.agents/skills/local_skill', path.join(opts.project, '.claude/skills/local_skill'));
  commit(opts.project);

  put(opts.repo, 'docs/glossary.md', 'updated glossary rules');
  put(opts.repo, 'LICENSE', 'MIT updated');
  put(opts.repo, 'CLAUDE.md', '@AGENTS.md\n');
  put(opts.repo, '.agents/skills/rfc-writer/SKILL.md', '---\nname: rfc-writer\ndescription: Draft RFC.\n---\n');
  fs.mkdirSync(path.join(opts.repo, '.claude/skills'), { recursive: true });
  fs.symlinkSync('../../.agents/skills/rfc-writer', path.join(opts.repo, '.claude/skills/rfc-writer'));
  put(opts.repo, '.mcp.json', 'upstream empty mcp');
  opts.to = commit(opts.repo);

  const applied = upgrade({ ...opts, apply: true });
  assert.equal(applied.applied, true);
  assert.equal(fs.readFileSync(path.join(opts.project, 'docs/glossary.md'), 'utf8').trim(), 'updated glossary rules');
  assert.equal(fs.readFileSync(path.join(opts.project, 'LICENSE'), 'utf8').trim(), 'MIT updated');
  assert.equal(fs.readFileSync(path.join(opts.project, 'CLAUDE.md'), 'utf8').trim(), '@AGENTS.md');
  assert.equal(
    fs.realpathSync(path.join(opts.project, '.claude/skills/rfc-writer/SKILL.md')),
    fs.realpathSync(path.join(opts.project, '.agents/skills/rfc-writer/SKILL.md'))
  );
  assert.equal(
    fs.realpathSync(path.join(opts.project, '.claude/skills/local_skill/SKILL.md')),
    fs.realpathSync(path.join(opts.project, '.agents/skills/local_skill/SKILL.md'))
  );
  // Project's own .mcp.json must NEVER be overwritten by starter upgrade
  assert.equal(fs.readFileSync(path.join(opts.project, '.mcp.json'), 'utf8').trim(), 'local claude mcp');
});

test('preserves local registry and custom ignore entries',t=>{
  const opts = fixture(t);
  put(opts.project,'sources.yaml','sources: [] # owned by project');
  put(opts.project,'.gitignore','custom/\n/reports/');
  commit(opts.project);
  assert.equal(upgrade({...opts,apply:true}).applied,true);
  assert.equal(git(opts.project,'diff','--','sources.yaml','.gitignore'),'');
  commit(opts.project);

  // Subsequent starter release adding new .gitignore rules must NOT be silently skipped
  put(opts.repo,'.gitignore','node_modules/\n/reports/\n*.p12\n.secrets/');
  put(opts.repo,'starter.json','{"name":"arch-workspace","version":"1.1.0"}');
  const nextTo = commit(opts.repo);

  const blocked = upgrade({project:opts.project,repo:opts.repo,to:nextTo,apply:true});
  assert.equal(blocked.applied,false,'must not apply upgrade when new .gitignore rules are missing');
  assert.ok(blocked.conflicts.includes('.gitignore'),'expected .gitignore conflict');
  assert.equal(
    JSON.parse(fs.readFileSync(path.join(opts.project,'.workspace-base.json'),'utf8')).version,
    '1.0.0',
    'recorded version must not advance when new .gitignore rules were skipped'
  );

  // Once the project adds the new ignore rules, the upgrade succeeds and advances version
  put(opts.project,'.gitignore','custom/\n/reports/\n*.p12\n.secrets/');
  commit(opts.project);
  const resolved = upgrade({project:opts.project,repo:opts.repo,to:nextTo,apply:true});
  assert.equal(resolved.applied,true);
  assert.equal(
    JSON.parse(fs.readFileSync(path.join(opts.project,'.workspace-base.json'),'utf8')).version,
    '1.1.0'
  );
});

test('files that only the project has never block an upgrade, whatever their name or type',t=>{
  const opts = fixture(t);
  const own = ['templates/our template.md','templates/angebot (größe).md','.agents/skills/our skill/SKILL.md','.github/workflows/deploy [prod].yml'];
  for (const file of own) put(opts.project,file,'ours');
  fs.mkdirSync(path.join(opts.project,'.claude/skills'),{recursive:true});
  fs.symlinkSync('../../docs',path.join(opts.project,'.claude/skills/notes'));
  fs.symlinkSync('../docs/context.md',path.join(opts.project,'templates/context.md'));
  commit(opts.project);
  const plan = upgrade({...opts,apply:true});
  assert.deepEqual(plan.conflicts,[]);
  assert.equal(plan.applied,true);
  for (const file of own) assert.equal(fs.readFileSync(path.join(opts.project,file),'utf8').trim(),'ours');
  assert.equal(fs.readlinkSync(path.join(opts.project,'.claude/skills/notes')).replaceAll('\\','/'),'../../docs');
});

test('a project link in place of a starter file or folder is a named conflict',t=>{
  const opts = fixture(t);
  const outside = path.join(path.dirname(opts.project),'outside');
  fs.mkdirSync(outside);
  fs.symlinkSync(outside,path.join(opts.project,'templates'));
  fs.rmSync(path.join(opts.project,'tools/example.mjs'));
  fs.symlinkSync('../docs/context.md',path.join(opts.project,'tools/example.mjs'));
  commit(opts.project);
  const plan = upgrade({...opts,apply:true});
  assert.equal(plan.applied,false);
  assert.deepEqual(plan.conflicts.sort(),['templates','tools/example.mjs']);
  assert.deepEqual(fs.readdirSync(outside),[]);
  assert.equal(git(opts.project,'status','--porcelain'),'');
});

test('an unsupported file in the starter release is named',t=>{
  const opts = fixture(t);
  put(opts.repo,'templates/new template.md','new');
  opts.to = commit(opts.repo);
  assert.throws(()=>upgrade(opts),/templates\/new template\.md/);
});

test('the command prints a readable preview, and JSON on request',t=>{
  const opts = fixture(t);
  const run = (...args)=>spawnSync(process.execPath,[path.resolve('tools/upgrade.mjs'),'--repo',opts.repo,'--from',opts.from,'--to',opts.to,...args],
    {cwd:opts.project,encoding:'utf8'});
  const preview = run();
  assert.equal(preview.status,0,preview.stderr);
  assert.match(preview.stdout,/Preview only.*nothing was changed/s);
  assert.match(preview.stdout,/change {2}tools\/example\.mjs/);
  assert.match(preview.stdout,/--apply/);
  assert.equal(JSON.parse(run('--json').stdout).to,opts.to);
  put(opts.project,'tools/example.mjs','mine');
  commit(opts.project);
  const blocked = run();
  assert.equal(blocked.status,2);
  assert.match(blocked.stdout,/conflict {2}tools\/example\.mjs/);
  assert.match(blocked.stdout,/Nothing can be applied until/);
});

test('a folder that cannot be written leaves the project untouched',
  {skip:process.platform==='win32' || process.getuid?.()===0},t=>{
    const opts = fixture(t);
    const skill = '.agents/skills/probe/SKILL.md';
    put(opts.repo,skill,'one');
    const from = commit(opts.repo);
    for (const file of ['tools/example.mjs','.gitignore','templates/add.md','starter.json',skill]) {
      put(opts.project,file,git(opts.repo,'show',from+':'+file));
    }
    commit(opts.project);
    put(opts.repo,skill,'two');
    put(opts.repo,'tools/example.mjs','three');
    const to = commit(opts.repo);
    const folder = path.join(opts.project,'.agents/skills/probe');
    fs.chmodSync(folder,0o555);
    try {
      assert.throws(()=>upgrade({project:opts.project,repo:opts.repo,from,to,apply:true}),/Cannot write to \.agents\/skills\/probe.*sandbox/s);
    } finally { fs.chmodSync(folder,0o755); }
    assert.equal(git(opts.project,'status','--porcelain'),'');
  });
