import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
// @ts-ignore - module JS
import { edProxy } from './server/edProxy.mjs';

export default defineConfig({
  plugins: [
    react(),
    {
      // Liste des fichiers du site, mis en cache par le service worker pour un usage hors ligne complet.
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
    // Autorise l'adresse fournie par GitHub Codespaces (*.app.github.dev)
    allowedHosts: ['.app.github.dev'],
  },
});
