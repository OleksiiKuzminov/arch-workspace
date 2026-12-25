import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import MarkdownIt from 'markdown-it';
import { JSDOM } from 'jsdom';
import { files, project, read, roots } from './project.mjs';

process.chdir(fileURLToPath(new URL('../', import.meta.url)));
const markdown = new MarkdownIt();
const secret = /BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY|(?:gh[pousr]_|github_pat_)[a-zA-Z0-9_]{6,}|(?:sk-|xox[baprs]-)[\w-]{16,}|\bAKIA[A-Z0-9]{16}\b/;
const diagrams = [];
function report(file, message) {
  console.error(file + ': ' + message);
  process.exitCode = 1;
}

for (const file of files('.')) {
  if (!/\.(?:md(?:\.in)?|mmd|ya?ml|toml|jsonc?|sh|m?js|ts|py|txt|env|ini)$/i.test(file) && !/^\.env/.test(path.basename(file))) continue;
  const text = read(file);
  const hits = text.split(/\r?\n/).flatMap((line, i) => secret.test(line) ? [i + 1] : []);
  if (hits.length) {
    report(file, 'possible secret, redacted, lines ' + hits.join(', '));
    continue;
  }
  if (file.endsWith('.mmd')) diagrams.push([file, text]);
  if (!file.endsWith('.md')) continue;
  for (const token of markdown.parse(text, {})) {
    if (token.type === 'fence' && /^mermaid(?:\s|$)/i.test(token.info.trim())) {
      diagrams.push([file + ':' + (token.map[0] + 1), token.content]);
    }
    for (const child of token.children || []) {
      const url = child.attrGet('href') || child.attrGet('src');
      if (!url || /^(https?:|mailto:|#)/i.test(url)) continue;
      try {
        const name = decodeURIComponent(url.split(/[?#]/)[0]);
        const target = path.resolve(path.dirname(file), name);
        const rel = path.relative(process.cwd(), fs.realpathSync(target));
        if (rel === '..' || rel.startsWith('..' + path.sep) || path.isAbsolute(rel)) throw Error();
      } catch {
        report(file, 'invalid local link near line ' + (token.map ? token.map[0] + 1 : 1));
      }
    }
  }
}

if (process.exitCode) process.exit(process.exitCode);
for (const root of roots()) project(root, (file, message) => report(path.join(root, file), message));

if (diagrams.length) {
  const dom = new JSDOM();
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  const { default: mermaid } = await import('mermaid');
  mermaid.initialize({ startOnLoad: false, securityLevel: 'strict' });
  for (const [location, code] of diagrams) {
    try { await mermaid.parse(code); }
    catch { report(location, 'invalid Mermaid diagram'); }
  }
  dom.window.close();
}
if (!process.exitCode) console.log('Documentation checks passed including ' + diagrams.length + ' Mermaid diagrams.');
