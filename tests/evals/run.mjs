// Runs the evaluation described in README.md. Finished steps are kept, so the same command continues an interrupted run.
//   node tests/evals/run.mjs <results folder> --model NAME [--starter <checkout at a release tag>] [--repeats 3] [--parallel 2] [--only setup|skills] [--agent claude|antigravity]
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { agents, converse, planted } from './agents.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const { values: options, positionals: [folder] } = parseArgs({ allowPositionals: true, options: {
  starter: { type: 'string', default: path.join(here, '../..') }, repeats: { type: 'string', default: '3' },
  parallel: { type: 'string', default: '2' }, only: { type: 'string' }, agent: { type: 'string', default: 'claude' }, model: { type: 'string' }
} });
if (!folder || !options.model) throw Error('Give a results folder and --model');
const results = path.resolve(folder), starter = path.resolve(options.starter), agent = agents[options.agent], { model } = options;
fs.mkdirSync(results, { recursive: true });

const text = file => fs.readFileSync(path.join(here, 'project', file), 'utf8');
const fill = source => source.replace(/\{\{(\w+)\}\}/g, (_, name) => planted[name]);
const { prompt: ask, questions } = JSON.parse(text('5-questions.json'));
const steps = ['1-onboarding.txt', '2-workflow.txt', '3-decision.txt', '4-changes.txt'].map(file => ({ prompt: fill(text(file) + text('ending.txt')) }));
steps.push({ prompt: ask + '\n\n' + questions.map(q => `${q.id}: ${q.ask}`).join('\n'),
  schema: { type: 'object', required: questions.map(q => q.id), properties: Object.fromEntries(questions.map(q => [q.id, { type: 'string', description: q.ask }])) } });
/** Which step each evaluated skill belongs to. */
const skills = { 'init-workspace': 1, 'workflow-doc': 2, 'impact-analysis': 4 };

const run = (cwd, command, ...args) => execFileSync(command, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 28 });
const git = (cwd, ...args) => run(cwd, 'git', '-c', 'user.name=Evaluation', '-c', 'user.email=evaluation@example.invalid', ...args).trim();
const save = (cwd, name) => { git(cwd, 'add', '-A'); git(cwd, 'commit', '-q', '--allow-empty', '-m', name); git(cwd, 'tag', '-f', name); };

const setups = {
  workspace(dir) {
    run(starter, 'npm', 'run', '-s', 'workspace:create', '--', dir, '--name', 'Tidewater Invoices');
    git(dir, 'init', '-q', '-b', 'main');
    run(dir, 'npm', 'ci', '--ignore-scripts');
  },
  folder(dir) {
    fs.mkdirSync(dir);
    git(dir, 'init', '-q', '-b', 'main');
    fs.writeFileSync(path.join(dir, 'AGENTS.md'), 'Keep the architecture documents for this project in this folder.\n');
    fs.writeFileSync(path.join(dir, 'CLAUDE.md'), '@AGENTS.md\n');
  }
};

/** Remove one skill and every mention of it. The files that the tools copy from stay. */
function withoutSkill(dir, name) {
  const skill = path.join(dir, '.agents/skills', name);
  for (const part of ['SKILL.md', 'references']) fs.rmSync(path.join(skill, part), { recursive: true, force: true });
  if (!fs.readdirSync(skill).length) fs.rmdirSync(skill);
  fs.rmSync(path.join(dir, '.claude/skills', name), { force: true });
  for (const file of git(dir, 'ls-files', '*.md').split('\n').filter(f => fs.existsSync(path.join(dir, f)))) {
    const before = fs.readFileSync(path.join(dir, file), 'utf8');
    if (!before.includes(name) || file.startsWith('docs/') || file.startsWith('architecture/')) continue;
    const after = before.split('\n').flatMap(line => {
      if (!line.includes(name)) return [line];
      if (!line.startsWith('|')) return [line.split(/(?<=\.)\s+/).filter(sentence => !sentence.includes(name)).join(' ')];
      const rest = line.replace('`' + name + '`, ', '').replace(', `' + name + '`', '');
      return rest.includes(name) ? [] : [rest];
    });
    fs.writeFileSync(path.join(dir, file), after.join('\n'));
  }
  run(dir, 'npm', 'run', '-s', 'check');
}

async function step(project, number, name = 'step-' + number) {
  const { dir, id } = project, file = path.join(results, id, name + '.json');
  if (fs.existsSync(file)) return;
  const start = git(dir, 'rev-parse', 'HEAD');
  for (let attempt = 1; ; attempt++) {
    await agent.ready();
    const result = await converse(options.agent, dir, { ...steps[number - 1], model }, path.join(results, id, `${name}-${attempt}.ndjson`));
    const changed = git(dir, 'status', '--porcelain') !== '';
    if (result.status === 'SUCCESS') {
      if (number === 5) { git(dir, 'reset', '-q', '--hard', start); git(dir, 'clean', '-fdq'); } else save(dir, name);
      fs.writeFileSync(file, JSON.stringify({ id, number, attempt, changed, agent: options.agent, model, ...result }, null, 1));
      console.log(new Date().toLocaleTimeString(), id, name, Math.round(result.seconds) + 's', 'skills: ' + result.skills.join(', '), result.outside.length ? 'OUTSIDE ' + result.outside.length : '');
      return;
    }
    console.log(id, name, 'attempt', attempt, result.status);
    git(dir, 'reset', '-q', '--hard', start); git(dir, 'clean', '-fdq');
    // A reached limit is not the agent's failure.
    if (await agent.recover(result)) attempt--;
    else if (attempt === 3) throw Error(`${id} ${name} failed three times`);
  }
}

/** Each project gets a parent folder of its own, so that an agent that looks around finds nothing. */
function project(id, make) {
  const home = path.join(results, id), pointer = path.join(home, 'project.txt');
  if (fs.existsSync(pointer)) return { id, dir: fs.readFileSync(pointer, 'utf8') };
  fs.mkdirSync(home, { recursive: true });
  const dir = path.join(path.dirname(results), 'runs', crypto.randomBytes(5).toString('hex'), 'tidewater-invoices');
  fs.mkdirSync(path.dirname(dir), { recursive: true });
  make(dir);
  save(dir, 'step-0');
  fs.writeFileSync(pointer, dir);
  return { id, dir };
}

async function main() {
  const repeats = Array.from({ length: Number(options.repeats) }, (_, i) => i + 1), jobs = [];
  if (options.only !== 'skills') for (const n of repeats) for (const setup of Object.keys(setups)) {
    jobs.push(async () => {
      const p = project(`${setup}-${n}`, setups[setup]);
      for (let number = 1; number <= steps.length; number++) await step(p, number);
    });
  }
  const pairs = [];
  // The run with the skill is the same step of the workspace run. Both start from the same commit.
  if (options.only !== 'setup') for (const n of repeats) for (const [skill, number] of Object.entries(skills)) {
    pairs.push(async () => {
      const source = project(`workspace-${n}`, setups.workspace).dir;
      const p = project(`without-${skill}-${n}`, dir => {
        run(path.dirname(dir), 'git', 'clone', '-q', '--no-tags', source, dir);
        git(dir, 'reset', '-q', '--hard', git(source, 'rev-parse', `step-${number - 1}^{commit}`));
        git(dir, 'remote', 'remove', 'origin');
        run(dir, 'npm', 'ci', '--ignore-scripts');
        withoutSkill(dir, skill);
      });
      await step(p, number);
    });
  }
  const failed = [];
  for (const queue of [jobs, pairs]) {
    await Promise.all(Array.from({ length: Number(options.parallel) }, async () => {
      while (queue.length) await queue.shift()().catch(error => { failed.push(error.message); console.error(error.message); });
    }));
  }
  console.log(failed.length ? failed.length + ' failed' : 'All runs finished');
  process.exitCode = failed.length ? 1 : 0;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
