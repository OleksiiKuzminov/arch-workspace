import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import MarkdownIt from 'markdown-it';
import { JSDOM } from 'jsdom';
import { files, ignored, project, read, roots } from './project.mjs';

const markdown = new MarkdownIt();
const secret = /BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY|(?:gh[pousr]_|github_pat_)[a-zA-Z0-9_]{6,}|\bglpat-[\w-]{16,}|\bnpm_[A-Za-z0-9]{20,}|\b(?:Account|SharedAccess)Key=[A-Za-z0-9+/]{40,}|(?:(?<![A-Za-z0-9])sk-|xox[baprs]-)[\w-]{16,}|\b(?:AKIA|ASIA)[A-Z0-9]{16}\b|\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b|\bAIza[0-9A-Za-z_-]{35}\b|https:\/\/hooks\.slack\.com\/services\/T[A-Z0-9]+\/B[A-Z0-9]+\/[A-Za-z0-9]+/;
// A user name and password inside an address. Database addresses allow more characters in the password.
const addresses = [
  /\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis(?:s)?|amqps?):\/\/([^:\s/@]+):([^@\s/]+)@([^\s/:?#]*)/g,
  /\b[a-z][a-z\d+.-]{0,20}:\/\/([^:\s/@]+):(?![<${[%*])([^@\s/?#"'`<>|,;)]+)@([^\s/:?#]*)/g
];
const placeholder = /^(?:<.*>|\$?\{.*\}|\[.*\]|%.*%|\*+|x{3,}|\.{3}|pass(?:word|wd)?|pwd|secret|token|change-?me|example|placeholder|redacted)$/i;
const variable = /^\$[A-Z][A-Z\d_]*$/;
// Local tools ship with accounts such as guest:guest. The same pair on another host is a real weak password.
const local = /^(?:localhost|127\.0\.0\.1)$/i;
// Words such as "password:" are common in documents. They count only when the value after them looks generated.
const named = /(pass(?:word|wd)|pwd|secret|token|(?:api|access)[ _-]?key)["'`*]*\s*[:=][\s"'`*]*([^\s"'`<>()[\]{}|,;/\\.%$-][^\s"'`<>()[\]{}|,;/\\.-]*)(?=["'`|,;\s]|$)/gi;
const bearer = /\bBearer\s+([\w~+/=.-]{20,})/gi;
const algorithm = /^(?:aes\d|argon2|base\d|oauth2|pbkdf2|sha\d)/i;
const generated = value => !algorithm.test(value) && /\d/.test(value) && (/[a-z]/.test(value) && /[A-Z]/.test(value) || /^[a-z\d]{20,}$/i.test(value));

function hasSecret(line) {
  if (secret.test(line)) return true;
  for (const address of addresses) for (const [, user, value, host] of line.matchAll(address)) {
    if (!placeholder.test(value) && !variable.test(value) && !(user === value && local.test(host))) return true;
  }
  for (const [, key, value] of line.matchAll(named)) {
    if (/^p/i.test(key) ? value.length >= 8 && (generated(value) || /\d/.test(value) && /[a-z]/i.test(value) && /[!@#^&*?+~]/.test(value))
      : value.length >= 16 && generated(value)) return true;
  }
  return [...line.matchAll(bearer)].some(([, value]) => generated(value));
}

// Like Git, take a file with a zero byte near its start for a binary one. Large recordings are not read further.
function binary(file) {
  const fd = fs.openSync(file);
  try {
    const start = Buffer.alloc(8000);
    return start.subarray(0, fs.readSync(fd, start)).includes(0);
  } finally { fs.closeSync(fd); }
}

// A person can mark a harmless line. The check then passes and names the line in every run.
const mark = 'not-a-secret';

function secretLines(text) {
  const hits = [], marked = [];
  text.split(/\r?\n/).forEach((line, i) => {
    if (hasSecret(line)) (line.includes(mark) ? marked : hits).push(i + 1);
  });
  return { hits, marked };
}

function anchorsOf(file, cache) {
  if (cache.has(file)) return cache.get(file);
  const anchors = new Set();
  const counts = new Map();
  const body = read(file).replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, '');
  const tokens = markdown.parse(body, {});
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i].type === 'heading_open' && tokens[i + 1]?.type === 'inline') {
      const plain = (tokens[i + 1].children || [])
        .filter(c => c.type === 'text' || c.type === 'code_inline')
        .map(c => c.content)
        .join('');
      const cleaned = plain.trim().toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '');
      for (const base of new Set([cleaned.replace(/ /g, '-'), cleaned.replace(/\s+/g, '-')])) {
        if (!base) continue;
        const seen = counts.get(base) || 0;
        counts.set(base, seen + 1);
        anchors.add(seen ? `${base}-${seen}` : base);
      }
    } else if (tokens[i].type === 'html_block' || tokens[i].type === 'inline') {
      for (const m of (tokens[i].content || '').matchAll(/\b(?:id|name)=["']([^"']+)["']/gi)) {
        anchors.add(m[1]);
      }
    }
  }
  cache.set(file, anchors);
  return anchors;
}

export async function lintDocs({ records = true } = {}) {
  let ok = true;
  const diagrams = [];
  const anchorCache = new Map();
  function report(file, message) {
    console.error(file.replaceAll('\\', '/') + ': ' + message);
    ok = false;
  }

  for (const file of files('.')) {
    if (binary(file)) continue;
    const text = read(file);
    const { hits, marked } = secretLines(text);
    if (marked.length) {
      console.log(file.replaceAll('\\', '/') + ': note, ' + (marked.length > 1 ? 'lines ' + marked.join(', ') + ' are' : 'line ' + marked[0] + ' is') +
        ' marked ' + mark + '. Confirm that each value is harmless.');
    }
    if (hits.length) {
      report(file, 'possible secret, redacted, lines ' + hits.join(', '));
      continue;
    }
    if (file.endsWith('.mmd')) diagrams.push([file, text]);
    if (!file.endsWith('.md')) continue;
    const body = text.replace(/^---\r?\n([\s\S]*?)\r?\n---\r?\n/, (header) => '\n'.repeat(header.split(/\r?\n/).length - 1));
    const lines = text.split(/\r?\n/);
    const conflict = lines.findIndex(line => /^(?:<{7}|>{7}) /.test(line));
    if (conflict !== -1) {
      const generated = lines.lastIndexOf('<!-- generated:start -->', conflict) > lines.lastIndexOf('<!-- generated:end -->', conflict);
      report(file, 'unresolved merge conflict, line ' + (conflict + 1) + (generated ? ', run npm run indexes' : ''));
    }
    let start = 0;
    for (const token of markdown.parse(body, {})) {
      // Table cells carry no position of their own. Use the row they are in.
      if (token.map) start = token.map[0];
      if (token.type === 'fence' && /^mermaid(?:\s|$)/i.test(token.info.trim())) {
        diagrams.push([file + ':' + (token.map[0] + 1), token.content]);
      }
      for (const child of token.children || []) {
        const url = child.attrGet('href') || child.attrGet('src');
        if (!url || /^(https?:|mailto:)/i.test(url)) continue;
        try {
          const [rawPath, rawHash] = url.split('#');
          const pathname = rawPath.split('?')[0];
          const target = pathname
            ? fs.realpathSync(path.resolve(path.dirname(file), decodeURIComponent(pathname)))
            : fs.realpathSync(path.resolve(file));
          const rel = path.relative(process.cwd(), target);
          if (rel === '..' || rel.startsWith('..' + path.sep) || path.isAbsolute(rel)) throw Error();
          if (rawHash !== undefined) {
            const frag = decodeURIComponent(rawHash).trim();
            if (frag && target.endsWith('.md')) {
              const anchors = anchorsOf(target, anchorCache);
              if (!anchors.has(frag) && !anchors.has(frag.toLowerCase())) throw Error();
            }
          }
        } catch {
          report(file, 'invalid local link near line ' + (start + 1));
        }
      }
    }
  }

  // An ignored file such as .env may hold a token on purpose. Mention it without failing.
  for (const file of ignored('.')) {
    if (!fs.lstatSync(file).isFile() || binary(file)) continue;
    const { hits } = secretLines(read(file));
    if (hits.length) console.log(file.replaceAll('\\', '/') + ': note, possible secret on lines ' + hits.join(', ') + '. Git ignores this file, so the check goes on.');
  }

  if (!ok) return false;
  if (records) for (const root of roots()) project(root, (file, message) => report(path.join(root, file), message));

  if (diagrams.length) {
    const dom = new JSDOM();
    globalThis.window = dom.window;
    globalThis.document = dom.window.document;
    try {
      const { default: mermaid } = await import('mermaid');
      mermaid.initialize({ startOnLoad: false, securityLevel: 'strict' });
      for (const [location, code] of diagrams) {
        try { await mermaid.parse(code); }
        catch { report(location, 'invalid Mermaid diagram'); }
      }
    } finally {
      dom.window.close();
      delete globalThis.window;
      delete globalThis.document;
    }
  }
  if (ok) console.log('Documentation checks passed including ' + diagrams.length + ' Mermaid diagrams.');
  return ok;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.chdir(fileURLToPath(new URL('../', import.meta.url)));
  if (!(await lintDocs())) process.exitCode = 1;
}
