// Small behaviours shared by every screen.
const find = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector);

const toast = find('[data-toast]')!;
let timer = 0;
function tell(text: string) {
  toast.textContent = text;
  toast.hidden = false;
  clearTimeout(timer);
  timer = window.setTimeout(() => { toast.hidden = true; }, 6000);
}

// Open in editor. The local server starts the editor, so this works only while the viewer runs on this computer.
document.addEventListener('click', async event => {
  const link = (event.target as Element).closest<HTMLElement>('[data-open]');
  if (!link) return;
  event.preventDefault();
  const file = link.dataset.open!;
  if (!import.meta.env.DEV) return tell(file);
  const opened = await fetch('/__open-in-editor?file=' + encodeURIComponent(file)).then(r => r.ok, () => false);
  tell(opened ? `Opening ${file}. If nothing happens, start your editor and try again.` : 'The viewer is not running any more. Start it again with npm run viewer.');
});

for (const picker of document.querySelectorAll<HTMLSelectElement>('[data-project]')) {
  picker.addEventListener('change', () => { location.href = picker.value; });
  // The Back button can bring this page back with the other project still chosen.
  addEventListener('pageshow', () => { picker.value = picker.dataset.project!; });
}

// "/" or Ctrl/Cmd+K goes to the search box from anywhere.
document.addEventListener('keydown', event => {
  const typing = (event.target as Element).closest('input, select, textarea, [contenteditable]');
  if (!(event.key === '/' && !typing) && !(event.key === 'k' && (event.metaKey || event.ctrlKey))) return;
  event.preventDefault();
  const box = find<HTMLInputElement>('#find'), link = find<HTMLAnchorElement>('.sfind') ?? find<HTMLAnchorElement>('.nl');
  if (box) box.focus();
  else if (link) location.href = link.href.split('#')[0] + '#find';
});

// Keep a hover card inside the window.
document.addEventListener('pointerover', event => {
  const link = (event.target as Element).closest<HTMLElement>('.ref');
  const doc = link?.closest('.main');
  if (link && doc) link.style.setProperty('--dx', Math.min(0, doc.getBoundingClientRect().right - link.getBoundingClientRect().left - 296) + 'px');
});

// Mark the section being read in the list of contents.
const contents = [...document.querySelectorAll<HTMLAnchorElement>('.toc a')];
if (contents.length) {
  const headings = contents.map(a => document.getElementById(decodeURIComponent(a.hash.slice(1))));
  const update = () => {
    const end = innerHeight + scrollY >= document.documentElement.scrollHeight - 8 && scrollY > 0;
    const at = end ? headings.length - 1 : Math.max(0, headings.findLastIndex(h => h && h.getBoundingClientRect().top < 140));
    contents.forEach((a, i) => a.classList.toggle('on', i === at));
  };
  addEventListener('scroll', update, { passive: true });
  update();
}

// Mermaid is large, so it is loaded only on pages that have a diagram.
const diagrams = [...document.querySelectorAll<HTMLElement>('pre.mermaid')];
if (diagrams.length) {
  const { default: mermaid } = await import('mermaid');
  const color = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const [ground, ink, dim, line, lift] = ['--background', '--foreground', '--edge', '--border', '--card'].map(color);
  await document.fonts.ready;
  mermaid.initialize({
    startOnLoad: false, securityLevel: 'strict', theme: 'base', fontFamily: getComputedStyle(document.body).fontFamily,
    themeVariables: {
      darkMode: true, background: ground, mainBkg: ground, primaryColor: ground, primaryTextColor: ink, primaryBorderColor: dim, nodeBorder: dim,
      secondaryColor: lift, tertiaryColor: lift, lineColor: dim, textColor: ink, clusterBkg: lift, clusterBorder: line, edgeLabelBackground: ground,
      actorBkg: ground, actorBorder: dim, actorTextColor: ink, actorLineColor: line, signalColor: dim, signalTextColor: ink, labelBoxBkgColor: lift,
      labelBoxBorderColor: line, labelTextColor: ink, loopTextColor: ink, noteBkgColor: lift, noteBorderColor: line, noteTextColor: ink, fontSize: '16px'
    }
  });
  for (const [i, box] of diagrams.entries()) {
    try {
      const { svg } = await mermaid.render('diagram-' + i, box.textContent ?? '');
      box.innerHTML = svg;
      box.classList.add('drawn');
      // Shrink a wide diagram only while its text stays readable. Past that it scrolls sideways.
      const drawing = box.querySelector('svg')!;
      drawing.style.minWidth = parseFloat(drawing.style.maxWidth) * 0.7 + 'px';
    } catch {
      document.getElementById('ddiagram-' + i)?.remove();
      box.insertAdjacentHTML('beforebegin', '<p class="late">This diagram could not be drawn. Its source is below.</p>');
    }
  }
}
export {};
