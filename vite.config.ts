import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
// @ts-ignore - JS module
import { edProxy } from './server/edProxy.mjs';

export default defineConfig({
  plugins: [
    react(),
    {
      // List of the site's files, cached by the service worker for full offline use.
      name: 'precache-list',
      apply: 'build',
      generateBundle(_, bundle) {
        const files = Object.keys(bundle).filter((f) => f.startsWith('assets/')).map((f) => `/${f}`);
        this.emitFile({ type: 'asset', fileName: 'precache.json', source: JSON.stringify(files) });
      },
    },
    {
      name: 'ecoledirecte-proxy',
      configureServer(server) {
        server.middlewares.use(edProxy());
      },
    },
  ],
  server: {
    // Allow the URL provided by GitHub Codespaces (*.app.github.dev)
    allowedHosts: ['.app.github.dev'],
  },
});
