/** Records that contain every word. Matches in the title or ID come first, matches found only in the text come last. */
export function search(query, records, text) {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const found = [];
  for (const r of records) {
    const title = `${r.name} ${r.title}`.toLowerCase();
    const about = `${title} ${r.summary} ${r.kindName} ${r.statusName} ${r.owner}`.toLowerCase();
    const body = text[r.id] ?? '', all = `${about} ${body.toLowerCase()}`;
    if (!words.every(w => all.includes(w))) continue;
    const score = words.every(w => title.includes(w)) ? 2 : words.every(w => about.includes(w)) ? 1 : 0;
    found.push({ score, row: { id: r.id, when: ['diagram', 'question'].includes(r.kind) ? '' : r.name, text: score ? r.summary : excerpt(body, words) } });
  }
  return found.sort((a, b) => b.score - a.score).map(f => f.row);
}

function excerpt(body, words) {
  const text = body.trim().replace(/\s*\n\s*/g, ' · ').replace(/\s+/g, ' '), lower = text.toLowerCase();
  const at = Math.min(...words.map(w => lower.indexOf(w)).filter(i => i >= 0));
  if (!Number.isFinite(at)) return text.slice(0, 160);
  const start = at < 60 ? 0 : text.indexOf(' ', at - 60) + 1;
  const space = text.indexOf(' ', at + 120), end = space < 0 ? text.length : space;
  return (start ? '… ' : '') + text.slice(start, end).trim() + (end < text.length ? ' …' : '');
}
