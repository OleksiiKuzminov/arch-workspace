import fs from 'node:fs';
import path from 'node:path';
import { defineCollection } from 'astro:content';
import type { Loader } from 'astro/loaders';
import { loadWorkspaces } from './lib/workspace.mjs';

const watched = ['docs', 'architecture', 'catalog', 'examples', 'README.md', 'sources.yaml', 'workspace.yaml'].map(p => path.resolve(p));

const workspace: Loader = {
  name: 'workspace',
  async load({ store, config, watcher, logger }) {
    const base = config.base.endsWith('/') ? config.base : config.base + '/';
    const sync = () => {
      const projects = loadWorkspaces({ base, github: process.env.VIEWER_GITHUB_URL });
      store.clear();
      for (const project of projects) store.set({ id: project.home, data: project });
    };
    sync();
    if (!watcher) return;

    // Read everything again after a change. Links and findings of other records may depend on the edited one.
    let timer: NodeJS.Timeout;
    const reload = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        try {
          sync();
          logger.info('Records reloaded');
        } catch (error) {
          logger.error('Kept the last readable version. ' + (error as Error).message);
        }
      }, 100);
    };
    watcher.add(watched);
    watcher.on('all', (_event, file) => {
      if (watched.some(p => file === p || file.startsWith(p + path.sep))) reload();
    });
    // A commit changes no record, but it does change the recent list.
    fs.watchFile('.git/logs/HEAD', { interval: 2000, persistent: false }, reload);
  }
};

export const collections = { projects: defineCollection({ loader: workspace }) };
