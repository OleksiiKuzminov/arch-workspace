import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { managed } from '../tools/upgrade.mjs';
import { fileLink } from '../viewer/src/lib/files.mjs';
import { search } from '../viewer/src/lib/search.mjs';
import { loadProject, loadWorkspaces } from '../viewer/src/lib/workspace.mjs';

const repo = fileURLToPath(new URL('../', import.meta.url));
const example = path.join(repo, 'examples/release-review');

/** A copy of the fictional example as its own repository root, with files changed or added. */
function workspace(t, changes = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'arch-viewer-'));
  const before = process.cwd();
  t.after(() => { process.chdir(before); fs.rmSync(dir, { recursive: true, force: true }); });
  fs.cpSync(example, dir, { recursive: true });
  for (const [file, content] of Object.entries(changes)) {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), typeof content === 'function' ? content(fs.readFileSync(path.join(dir, file), 'utf8')) : content);
  }
  process.chdir(dir);
  return dir;
}
const page = (id, text, extra = '') => `---\nid: ${id}\nowner: Team\nstatus: draft\nlast-reviewed: 2026-12-25\n${extra}---\n\n# ${id}\n\n${text}\n`;
const load = options => loadProject('.', { today: '2026-12-25', ...options });

test('shows links in both directions, with questions apart', t => {
  workspace(t);
  const { records } = load();
  assert.deepEqual(records['register-read'].links.sort(), ['diagram:docs/integrations/register/sequence.mmd', 'register']);
  assert.ok(records.register.from.includes('register-read'));
  // One link is in the text, the other is a blocker in the capability file.
  assert.deepEqual(records.register.questions, ['Q1']);
  assert.deepEqual(records['check-release'].questions, ['Q1']);
  assert.ok(['register', 'check-release'].every(id => records.Q1.from.includes(id)));
  assert.deepEqual(records['check-release'].sources, [{ id: 'DEMO-1', revision: '1' }]);
});

test('draws fenced diagrams and linked diagram files inside the document', t => {
  workspace(t);
  const { records } = load();
  assert.match(records['release-check'].html, /<pre class="mermaid">flowchart TD/);
  assert.match(records['register-read'].html, /<pre class="mermaid">sequenceDiagram[\s\S]*<figcaption>/);
  assert.doesNotMatch(records['register-read'].html, /Current sequence/);
});

test('follows the review rules of the health check', t => {
  workspace(t, {
    'docs/late.md': page('late', 'Old.').replace('2026-12-25', '2026-09-08'),
    'docs/soon.md': page('soon', 'Nearly.', 'review-interval-days: 7\n'),
    'docs/gone.md': page('gone', 'Retired.').replace('2026-12-25', '2020-01-01').replace('draft', 'retired')
  });
  const { feeds, records, health } = load();
  assert.deepEqual(feeds.due.map(r => [r.id, r.when, r.late]), [['late', '18 days overdue', true], ['soon', 'Due in 7 days', false]]);
  assert.equal(records.late.when.text, 'Review overdue since 7 Dec');
  assert.deepEqual(health.filter(f => f.category === 'freshness').map(f => f.record), ['late']);
  assert.deepEqual(load({ today: '2027-01-01' }).feeds.due.map(r => r.when).slice(0, 2), ['25 days overdue', 'Due today']);
});

test('lists open questions, waiting decisions and records the checks reject', t => {
  workspace(t, {
    'docs/open-questions.md': text => text + '| Q2 | Settled? | Team | - | - | Closed (ADR-0001) | Yes, by `Q1`. |\n',
    'docs/loose.md': page('loose', 'Open question: who owns this?'),
    'docs/broken.md': '# No front matter\n'
  });
  const { feeds, records, health } = load();
  assert.deepEqual(feeds.open.map(r => r.id), ['Q1', 'loose']);
  assert.equal(records.Q2.status, 'answered');
  assert.equal(records.Q2.line, 13);
  assert.deepEqual(feeds.decide.map(r => r.id), ['ADR-0001']);
  assert.ok(health.some(f => f.rel === 'docs/broken.md' && f.record === null && f.severity === 'error'));
  assert.ok(health.some(f => f.record === 'Q1'));
});

test('keeps a question that shares its ID with a document', t => {
  workspace(t, { 'docs/q1.md': page('Q1', 'A page.') });
  const { records } = load();
  assert.equal(records.Q1.kind, 'page');
  assert.equal(records['question:Q1'].kind, 'question');
  assert.deepEqual(records.register.questions, ['question:Q1']);
});

test('never passes raw HTML or files outside the repository to the page', t => {
  const dir = workspace(t, {
    'docs/hostile.md': page('hostile', [
      '<script>alert(1)</script>', 'Text <img src=x onerror=alert(1)> and <b onclick="x()">bold</b><br>next <!-- note -->',
      '[a](javascript:alert(1)) [b](../../../../etc/hosts) [c](../../outside.md "t") ![p](../../outside.png) ![r](https://example.invalid/p.png)',
      '[d](../README.md) [e](https://example.invalid/x?a="b)', '```mermaid\ngraph TD\nA["<img src=x onerror=alert(1)>"]\n```'
    ].join('\n\n')),
    'docs/title.md': page('title', 'x').replace('# title', '# <img src=x onerror=alert(1)>')
  });
  const outside = path.join(path.dirname(dir), 'outside.md');
  fs.writeFileSync(outside, 'x');
  t.after(() => fs.rmSync(outside, { force: true }));
  const { records } = load();
  const { html } = records.hostile;
  assert.doesNotMatch(html, /<(?:script|img|b)[\s>]/);
  assert.doesNotMatch(html, /href="javascript|etc\/hosts"|data-open="[^"]*\.\.|note -->/);
  assert.match(html, /<br>next/);
  assert.match(html, /data-open="README\.md"/);
  assert.match(html, /href="https:\/\/example\.invalid\/[^"]*" target="_blank" rel="noreferrer"/);
  assert.doesNotMatch(JSON.stringify(records).replaceAll(JSON.stringify(records.title.title), ''), new RegExp(dir));
});

test('inlines local images and names the ones it leaves out', t => {
  workspace(t, { 'docs/pic.md': page('pic', '![A map](map.svg) ![Gone](gone.png)'), 'docs/map.svg': '<svg xmlns="http://www.w3.org/2000/svg"/>' });
  const { html } = load().records.pic;
  assert.match(html, /<img src="data:image\/svg\+xml;base64,[^"]+" alt="A map">/);
  assert.match(html, /Image not shown: Gone/);
});

test('links files to GitHub in a published copy', t => {
  workspace(t, { 'docs/files.md': page('files', '[Read me](../README.md)') });
  assert.match(load().records.files.html, /<a class="file" href="#" data-open="README\.md">/);
  const github = 'https://github.example/team/repo/blob/main';
  const { records } = load({ github, base: '/repo/' });
  assert.match(records.files.html, new RegExp(`<a class="file" href="${github}/README\\.md" target="_blank" rel="noreferrer">`));
  assert.ok(Object.values(records).every(r => r.href.startsWith('/repo/') && !r.html.includes('data-open')));
  assert.equal(fileLink(github, 'docs/open questions.md', 12).href, github + '/docs/open%20questions.md?plain=1#L12');
});

test('puts uncommitted edits first in recent changes, then follows Git history', t => {
  const dir = workspace(t);
  const git = (...args) => execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false', ...args], { cwd: dir, stdio: 'ignore' });
  const { recent } = load().feeds;
  assert.ok(recent.every(r => /^(Reviewed 25 Dec|)$/.test(r.when)), 'works without Git');
  git('init'); git('add', '-A'); git('commit', '-m', 'Add everything');
  fs.appendFileSync('docs/context.md', '\nMore.\n'); git('commit', '-am', 'Extend the context');
  fs.appendFileSync('docs/systems/register.md', '\nEdit.\n');
  const [first, second, third] = load().feeds.recent;
  assert.deepEqual([first.id, first.when], ['register', 'Just now']);
  assert.deepEqual([second.id, second.text], ['demo-context', 'Extend the context']);
  assert.equal(third.text, 'Add everything');
});

test('reads the repository it ships in, and keeps projects apart', t => {
  const before = process.cwd();
  t.after(() => process.chdir(before));
  process.chdir(repo);
  const projects = loadWorkspaces();
  assert.equal(projects[0].home, '/');
  assert.ok(projects[0].records['ADR-0001'].html.length > 0);
  for (const p of projects) for (const r of Object.values(p.records)) {
    assert.ok(r.href.startsWith(p.home), r.href);
    for (const id of [...r.links, ...r.from, ...r.questions]) assert.ok(p.records[id], id);
  }
});

test('searches titles first, then details, then text', t => {
  workspace(t, { 'docs/sandbox.md': page('sandbox', 'Nothing else.'), 'docs/notes.md': page('notes', 'First.\n\n| Name | Use |\n| --- | --- |\n| Sandbox | Trials & tests |') });
  const { records } = load();
  const all = Object.values(records), text = Object.fromEntries(all.map(r => [r.id, r.text]));
  const find = query => search(query, all, text);
  assert.deepEqual(find('SANDBOX').map(r => r.id).slice(0, 2), ['sandbox', 'Q1']);
  assert.equal(find('sandbox trials')[0].text, 'First. · Name · Use · Sandbox · Trials & tests');
  assert.ok(find('identity register').some(r => r.id === 'Q1'), 'every word may match in a different place');
  assert.deepEqual(find('  '), []);
  assert.deepEqual(find('no such words'), []);
  assert.doesNotMatch(JSON.stringify(text), /<\/|&(?:amp|lt|quot);|\u2060/);
});

test('upgrades can deliver every viewer file', () => {
  assert.equal(managed.test('.github/workflows/pages.yml'), false, 'a project must not receive the workflow that publishes a site');
  const files = execFileSync('git', ['ls-files', 'viewer', 'tools/viewer.mjs'], { cwd: repo, encoding: 'utf8' }).trim().split('\n');
  assert.ok(files.length > 20);
  // workspace:upgrade refuses other characters, so a route file cannot be called [slug].astro.
  assert.deepEqual(files.filter(file => !managed.test(file) || !/^[\w./-]+$/.test(file)), []);
  // An upgraded project has these files but not the starter's newer records.
  const guide = fs.readFileSync(path.join(repo, 'viewer/README.md'), 'utf8');
  assert.doesNotMatch(guide, /\]\((?!https?:|#)/, 'the viewer guide links to a file that an upgraded project may not have');
});

test('shows a question in lists without its Markdown marks', t => {
  workspace(t, {
    'docs/open-questions.md': text => text + '| Q2 | Does [`crm`](systems/register.md) keep *old* rows? | Team | - | Ask in `#crm` | open | |\n'
  });
  const { Q2 } = load().records;
  assert.equal(Q2.title, 'Does crm keep old rows?');
  assert.equal(Q2.summary, 'Next: Ask in #crm');
});
