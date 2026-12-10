// Proxy EcoleDirecte pour Cloudflare Pages (Pages Functions).
// Même rôle que server/edProxy.mjs : le navigateur ne peut pas appeler api.ecoledirecte.com (CORS).
// Sans état : il ne stocke ni ne journalise aucun identifiant, jeton ou contenu.

const USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const PATH_RE = /^[A-Za-z0-9_\-\/]+\.awp$/;
const MAX_BODY = 64 * 1024;

const json = (status, obj, extra = {}) =>
  new Response(JSON.stringify(obj), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extra },
  });

export async function onRequest({ request, env }) {
  const ED_BASE = env.ED_BASE || 'https://api.ecoledirecte.com/v3';
  const ED_VERSION = env.ED_VERSION || '8.1.0';
  const url = new URL(request.url);
  if (!url.pathname.startsWith('/api/ed/')) return json(404, { code: 404, message: 'Introuvable' });
  const path = url.pathname.slice('/api/ed/'.length);

  try {
    // 1) Cookie GTK, obligatoire avant le login.
    if (path === 'gtk' && request.method === 'GET') {
      const r = await fetch(`${ED_BASE}/login.awp?gtk=1&v=${ED_VERSION}`, { headers: { 'User-Agent': USER_AGENT } });
      const pairs = (r.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0]);
      const gtk = pairs.find((p) => p.startsWith('GTK='))?.slice(4) ?? '';
      return json(200, { gtk, cookie: pairs.join('; ') });
    }

    // 2) Relais des appels API.
    if (request.method !== 'POST') return json(405, { code: 405, message: 'Method not allowed' });
    if (!PATH_RE.test(path) || path.startsWith('/') || path.includes('..') || path.includes('//')) return json(400, { code: 400, message: 'Chemin invalide' });
    const body = await request.text();
    if (body.length > MAX_BODY) return json(413, { code: 413, message: 'Requête trop volumineuse' });

    const qs = new URLSearchParams(url.search);
    qs.set('v', ED_VERSION);
    const headers = {
      'User-Agent': USER_AGENT,
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json, text/plain, */*',
    };
    const h = (name) => request.headers.get(name);
    if (h('x-token')) headers['X-Token'] = h('x-token');
    if (h('x-gtk')) headers['X-Gtk'] = h('x-gtk');
    if (h('x-ed-cookie')) headers['Cookie'] = h('x-ed-cookie');
    if (h('x-ed-2fa-token')) headers['2FA-Token'] = h('x-ed-2fa-token');

    const r = await fetch(`${ED_BASE}/${path}?${qs}`, { method: 'POST', headers, body });
    const upstreamType = r.headers.get('content-type') || '';
    // Les fichiers (bulletins, pièces jointes…) sont relayés tels quels ; le reste est du JSON.
    const isFile = path === 'telechargement.awp' && !upstreamType.includes('json');
    const out = { 'Content-Type': isFile ? upstreamType || 'application/octet-stream' : 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
    const newToken = r.headers.get('x-token');
    if (newToken) out['X-Token'] = newToken;
    const newTwofa = r.headers.get('2fa-token');
    if (newTwofa) out['X-Ed-2fa-Token'] = newTwofa;
    return new Response(await r.arrayBuffer(), { status: r.status, headers: out });
  } catch {
    return json(502, { code: 502, message: 'EcoleDirecte injoignable' });
  }
}
