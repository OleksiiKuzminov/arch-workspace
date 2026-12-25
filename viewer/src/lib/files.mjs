/** Attributes of a link that opens a file: in the editor on this computer, or on GitHub in a published copy. */
export function fileLink(github, file, line) {
  if (!github) return { href: '#', 'data-open': file + (line ? ':' + line : '') };
  // GitHub shows line numbers of a Markdown file only in its plain view.
  const href = github + '/' + file.split('/').map(encodeURIComponent).join('/') + (line ? '?plain=1#L' + line : '');
  return { href, target: '_blank', rel: 'noreferrer' };
}
