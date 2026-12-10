import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
// @ts-ignore - module JS
import { edProxy } from './server/edProxy.mjs';

export default defineConfig({
  plugins: [
    react(),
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
