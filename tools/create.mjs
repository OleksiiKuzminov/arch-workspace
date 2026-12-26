import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { stringify } from 'yaml';
import { linkSkills, validateCatalog } from './validate-catalog.mjs';
import { runWorkspace } from './workspace.mjs';

// Left out of a project. Upgrades read this list from the baseline record and skip the same paths.
export const omitted = ['README.md', 'examples/', 'tests/', '.github/workflows/pages.yml',
  'architecture/adrs/0002-optional-documentation-viewer.md', 'architecture/adrs/0003-mark-harmless-lines.md'];
const readme = '.agents/skills/init-workspace/assets/README.md.in';
const usage = `Create a clean project from this starter: npm run workspace:create -- <folder> [--name "<project name>"]

  npm run workspace:create -- ../my-project --name "My project"

The folder must be new or empty and outside the starter.`;
const stat = file => fs.lstatSync(file, { throwIfNoEntry: false });

function git(root, args, { index, input } = {}) {
  return execFileSync('git', ['-C', root, ...args], {
    input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'], maxBuffer: 32 * 1024 * 1024,
    env: { ...process.env, ...(index && { GIT_INDEX_FILE: index }) }
  });
}

function starterCommit(root) {
  const mark = ['.workspace-base.json', 'workspace.yaml'].find(file => stat(path.join(root, file)));
  if (mark) {
    throw Error('Run this from the starter, not from a project copy. This folder contains ' + mark +
      (mark === 'workspace.yaml' ? '.\nIf this is the starter and workspace:init was run here by mistake, remove the files it created. git status lists them.' : '.'));
  }
  let top;
  try { top = git(root, ['rev-parse', '--show-toplevel']).trim(); } catch { /* Not a checkout. */ }
  if (!top || fs.realpathSync.native(top) !== root) {
    throw Error('This folder is not a Git checkout of the starter, so its exact version is unknown.\n' +
      'A ZIP download does not work here. Get the starter with git clone and run the command there.');
  }
  if (git(root, ['status', '--porcelain', '--untracked-files=no'])) {
    throw Error('The starter has uncommitted changes. Commit or stash them, so the project records an exact version');
  }
  return git(root, ['rev-parse', 'HEAD']).trim();
}

function emptyTarget(root, folder) {
  if (!folder) throw Error('Supply a target folder: npm run workspace:create -- ../my-project');
  const wanted = path.resolve(folder);
  const parent = path.dirname(wanted);
  if (!fs.statSync(parent, { throwIfNoEntry: false })?.isDirectory()) throw Error('Create the parent folder first: ' + parent);
  const target = path.join(fs.realpathSync.native(parent), path.basename(wanted));
  const rel = path.relative(root, target);
  if (rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel)) {
    throw Error('Choose a target folder outside the starter');
  }
  const entry = stat(target);
  if (entry && !entry.isDirectory()) throw Error('Target exists and is not a folder: ' + target);
  const found = entry ? fs.readdirSync(target).filter(name => name !== '.git') : [];
  if (found.length) {
    throw Error('Target folder is not empty: ' + target + '\nIt contains ' + found.slice(0, 3).join(', ') + (found.length > 3 ? ' and more' : '') +
      '. Choose a new folder, or a repository created without a README, license or other files.');
  }
  return { target, existed: Boolean(entry) };
}

export function create({ root, folder, name, today = new Date().toISOString().slice(0, 10) }) {
  if (name !== undefined && (!name.trim() || /\p{Cc}/u.test(name))) throw Error('Supply a single-line project name');
  const commit = starterCommit(root);
  const { target, existed } = emptyTarget(root, folder);
  const { version } = JSON.parse(git(root, ['show', 'HEAD:starter.json']));
  const inTarget = file => path.join(target, file);
  const edit = (file, change) => fs.writeFileSync(inTarget(file), change(fs.readFileSync(inTarget(file), 'utf8')));
  const started = process.cwd();
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'arch-index-'));
  try {
    fs.mkdirSync(target, { recursive: true });
    // Export committed files through a temporary index. This keeps symlinks and leaves the starter's index alone.
    const index = path.join(tmp, 'index');
    const kept = git(root, ['ls-tree', '-r', '-z', '--name-only', 'HEAD']).split('\0')
      .filter(file => file && !omitted.some(skip => skip.endsWith('/') ? file.startsWith(skip) : file === skip));
    git(root, ['read-tree', 'HEAD'], { index });
    git(root, ['checkout-index', '-z', '--stdin', '--prefix=' + target + path.sep], { index, input: kept.join('\0') + '\0' });

    const title = name?.trim() || path.basename(target);
    fs.writeFileSync(inTarget('README.md'), fs.readFileSync(inTarget(readme), 'utf8').replace('{{name}}', () => title), { flag: 'wx' });
    process.chdir(target);
    linkSkills();
    runWorkspace('init');
    if (name) {
      edit('workspace.yaml', text => text.replace('  name: null', () => '  name: ' + stringify(title, { lineWidth: 0 }).trim()));
    }
    // The project starts these two pages today. Their review clock should not begin with the starter's date.
    for (const file of ['docs/context.md', 'docs/open-questions.md']) {
      edit(file, text => text.replace(/^last-reviewed: .*$/m, 'last-reviewed: ' + today));
    }
    // The exported indexes still list what was left out.
    if (!validateCatalog({ write: true })) throw Error('The new project did not pass its own check');
    fs.writeFileSync(inTarget('.workspace-base.json'), JSON.stringify({ commit, version, omitted }, null, 2) + '\n', { flag: 'wx' });
  } catch (error) {
    process.chdir(started);
    // The folder was new or empty, so everything except .git came from this run.
    if (!existed) fs.rmSync(target, { recursive: true, force: true });
    else for (const entry of fs.readdirSync(target)) {
      if (entry !== '.git') fs.rmSync(inTarget(entry), { recursive: true, force: true });
    }
    throw error;
  } finally {
    process.chdir(started);
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  const onMain = git(root, ['for-each-ref', '--contains', commit, 'refs/heads/main', 'refs/remotes/origin/main']) !== '';
  return { target, commit, version, onMain, git: Boolean(stat(inTarget('.git'))) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const { values, positionals } = parseArgs({ allowPositionals: true, options: {
      name: { type: 'string' }, help: { type: 'boolean', short: 'h' }
    } });
    if (values.help) {
      console.log(usage);
      process.exit();
    }
    if (positionals.length > 1) throw Error('Supply one target folder. Quote a path that contains spaces');
    // npm runs scripts from the package root. Resolve a relative target from where the command was typed.
    if (process.env.npm_lifecycle_event === 'workspace:create' && process.env.INIT_CWD) process.chdir(process.env.INIT_CWD);
    const root = fs.realpathSync.native(fileURLToPath(new URL('../', import.meta.url)));
    const made = create({ root, folder: positionals[0], name: values.name });
    console.log('\nCreated a project in ' + made.target);
    console.log('Starter version ' + made.version + ', commit ' + made.commit);
    if (!made.onMain) {
      console.log('This commit is not on the starter\'s main branch. Later upgrades need a target that descends from it.');
    }
    const typed = positionals[0];
    console.log('\nNext steps:');
    console.log('  cd ' + (/[^\p{L}\p{N}_.\/\\:-]/u.test(typed) ? '"' + typed + '"' : typed));
    if (!made.git) console.log('  git init -b main');
    console.log('  npm ci --ignore-scripts\n  npm run check\n  git add -A\n  git commit -m "Create project workspace"');
    console.log('\nThen open the project folder in your AI agent and say:\n  Use init-workspace to interview me about this project.');
  } catch (error) {
    console.error(error.stderr?.length ? 'Could not read or export the starter commit. ' + error.stderr.trim() : error.message);
    if (['EPERM', 'EACCES'].includes(error.code)) {
      console.error('If an AI agent ran this, its sandbox may only allow changes in the starter folder. Approve the command, or run it in your own terminal.');
    }
    process.exitCode = 1;
  }
}
