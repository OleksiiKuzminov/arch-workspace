import { fileURLToPath } from 'node:url';
import react from '@astrojs/react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'astro/config';

// The workspace tools read from the current directory, so work from the repository root.
process.chdir(fileURLToPath(new URL('..', import.meta.url)));

// Routes are added here because the starter's upgrade tool does not accept file names with brackets.
const routes = {
  name: 'viewer-routes',
  hooks: {
    'astro:config:setup'({ injectRoute }) {
      injectRoute({ pattern: '/[...path]', entrypoint: './src/routes/screen.astro' });
      injectRoute({ pattern: '/[...home]/search.json', entrypoint: './src/routes/search.ts' });
    }
  }
};

export default defineConfig({
  // Git and the workspace checks skip node_modules, so a build never mixes with the records.
  outDir: './node_modules/.dist',
  devToolbar: { enabled: false },
  integrations: [react(), routes],
  vite: {
    plugins: [tailwindcss()],
    optimizeDeps: { include: ['mermaid'] }
  }
});
