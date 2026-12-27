import fs from 'node:fs';
import path from 'node:path';
import { parse } from 'yaml';
import { cleanCell, parseTable } from './knowledge.mjs';
import { INACTIVE, read } from './project.mjs';

const marker = /<!-- generated:start -->[\s\S]*?<!-- generated:end -->/;
export const STATUSES = ['open', 'closed', 'resolved', 'answered', 'done'];
// Text may follow the word, as in "Closed (ADR-0002)" or "Resolved by ADR-0002". "Closed when the vendor replies" is not closed yet.
export const closed = status => /^\W*(?:closed|resolved|answered|done)[*_`)\]]*(?:$|\s*[([:,;.]|\s+(?:[-–—\d[]|(?:by|in|on|with|via|see|as|per)\b|[a-z]+-\d))/i.test(status ?? '');
export const listed = status => closed(status) || /^\W*(?:open\b|$)/i.test(status ?? '');
// Links in a record are relative to its own folder, so keep only their text. A comment could end the generated part early.
const plain = s => cleanCell(String(s ?? '')).replace(/<!--[\s\S]*?-->/g, '').replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\s+/g, ' ').trim();
const first = s => plain(s).split(/(?<=[.?!])\s/)[0];
const label = s => plain(s).replace(/[\\[\]]/g, '\\$&');
const line = (row, name, value) => {
  const text = first(row[1]), more = plain(value);
  return '- ' + cleanCell(row[0]) + ': ' + text + (more ? (/[.?!]$/.test(text) ? ' ' : '. ') + name + ': ' + more : '');
};
const mentions = (cell, id) => plain(cell).split(/[^\w-]+/).includes(id);

/** The project's README with a current summary, or null when it has no place for one. */
export function overview(root, docs) {
  const file = name => path.join(root, name);
  if (!fs.existsSync(file('workspace.yaml')) || !fs.existsSync(file('README.md'))) return null;
  const source = read(file('README.md')).replaceAll('\r\n', '\n');
  if (!marker.test(source)) return null;
  let project;
  try { project = parse(read(file('workspace.yaml')), { maxAliasCount: 0 })?.project; } catch { return null; }
  const table = name => (fs.existsSync(file(name)) ? parseTable(read(file(name))) : []);

  const goals = Array.isArray(project?.objectives) ? project.objectives.map(plain).filter(Boolean) : [];
  const decisions = [...docs.values()]
    .filter(d => d.kind === 'decision' && d.owner !== 'Workspace maintainers' && !INACTIVE.includes(d.status))
    .sort((a, b) => String(b.date ?? '').localeCompare(String(a.date ?? '')) || b.id.localeCompare(a.id)).slice(0, 3);
  const steps = table('docs/plan.md').filter(row => !/^\W*done\b(?!\s+when\b)/i.test(row[4] ?? '')).slice(0, 3);
  const open = table('docs/open-questions.md').filter(row => !closed(row[5]));
  // Show what concerns the latest decision first, then what holds up the next steps.
  const texts = decisions.map(d => read(file(d.rel)));
  const rank = row => {
    const id = cleanCell(row[0]);
    const decision = decisions.findIndex((d, i) => mentions(row[3], d.id) || mentions(texts[i], id));
    if (decision >= 0) return decision;
    return decisions.length + (steps.some(s => mentions(row[3], cleanCell(s[0])) || mentions(s[3], id)) ? 0 : 1);
  };
  const questions = open.map(row => [rank(row), row]).sort((a, b) => a[0] - b[0]).slice(0, 5).map(([, row]) => row);

  const lines = ['**Goal' + (project?.phase ? ' (phase: ' + plain(project.phase) + ')' : '') + '**', '',
    ...(goals.length ? goals : ['Not recorded yet']).map(goal => '- ' + goal)];
  if (decisions.length) lines.push('', '**Latest decisions**', '',
    ...decisions.map(d => '- [' + label(d.title) + '](' + d.rel.split('/').map(encodeURIComponent).join('/') + '): ' + d.status + (d.date ? ', ' + d.date : '')));
  if (steps.length) lines.push('', '**Next steps** from the [work plan](docs/plan.md)', '',
    ...steps.map(row => line(row, 'Next', row[4])));
  if (questions.length) lines.push('', '**Open questions**, ' + questions.length + ' of ' + open.length + ' in the [register](docs/open-questions.md)', '',
    ...questions.map(row => line(row, 'Blocks', row[3])));
  return source.replace(marker, () => ['<!-- generated:start -->', ...lines, '<!-- generated:end -->'].join('\n'));
}
