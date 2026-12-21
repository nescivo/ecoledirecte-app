// Rules shared by both proxies (Node server and Cloudflare Pages): the proxy only relays the calls
// the app needs, coming from the app itself, at a reasonable rate.
// No Node dependency: this file is also used by the Cloudflare function.

/** Header added by the app: a third-party site cannot send it without CORS permission (never granted). */
export const APP_HEADER = 'x-mon-ecole';

const ID = '\\d{1,10}';
const DAY = '\\d{4}-\\d{2}-\\d{2}';

/** EcoleDirecte endpoints used by the app, and the methods allowed for each. */
const ROUTES = [
  [`login`, ['']],
  [`connexion/doubleauth`, ['get', 'post']],
  [`eleves/${ID}/notes`, ['get']],
  [`E/${ID}/emploidutemps`, ['get']],
  [`Eleves/${ID}/cahierdetexte`, ['get', 'put']],
  [`Eleves/${ID}/cahierdetexte/${DAY}`, ['get']],
  [`(eleves|familles)/${ID}/messages`, ['get']],
  [`(eleves|familles)/${ID}/messages/${ID}`, ['get']],
  [`eleves/${ID}/viescolaire`, ['get']],
  [`eleves/${ID}/eleveCarnetCorrespondance`, ['get']],
  [`elevesDocuments`, ['get']],
  [`familledocuments`, ['get']],
  [`telechargement`, ['get']],
  [`E/${ID}/timelineAccueilCommun`, ['get']],
  [`Eleves/${ID}/manuelsNumeriques`, ['get']],
  [`edforms`, ['get']],
  [`menusRestaurationScolaire`, ['get']],
  [`E/${ID}/espacestravail`, ['get']],
  [`cloud/E/${ID}`, ['get']],
].map(([p, verbs]) => ({ re: new RegExp(`^${p}\\.awp$`, 'i'), verbs }));

/** Checks the requested path and method. Returns an error message, or null if the request is allowed. */
export function checkRoute(path, params) {
  const route = ROUTES.find((r) => r.re.test(path));
  if (!route) return 'Chemin non autorisé';
  const verbe = (params.get('verbe') ?? '').toLowerCase();
  if (!route.verbs.includes(verbe)) return 'Action non autorisée';
  for (const k of params.keys()) if (!ALLOWED_PARAMS.has(k)) return 'Paramètre non autorisé';
  return null;
}
const ALLOWED_PARAMS = new Set(['verbe', 'v', 'mode', 'archive', 'anneeArchive', 'fichierId', 'leTypeDeFichier', 'idfolder', 'orderBy', 'order', 'typeRecuperation', 'idClasseur', 'onlyRead', 'query', 'page', 'itemsPerPage', 'getAll', 'anneeMessages']);

/**
 * Does the request come from the app (same site)? Browsers send Origin / Sec-Fetch-Site;
 * a third-party site can neither forge them nor add the app's header.
 * `allowed`: extra allowed origins (ALLOWED_ORIGINS variable, comma-separated).
 */
export function checkOrigin(get, selfOrigin, allowed = '') {
  if (get(APP_HEADER) !== '1') return 'Requête refusée';
  const origin = get('origin');
  const extra = allowed.split(',').map((x) => x.trim()).filter(Boolean);
  if (origin && extra.includes(origin)) return null;
  // Recent browsers: their own verdict, impossible to forge from another site.
  const site = get('sec-fetch-site');
  if (site) return site === 'same-origin' ? null : 'Origine refusée';
  // Older browsers: compare the declared origin.
  if (origin && origin !== selfOrigin) return 'Origine refusée';
  return null;
}

/**
 * In-memory rate limiter (sliding window per IP address).
 * On Cloudflare it only applies per instance: add a Cloudflare rate limiting rule on top of it.
 */
export function rateLimiter({ perMinute = 240, loginPerMinute = 12 } = {}) {
  const hits = new Map();
  let lastSweep = Date.now();
  return function limited(ip, isLogin) {
    const now = Date.now();
    if (now - lastSweep > 60_000) {
      for (const [k, v] of hits) if (!v.some((t) => now - t < 60_000)) hits.delete(k);
      lastSweep = now;
    }
    const key = `${isLogin ? 'L' : 'A'}:${ip || '?'}`;
    const list = (hits.get(key) ?? []).filter((t) => now - t < 60_000);
    list.push(now);
    hits.set(key, list);
    return list.length > (isLogin ? loginPerMinute : perMinute);
  };
}

export const isLoginPath = (path) => /^(login|connexion\/doubleauth)\.awp$/i.test(path) || path === 'gtk';
