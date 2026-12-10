// Proxy minimal vers l'API EcoleDirecte.
// Nécessaire car le navigateur ne peut pas appeler api.ecoledirecte.com directement (CORS).
// Il est sans état : il ne stocke ni ne journalise aucun identifiant, token ou contenu.

import { checkOrigin, checkRoute, isLoginPath, rateLimiter } from './guard.mjs';

const ED_BASE = process.env.ED_BASE || 'https://api.ecoledirecte.com/v3';
const ED_VERSION = process.env.ED_VERSION || '8.1.0';
const USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

const MAX_BODY = 64 * 1024;
const ALLOWED_ORIGINS = process.env.ALLOWED_ORIGINS || '';
// Derrière un proxy (Codespaces, hébergeur), l'adresse du client est dans X-Forwarded-For.
const TRUST_PROXY = process.env.TRUST_PROXY !== '0';

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) {
        reject(new Error('body too large'));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function sendJson(res, status, obj, extraHeaders = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', ...extraHeaders });
  res.end(JSON.stringify(obj));
  return true;
}

/** Middleware compatible Connect (Vite) et http natif. */
export function edProxy() {
  const limited = rateLimiter();
  return async function handler(req, res, next) {
    const url = new URL(req.url, 'http://local');
    if (!url.pathname.startsWith('/api/ed/')) return next ? next() : false;
    const path = url.pathname.slice('/api/ed/'.length);

    // Contrôles : origine, débit, chemin autorisé.
    const get = (name) => {
      const v = req.headers[name];
      return Array.isArray(v) ? v[0] : v;
    };
    const proto = (TRUST_PROXY && get('x-forwarded-proto')?.split(',')[0].trim()) || 'http';
    const host = (TRUST_PROXY && get('x-forwarded-host')) || get('host') || '';
    const refused = checkOrigin(get, `${proto}://${host}`, ALLOWED_ORIGINS);
    if (refused) return sendJson(res, 403, { code: 403, message: refused });
    const ip = (TRUST_PROXY && get('x-forwarded-for')?.split(',')[0].trim()) || req.socket?.remoteAddress || '';
    if (limited(ip, isLoginPath(path))) return sendJson(res, 429, { code: 429, message: 'Trop de requêtes. Veuillez patienter une minute.' }, { 'Retry-After': '60' });

    try {
      // 1) Récupération du cookie GTK, obligatoire avant le login.
      if (url.pathname === '/api/ed/gtk' && req.method === 'GET') {
        const r = await fetch(`${ED_BASE}/login.awp?gtk=1&v=${ED_VERSION}`, {
          headers: { 'User-Agent': USER_AGENT },
        });
        const cookies = r.headers.getSetCookie?.() ?? [];
        const pairs = cookies.map((c) => c.split(';')[0]);
        const gtk = pairs.find((p) => p.startsWith('GTK='))?.slice(4) ?? '';
        // Diagnostic (noms des cookies seulement, jamais leurs valeurs)
        console.log(`[ed] gtk: HTTP ${r.status}, ${pairs.length} cookie(s) reçu(s), GTK ${gtk ? 'OK' : 'ABSENT'}`);
        return sendJson(res, 200, { gtk, cookie: pairs.join('; ') });
      }

      // 2) Relais générique des appels API.
      if (req.method !== 'POST') return sendJson(res, 405, { code: 405, message: 'Method not allowed' });
      const qs = new URLSearchParams(url.search);
      const bad = checkRoute(path, qs);
      if (bad) return sendJson(res, 400, { code: 400, message: bad });
      qs.set('v', ED_VERSION);

      const headers = {
        'User-Agent': USER_AGENT,
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json, text/plain, */*',
      };
      const token = req.headers['x-token'];
      const gtk = req.headers['x-gtk'];
      const cookie = req.headers['x-ed-cookie'];
      const twofa = req.headers['x-ed-2fa-token'];
      if (typeof token === 'string' && token) headers['X-Token'] = token;
      if (typeof gtk === 'string' && gtk) headers['X-Gtk'] = gtk;
      if (typeof cookie === 'string' && cookie) headers['Cookie'] = cookie;
      if (typeof twofa === 'string' && twofa) headers['2FA-Token'] = twofa;

      const body = await readBody(req);
      const r = await fetch(`${ED_BASE}/${path}?${qs}`, { method: 'POST', headers, body });
      const buf = Buffer.from(await r.arrayBuffer());
      const upstreamType = r.headers.get('content-type') || '';
      // Les fichiers (bulletins, pièces jointes…) sont relayés tels quels ; le reste est du JSON.
      const isFile = path === 'telechargement.awp' && !upstreamType.includes('json');
      // Diagnostic : chemin, code EcoleDirecte et présence des en-têtes (jamais de valeurs ni de contenu)
      let code = isFile ? 'fichier' : '?';
      if (!isFile) try { code = JSON.parse(buf.toString('utf8')).code; } catch {}
      console.log(`[ed] ${path} -> HTTP ${r.status}, code ${code} (X-Gtk ${gtk ? 'oui' : 'non'}, Cookie ${cookie ? 'oui' : 'non'}, X-Token ${token ? 'oui' : 'non'}, 2FA-Token ${twofa ? 'oui' : 'non'}, ${(r.headers.getSetCookie?.() ?? []).length} cookie(s) reçu(s))`);
      const out = { 'Content-Type': isFile ? upstreamType || 'application/octet-stream' : 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
      const newToken = r.headers.get('x-token');
      if (newToken) out['X-Token'] = newToken;
      const newTwofa = r.headers.get('2fa-token');
      if (newTwofa) out['X-Ed-2fa-Token'] = newTwofa;
      res.writeHead(r.status, out);
      res.end(buf);
    } catch (e) {
      sendJson(res, 502, { code: 502, message: 'EcoleDirecte injoignable' });
    }
    return true;
  };
}
