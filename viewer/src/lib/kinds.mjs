// Record kinds in navigation order, with the words and marks the screens use. Icons are 24px stroke paths.
export const KINDS = [
  { path: 'decisions', kinds: ['decision'], name: 'Decisions', one: 'Decision', text: 'What was decided, and what still waits for an owner.', icon: 'M12 21v-9M12 12L5 5M12 12l7-7M5 10V5h5M14 5h5v5' },
  { path: 'proposals', kinds: ['design', 'spike', 'review'], name: 'Proposals', one: 'Proposal', text: 'RFCs, spikes and reviews.', icon: 'M6 3h8.5L19 7.5V21H6zM14 3v5h5M9.5 12.5h6M9.5 16.5h6' },
  { path: 'requirements', kinds: ['requirement'], name: 'Requirements', one: 'Requirement', text: 'What the solution must do.', icon: 'M4 6l1.6 1.6L8.6 4.6M4 12.6l1.6 1.6 3-3M4 19.2l1.6 1.6 3-3M12.5 6.5H20M12.5 13H20M12.5 19.5H20' },
  { path: 'systems', kinds: ['system'], name: 'Systems', one: 'System', text: 'Every system the project touches.', icon: 'M4 4.5h16v6H4zM4 13.5h16v6H4zM7.5 7.5v.01M7.5 16.5v.01' },
  { path: 'integrations', kinds: ['integration'], name: 'Integrations', one: 'Integration', text: 'How systems exchange data.', icon: 'M9 12h6M9 12a3.2 3.2 0 1 1-6.4 0A3.2 3.2 0 0 1 9 12zM21.4 12a3.2 3.2 0 1 1-6.4 0 3.2 3.2 0 0 1 6.4 0z' },
  { path: 'workflows', kinds: ['workflow'], name: 'Workflows', one: 'Workflow', text: 'How the work is done today, and how it could change.', icon: 'M3 4h7.5v5.5H3zM13.5 14.5H21V20h-7.5zM6.75 9.5v7.75h6.75' },
  { path: 'capabilities', kinds: ['capability'], name: 'Capabilities', one: 'Capability', text: 'What could run with less manual work, and how ready it is.', icon: 'M13.2 3L5 13.6h6L10 21l8.6-11h-6.2z' },
  { path: 'questions', kinds: ['question'], name: 'Questions', one: 'Question', text: 'What is still unknown, and who follows it up.', icon: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0zM9.4 9.6a2.6 2.6 0 1 1 3.8 2.3c-.8.4-1.2.9-1.2 1.8M12 16.8v.01' },
  { path: 'diagrams', kinds: ['diagram'], name: 'Diagrams', one: 'Diagram', text: 'Mermaid files kept next to the documents they explain.', icon: 'M9 3h6v5H9zM3 16h6v5H3zM15 16h6v5h-6zM12 8v4M6 16v-4h12v4' },
  { path: 'pages', kinds: ['page'], name: 'Pages', one: 'Page', text: 'Context, glossary and supporting notes.', icon: 'M4 5.5h6a2 2 0 0 1 2 2V20a2 2 0 0 0-2-1.5H4zM20 5.5h-6a2 2 0 0 0-2 2V20a2 2 0 0 1 2-1.5h6z' }
];
export const HEALTH = { path: 'health', name: 'Health', text: 'What the workspace checks find in the records right now. Run npm run check for the full set.', icon: 'M2.5 12.5H7L9.6 6l4.2 12 2.6-5.5h5' };
export const HOME_ICON = 'M4 11l8-7 8 7v9h-5.5v-6h-5v6H4z';
export const groupOf = kind => KINDS.find(k => k.kinds.includes(kind)) ?? KINDS.at(-1);
const names = { design: 'Design proposal', spike: 'Spike', review: 'Review' };
export const kindName = kind => names[kind] ?? groupOf(kind).one;

// Status marks: name, then the path drawn on top of the 16px circle.
const half = ['half', 'M8 1.75a6.25 6.25 0 0 0 0 12.5z'];
const full = ['full', 'M5.1 8.2l2 2 3.9-4.2'];
const off = ['off', 'M5.2 8h5.6'];
const marks = {
  draft: ['draft', ''], reviewed: half, proposed: half, approved: full, accepted: full, answered: full,
  rejected: off, superseded: off, deprecated: off, retired: off,
  open: ['open', 'M6.3 6.5a1.75 1.75 0 1 1 2.5 1.6c-.5.3-.8.6-.8 1.1M8 11.3v.01']
};
/** The mark for a status. Records without one, such as diagrams, get a plain dot. */
export const mark = status => marks[status] ?? ['none', 'M8 8v.01'];
export const label = value => {
  const words = String(value).replace(/[-_]+/g, ' ').trim();
  return words && words[0].toUpperCase() + words.slice(1);
};
