import { label } from './kinds.mjs';

// Capabilities are YAML, so the page is built from the fields. Fields not listed here still appear, after these.
const shownElsewhere = ['id', 'kind', 'rel', 'name', 'owner', 'status', 'last-reviewed', 'due', 'review-interval-days', 'source_refs'];
const first = ['automation', 'trigger', 'inputs', 'outputs', 'external_calls', 'human_gates', 'failure_modes', 'evidence_and_audit', 'execution', 'runtime_needs', 'implementation', 'facts', 'open_questions'];
const empty = v => v === null || v === undefined || v === '' || (typeof v === 'object' && !Object.keys(v).length);
const none = '<span class="dim">Not recorded</span>';

export function capabilitySummary(data) {
  const { readiness, blockers } = data.automation ?? {};
  if (!readiness) return '';
  return label(readiness) + '.' + (Array.isArray(blockers) && blockers.length ? ' Blocked by ' + blockers.join(', ') + '.' : '');
}

export function capabilityHtml(data, text) {
  const value = v => {
    if (empty(v)) return none;
    if (Array.isArray(v)) return v.map(value).join(', ');
    if (typeof v === 'object') return Object.entries(v).map(([k, x]) => `${text(label(k))}: ${value(x)}`).join('<br>');
    return typeof v === 'boolean' ? (v ? 'Yes' : 'No') : text(v);
  };
  const pairs = entries => `<div class="box"><table class="pairs"><tbody>${entries.map(([k, v]) => `<tr><th scope="row">${text(/[. ]/.test(k) ? k : label(k))}</th><td>${value(v)}</td></tr>`).join('')}</tbody></table></div>`;
  const section = v => {
    if (empty(v)) return `<p>${none}</p>`;
    if (!Array.isArray(v)) return typeof v === 'object' ? pairs(Object.entries(v)) : `<p>${value(v)}</p>`;
    if (!v.every(x => x && typeof x === 'object' && !Array.isArray(x))) return `<ul>${v.map(x => `<li>${value(x)}</li>`).join('')}</ul>`;
    const columns = [...new Set(v.flatMap(Object.keys))];
    return `<div class="box"><table><thead><tr>${columns.map(c => `<th scope="col">${text(label(c))}</th>`).join('')}</tr></thead><tbody>${
      v.map(row => `<tr>${columns.map(c => `<td>${value(row[c])}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  };
  const keys = Object.keys(data).filter(k => !shownElsewhere.includes(k) && !k.endsWith('_refs'));
  const behaviour = ['determinism', 'idempotent', 'side_effects'].filter(k => keys.includes(k));
  const order = [...first.filter(k => keys.includes(k)), ...keys.filter(k => !first.includes(k) && !behaviour.includes(k))];
  const parts = order.map(k => [label(k), section(data[k])]);
  if (behaviour.length) parts.splice(Math.min(2, parts.length), 0, ['Behaviour', pairs(behaviour.map(k => [k, data[k]]))]);
  const headings = parts.map(([title]) => ({ id: title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-'), title }));
  return { headings, html: parts.map(([title, html], i) => `<h2 id="${headings[i].id}">${text(title)}</h2>\n${html}\n`).join('') };
}
