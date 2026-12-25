# Documentation viewer

An optional, read-only site for the records in this repository. It runs on your computer and reads the Markdown, YAML and `.mmd` files as they are.

```bash
npm run viewer
```

Run it from the repository root. The first start installs the viewer's own packages into `viewer/node_modules`, about 350 MB. Nothing else in the repository needs them. `npm run check` and `npm test` work without the viewer.

## What it shows

- **Home** has search, recent changes from Git, reviews due within 14 days, open questions, and decisions that wait for an owner.
- **Each record** has its text, status, owner and review dates, the records it links to and the records that link to it. Mermaid diagrams are drawn inside the text.
- **Health** lists the same findings as `npm run health`.

Saved edits appear without a reload. A record with invalid front matter leaves the lists and appears under Health until it is fixed.

Press `/` or Ctrl+K (Cmd+K on a Mac) to search.

## Open in editor

The button opens the file in the editor that is running. To choose one, set `LAUNCH_EDITOR` to its command:

```bash
LAUNCH_EDITOR=code npm run viewer
```

## Options

Extra arguments go to `astro dev`. For example, `npm run viewer -- --port 4400` uses another port and `npm run viewer -- --no-open` leaves the browser closed. The server answers only on this computer unless you pass `--host`. The command also turns off Astro's usage reports.

To write a static copy to `node_modules/.dist`, run this in the `viewer` folder:

```bash
ASTRO_TELEMETRY_DISABLED=1 npm run build
```

The copy contains the full text of every record, so treat it like the repository itself. A project has no workflow that publishes it. Two settings help if you host a copy yourself: `-- --base /folder/` for a site that is not at the root of its address, and `VIEWER_GITHUB_URL`, such as `https://github.com/OWNER/REPO/blob/main`, which replaces "Open in editor" with a link to the file on GitHub.

## How it is built

The starter's ADR-0002 explains the choice of Astro and shadcn/ui.

| Path | Purpose |
| --- | --- |
| `src/lib/workspace.mjs` | The only file that reads the repository. It uses the functions in `tools/`, so the viewer and the checks agree. |
| `src/content.config.ts` | Loads the records and watches the files for changes |
| `src/components/` | Screens. `ui/` holds the shadcn/ui components. |
| `src/styles/` | Colors and layout |

The tests are in the starter, in `tests/viewer.test.mjs`. Upgrades refuse file names with characters such as `[`, so `astro.config.mjs` adds the routes instead of `src/pages/[...path].astro`.
