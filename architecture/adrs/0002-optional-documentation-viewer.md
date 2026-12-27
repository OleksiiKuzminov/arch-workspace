---
id: ADR-0002
owner: Workspace maintainers
status: accepted
last-reviewed: 2026-12-25
date: 2026-12-25
deciders: [Workspace maintainers]
---

# ADR-0002: Read the records in an optional local viewer

## Context and problem statement

The records are plain files. Finding what changed, what is overdue and what depends on a record means opening many of them. Owners who do not work in an editor need an easier way to read them.

## Decision drivers

- The files in Git stay the only source. The viewer never writes to them.
- The checks and new project copies must not become slower or need more packages.
- The viewer and `npm run health` must report the same links, dates and findings.
- Project records can be private, so nothing may leave the computer by default.

## Considered options

- Astro with shadcn/ui in its own folder
- A documentation generator such as Starlight or VitePress
- Generated Markdown reports only

## Decision outcome

Chosen option: "Astro with shadcn/ui in its own folder", because Astro can load the records through the functions in `tools/` and send plain pages to the browser, while shadcn/ui gives accessible controls that the starter owns as source. The owner approved the tools, the separate folder and the first version's scope on 2026-12-25 in the project chat.

### Consequences

- Good: `npm run viewer` is the only command, and nobody who skips it installs anything.
- Good: upgrades deliver the viewer to project copies like the other tools.
- Bad: the folder has its own lock file and about 350 MB of packages to keep current.
- Bad: a change to `tools/health.mjs`, `tools/knowledge.mjs` or `tools/project.mjs` can break the viewer. The starter's tests and a separate CI job cover this.

The first version has one dark theme and no editing. Publishing stays off by default. The starter alone can publish a public preview of its own generic records, which the owner asked for on 2026-12-25. Project copies do not receive that workflow.

## Pros and cons of the options

- **Astro with shadcn/ui:** fits the record model and the approved design. It needs its own screens.
- **Documentation generator:** faster to start. Status, owners, review dates and links in both directions would still need custom pages inside someone else's layout.
- **Generated reports:** no new packages. They give no search and no way to follow links.

## Links

- [Viewer guide](../../viewer/README.md)
- [ADR-0001](0001-record-architecture-decisions.md)
