// Cloudflare Workers entry point (Cloudflare's "Workers" screen, `npx wrangler deploy`).
// The site files (dist/) are served by Cloudflare; only /api/ed/* goes through this code,
// which reuses the EcoleDirecte relay from functions/ (the same one as on Cloudflare Pages).

import { onRequest } from './functions/api/ed/[[path]].js';

export default {
  fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname.startsWith('/api/')) return onRequest({ request, env });
    return env.ASSETS.fetch(request);
  },
};
