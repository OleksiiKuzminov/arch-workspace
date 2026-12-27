import MarkdownIt from 'markdown-it';
import { mark } from './kinds.mjs';

// HTML tokens are parsed so that they can be filtered below. Nothing from a record reaches the page unescaped.
const md = new MarkdownIt({ html: true });
export const escape = md.utils.escapeHtml;

export function markSvg(status) {
  const [name, path] = mark(status);
  return `<svg class="g g-${name}" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.25"></circle><path d="${path}"></path></svg>`;
}

/** An inline link to a record: status mark, text, and a small card on hover. */
export function recordLink(record, html, hash = '') {
  const lines = [[record.kindName, record.statusName].filter(Boolean).join(', '), record.owner, record.when.text].filter(Boolean);
  const card = lines.map((line, i) => i ? `<i${i === 2 && record.when.late ? ' class="late"' : ''}>${escape(line)}</i>` : `<b>${escape(record.title)}</b>${escape(line)}`).join('');
  // The word joiner (U+2060) keeps the mark on the same line as the first word.
  return `<a class="ref" href="${escape(record.href + hash)}">${markSvg(record.status)}\u2060<span>${html}</span><span class="card" aria-hidden="true">${card}</span></a>`;
}

const plain = token => (token.children ?? []).map(c => ['text', 'code_inline'].includes(c.type) ? c.content : c.type === 'softbreak' ? ' ' : '').join('').trim();
const slugger = () => {
  const seen = new Map();
  return text => {
    const base = text.toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').replace(/ /g, '-') || 'section';
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    return count ? `${base}-${count}` : base;
  };
};

const safeHtml = source => source.split(/(<!--[\s\S]*?-->|<br\s*\/?>|<a\s+(?:id|name)=["'][\w-]+["']\s*>|<\/a>)/i).map((part, i) => {
  if (i % 2 === 0) return escape(part);
  if (/^<br/i.test(part)) return '<br>';
  const id = /=["']([\w-]+)/.exec(part);
  return id && part.startsWith('<a') ? `<span id="${id[1]}"></span>` : '';
}).join('');
md.renderer.rules.html_inline = (tokens, i) => safeHtml(tokens[i].content);
md.renderer.rules.html_block = (tokens, i) => {
  const html = safeHtml(tokens[i].content).trim();
  return html && `<p>${html}</p>\n`;
};
md.renderer.rules.text = (tokens, i) => escape(tokens[i].content).replace(/open question:/gi, '<strong class="late">$&</strong>');
md.renderer.rules.table_open = () => '<div class="box"><table>\n';
md.renderer.rules.table_close = () => '</table></div>\n';
export const figure = (code, caption = '') =>
  `<figure class="fig"><div class="scr"><pre class="mermaid">${escape(code)}</pre></div>${caption && `<figcaption>${caption}</figcaption>`}</figure>\n`;
const fence = md.renderer.rules.fence;
md.renderer.rules.fence = (tokens, i, ...rest) =>
  /^mermaid(?:\s|$)/i.test(tokens[i].info.trim()) ? figure(tokens[i].content) : fence(tokens, i, ...rest);

// `link(href, text)` from the caller says where a link goes: { record, hash }, { href }, { file } or nothing.
md.renderer.rules.link_open = (tokens, i, options, env) => {
  const end = tokens.findIndex((t, j) => j > i && t.type === 'link_close' && t.level === tokens[i].level);
  const text = plain({ children: tokens.slice(i + 1, end) });
  const href = tokens[i].attrGet('href') ?? '';
  const to = env.link?.(href, text) ?? {};
  if (to.record) {
    // Let recordLink build the whole element, then split it around the link's own content.
    const [open, close] = recordLink(to.record, '\0', to.hash).split('\0');
    tokens[end].meta = close;
    return open;
  }
  tokens[end].meta = to.href || to.file ? '</a>' : '</span>';
  if (to.file) return `<a class="file" ${env.fileAttrs(to.file)}>`;
  if (!to.href) return '<span>';
  return /^https?:/i.test(to.href) ? `<a href="${escape(to.href)}" target="_blank" rel="noreferrer">` : `<a href="${escape(to.href)}">`;
};
md.renderer.rules.link_close = (tokens, i) => tokens[i].meta ?? '</a>';
md.renderer.rules.image = (tokens, i, options, env) => {
  const alt = escape(plain(tokens[i])), src = env.image?.(tokens[i].attrGet('src') ?? '');
  return src ? `<img src="${escape(src)}" alt="${alt}">` : `<span class="missing">Image not shown: ${alt || 'no description'}</span>`;
};

export const inline = (source, env = {}) => md.renderInline(source, env);
/** The same text without marks, for lists and titles. */
export const plainText = source => plain(md.parseInline(source ?? '', {})[0] ?? {});

/** Render a document. The first level-one heading is the page title, so it is left out of the body. */
export function render(source, env = {}) {
  const tokens = md.parse(source, env);
  const h1 = tokens.findIndex(t => t.type === 'heading_open' && t.tag === 'h1');
  if (h1 >= 0) tokens.splice(h1, 3);
  const headings = [], slug = slugger(), text = [];
  tokens.forEach((token, i) => {
    if (token.type === 'heading_open') {
      const title = plain(tokens[i + 1]), id = slug(title);
      token.attrSet('id', id);
      if (token.tag === 'h2') headings.push({ id, title });
    }
    if (token.type === 'inline') text.push(plain(token));
  });
  const first = tokens.findIndex((t, i) => t.type === 'inline' && tokens[i - 1].type === 'paragraph_open');
  const summary = first < 0 ? '' : plain(tokens[first]);
  if (first === 1 && summary.length <= 400) tokens[0].attrSet('class', 'lead');
  return { html: md.renderer.render(tokens, md.options, env), headings, summary, text: text.join('\n') };
}
