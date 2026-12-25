// Turns the workspace into the data the screens show. This is the only file that touches the repository, and it only reads.
// Records, links, review dates and findings come from the workspace's own tools, so the viewer agrees with `npm run health`.
// Like those tools, it expects the repository root as the current directory.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { inspect } from '../../../tools/health.mjs';
import { cleanCell, parseTable, registry } from '../../../tools/knowledge.mjs';
import { read, roots } from '../../../tools/project.mjs';
import { capabilityHtml, capabilitySummary } from './capability.mjs';
import { sayDate } from './date.mjs';
import { fileLink } from './files.mjs';
import { groupOf, kindName, KINDS, label } from './kinds.mjs';
import { escape, figure, inline, plainText, recordLink, render } from './markdown.mjs';

const REGISTER = 'docs/open-questions.md';
const day = 86400000;
const posix = path.posix;
const body = source => source.replaceAll('\r\n', '\n').replace(/^---\n[\s\S]*?\n---\n/, '');
const days = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / day);
const imageTypes = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.svg': 'image/svg+xml' };

/** When each file last changed, newest first, with the commit subject. Empty outside a Git checkout. */
function changes() {
  const git = (...args) => execFileSync('git', ['-c', 'core.quotepath=off', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 * 1024 * 1024 });
  const last = new Map();
  try {
    const prefix = git('rev-parse', '--show-prefix').trim();
    for (const entry of git('status', '--porcelain', '-z', '--no-renames', '--untracked-files=all', '--', '.').split('\0').filter(Boolean)) {
      last.set(entry.slice(3 + prefix.length), { order: -1, text: 'Changed on this computer, not committed yet.' });
    }
    git('log', '-z', '--relative', '--name-only', '--no-renames', '--format=%x01%cs%x02%s%x02', '--', '.').split('\x01').slice(1).forEach((commit, order) => {
      const [date, text, names] = commit.split('\x02');
      for (const name of names.split('\0').map(n => n.replace(/^\n/, '')).filter(Boolean)) {
        if (!last.has(name)) last.set(name, { order, date, text });
      }
    });
  } catch { /* No Git, no commits yet, or not a checkout. */ }
  return last;
}

function questions(root) {
  const file = path.join(root, REGISTER);
  if (!fs.existsSync(file)) return [];
  const lines = read(file).split(/\r?\n/);
  return parseTable(read(file)).map((row, i) => {
    const id = cleanCell(row[0]) || 'row-' + (i + 1);
    const closed = /^(closed|resolved|answered|done)$/i.test(row[5] ?? '');
    return {
      id, kind: 'question', rel: REGISTER, title: plainText(row[1]) || id, owner: row[2], status: closed ? 'answered' : 'open',
      blocks: row[3], next: row[4], answer: row[6], line: lines.findIndex(l => l.startsWith('|') && cleanCell(l.split('|')[1]) === id) + 1
    };
  });
}

function diagramTitle(rel, source) {
  const named = /^---\n[\s\S]*?^title:\s*(.+)$[\s\S]*?\n---/m.exec(source)?.[1];
  if (named) return named.trim().replace(/^(["'])(.*)\1$/, '$2');
  const folder = posix.basename(posix.dirname(rel)), name = posix.basename(rel, '.mmd');
  return label(folder === 'diagrams' ? name : folder + ' ' + name);
}

export function loadProject(root, { today = new Date().toISOString().slice(0, 10), base = '/', github = '', log = changes() } = {}) {
  const slug = root === '.' ? '' : root.split(path.sep).join('/') + '/';
  const home = base + slug;
  const file = rel => slug + rel;
  const { nodes, edges, findings } = inspect(root, today);
  const readme = path.join(root, 'README.md');
  const name = (fs.existsSync(readme) && /^#\s+(.+)$/m.exec(read(readme))?.[1].trim()) || path.basename(path.resolve(root));

  // Records, before links and text
  const records = new Map();
  const add = r => {
    const group = groupOf(r.kind);
    const at = r.kind === 'diagram' ? r.rel.replace(/\.mmd$/, '') : r.id;
    const late = Boolean(r.due) && r.due <= today;
    const left = r.due ? days(today, r.due) : null;
    records.set(r.id, {
      ...r, group: group.path, kindName: kindName(r.kind), statusName: r.status ? label(r.status) : '',
      href: home + group.path + '/' + at.split('/').map(encodeURIComponent).join('/') + '/',
      file: file(r.rel), late, left,
      when: r.kind === 'question' ? { text: r.status === 'open' ? 'Not answered yet' : 'Answered', late: false }
        : r.due ? { text: late ? 'Review overdue since ' + sayDate(r.due, today) : 'Next review ' + sayDate(r.due, today), late } : { text: '', late: false },
      links: [], from: [], questions: [], sources: [], headings: [], html: '', summary: '', text: ''
    });
  };
  for (const n of nodes.values()) {
    if (n.kind === 'source') continue;
    const source = n.kind === 'diagram' ? read(path.join(root, n.rel)).replaceAll('\r\n', '\n') : '';
    add({
      id: n.id, kind: n.kind ?? 'page', rel: n.rel, status: n.status, owner: n.owner, reviewed: n['last-reviewed'], due: n.due, data: n, source,
      title: n.kind === 'diagram' ? diagramTitle(n.rel, source) : String(n.title ?? n.name ?? n.id).replaceAll('`', '').replace(new RegExp('^' + n.id + ':\\s*', 'i'), '')
    });
  }
  const asked = new Map();
  for (const q of questions(root)) {
    // A question may share its ID with a document. Keep both.
    const id = nodes.has(q.id) ? 'question:' + q.id : q.id;
    asked.set(q.id, id);
    add({ ...q, id, name: q.id });
  }

  // Links in both directions
  const byFile = new Map([...records.values()].filter(r => r.kind !== 'question').map(r => [r.rel, r.id]));
  const register = byFile.get(REGISTER);
  const connect = (from, to) => {
    if (from === to || !records.has(from) || !records.has(to)) return;
    const a = records.get(from), b = records.get(to), list = b.kind === 'question' ? a.questions : a.links;
    if (!list.includes(to)) list.push(to);
    if (!b.from.includes(from)) b.from.push(from);
  };
  let sources = new Map();
  try { sources = registry(root); } catch { /* Reported as a finding. */ }
  for (const [from, to] of edges) {
    if (to.startsWith('source:')) records.get(from)?.sources.push({ id: to.slice(7), revision: sources.get(to.slice(7))?.revision });
    else if (to !== register) connect(from, to);
  }
  const known = [...asked.keys()].filter(id => /^[\w-]+$/.test(id)).sort((a, b) => b.length - a.length);
  const mention = known.length ? new RegExp('(?<![\\w-])(' + known.join('|') + ')(?![\\w-])', 'g') : null;

  function environment(r) {
    const folder = posix.dirname(r.rel);
    // Paths are relative to the document. They may leave an example, but never the repository.
    const locate = href => {
      try {
        const [target, hash] = href.split('#');
        const rel = target ? posix.join(folder, decodeURIComponent(target.split('?')[0])) : r.rel;
        const real = fs.realpathSync(path.join(root, rel)), inside = path.relative(fs.realpathSync('.'), real);
        return inside.startsWith('..') || path.isAbsolute(inside) ? {} : { rel: rel.replace(/\/$/, ''), real, inside, hash: hash ? '#' + hash : '' };
      } catch { return {}; }
    };
    return {
      fileAttrs: f => Object.entries(fileLink(github, f)).map(([name, value]) => `${name}="${escape(value)}"`).join(' '),
      link(href, text) {
        if (/^(https?:|mailto:)/i.test(href) || href.startsWith('#')) return { href };
        const { rel, inside, hash } = locate(href);
        if (rel === undefined) return {};
        if (rel === REGISTER && asked.has(text)) {
          connect(r.id, asked.get(text));
          return { record: records.get(asked.get(text)) };
        }
        if (byFile.has(rel)) {
          if (rel === REGISTER) connect(r.id, register);
          return { record: records.get(byFile.get(rel)), hash };
        }
        const index = KINDS.find(k => k.path === rel.split('/').at(-2)) ?? (/^architecture\/(adrs|design|spikes|reviews)\/README\.md$/.test(rel) ? KINDS[rel.includes('adrs') ? 0 : 1] : null);
        if (index && /(README|catalog)\.md$/.test(rel)) return { href: home + index.path + '/' };
        return { file: inside.split(path.sep).join('/') };
      },
      image(src) {
        if (/^https?:/i.test(src)) return ''; // Loading a remote image would tell its host who reads the page.
        const { real } = locate(src), type = imageTypes[path.extname(real ?? '').toLowerCase()];
        return type && fs.statSync(real).size < 4e6 ? `data:${type};base64,${fs.readFileSync(real).toString('base64')}` : '';
      }
    };
  }
  const refs = r => value => {
    const text = String(value);
    if (records.has(text) && records.get(text).kind !== 'page') return recordLink(records.get(text), escape(records.get(text).title));
    return mention ? text.split(mention).map((part, i) => {
      if (i % 2 === 0) return escape(part);
      connect(r.id, asked.get(part));
      return recordLink(records.get(asked.get(part)), escape(part));
    }).join('') : escape(text);
  };

  // Text
  for (const r of records.values()) {
    if (r.kind === 'question') {
      const env = environment(r), part = (title, text) => text?.trim() ? `<h2>${title}</h2><p>${inline(text, env)}</p>` : '';
      r.html = part('Answer', r.answer) + part('Next check', r.next) + part('Blocks', r.blocks);
      r.summary = r.status === 'open' ? (r.next ? 'Next: ' + plainText(r.next) : '') : plainText(r.answer);
      r.text = [r.blocks, r.next, r.answer].filter(Boolean).join('\n');
    } else if (r.kind === 'diagram') {
      r.html = figure(r.source);
      r.text = r.source;
    } else if (r.kind === 'capability') {
      Object.assign(r, capabilityHtml(r.data, refs(r)));
      r.summary = capabilitySummary(r.data);
      r.text = r.html.replace(/<span class="card"[\s\S]*?<\/span>/g, '').replace(/<\/(?:h2|p|li|th|td)>/g, '\n').replace(/<[^>]+>|\u2060/g, '').replace(/&(amp|lt|gt|quot);/g, (_, name) => ({ amp: '&', lt: '<', gt: '>', quot: '"' })[name]);
    } else {
      Object.assign(r, render(body(read(path.join(root, r.rel))), environment(r)));
      // A diagram kept in its own file belongs on the page. Put it where the document links to it, otherwise at the end.
      for (const id of r.links.filter(id => records.get(id).kind === 'diagram')) {
        const d = records.get(id), link = recordLink(d, escape(d.title)), drawn = figure(d.source, link);
        const alone = [...r.html.matchAll(/<p(?: class="lead")?>(<a class="ref"[\s\S]*?<\/a>)<\/p>\n/g)].find(m => m[1].includes(`href="${escape(d.href)}"`));
        r.html = alone ? r.html.replace(alone[0], () => drawn) : r.html + drawn;
      }
    }
  }
  for (const r of records.values()) for (const list of [r.links, r.from, r.questions]) list.sort((a, b) => records.get(a).title.localeCompare(records.get(b).title));

  // Findings
  const health = findings.map(f => {
    const rel = path.relative(root, f.file).split(path.sep).join('/');
    const followUp = rel === REGISTER && asked.get(/^Follow up (.+)$/.exec(f.message)?.[1]);
    return { ...f, file: file(rel), rel, record: followUp || (byFile.get(rel) ?? null) };
  });
  const unreviewed = new Map(health.filter(f => f.category === 'freshness' && f.record && !records.get(f.record).late).map(f => [f.record, f.message]));

  const all = [...records.values()];
  const recent = all.filter(r => r.kind !== 'question').map(r => ({ id: r.id, change: log.get(r.file) }))
    .sort((a, b) => (a.change?.order ?? 1e9) - (b.change?.order ?? 1e9) || String(records.get(b.id).reviewed ?? '').localeCompare(String(records.get(a.id).reviewed ?? '')))
    .map(({ id, change }) => {
      const r = records.get(id);
      return { id, when: change ? change.date ? sayDate(change.date, today) : 'Just now' : r.reviewed ? 'Reviewed ' + sayDate(String(r.reviewed), today) : '', text: change?.text ?? r.summary };
    });
  const due = [
    ...all.filter(r => r.due && r.left <= 14).sort((a, b) => a.due.localeCompare(b.due)).map(r => ({
      id: r.id, late: r.late, text: r.late ? 'Check that this is still true, or correct it.' : r.summary,
      when: r.left < 0 ? `${-r.left} ${r.left === -1 ? 'day' : 'days'} overdue` : r.left === 0 ? 'Due today' : `Due in ${r.left} ${r.left === 1 ? 'day' : 'days'}`
    })),
    ...[...unreviewed].map(([id, message]) => ({ id, late: true, when: message, text: records.get(id).summary }))
  ];
  const open = [
    ...all.filter(r => r.kind === 'question' && r.status === 'open').map(r => ({ id: r.id, text: r.summary, when: '', chips: r.from })),
    ...health.filter(f => f.category === 'questions' && f.record && f.rel !== REGISTER).map(f => ({ id: f.record, text: f.message + '.', when: 'Not in the register' }))
  ];
  const decide = all.filter(r => r.kind === 'decision' && r.status === 'proposed').map(r => ({ id: r.id, text: r.summary, when: r.reviewed ? sayDate(String(r.reviewed), today) : '' }));

  return {
    slug, name, home, today, github, records: Object.fromEntries(all.map(({ data, source, ...r }) => [r.id, r])),
    feeds: { recent, due, open, decide }, health
  };
}

export function loadWorkspaces(options = {}) {
  const log = changes();
  return roots().map(root => loadProject(root, { ...options, log }));
}
