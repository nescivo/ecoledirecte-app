// Point d'entrée Cloudflare Workers (écran « Workers » de Cloudflare, `npx wrangler deploy`).
// Les fichiers du site (dist/) sont servis par Cloudflare ; seul /api/ed/* passe par ce code,
// qui réutilise le relais EcoleDirecte de functions/ (le même que sur Cloudflare Pages).

import { onRequest } from './functions/api/ed/[[path]].js';

export default {
  fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname.startsWith('/api/')) return onRequest({ request, env });
    return env.ASSETS.fetch(request);
  },
};
