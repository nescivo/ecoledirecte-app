// Règles communes aux deux proxys (serveur Node et Cloudflare Pages) : le proxy ne relaie que
// les appels dont l'application a besoin, venant de l'application elle-même, à un rythme raisonnable.
// Aucune dépendance à Node : ce fichier est aussi utilisé par la fonction Cloudflare.

/** En-tête ajouté par l'application : un site tiers ne peut pas l'envoyer sans autorisation CORS (jamais accordée). */
export const APP_HEADER = 'x-mon-ecole';

const ID = '\\d{1,10}';
const DAY = '\\d{4}-\\d{2}-\\d{2}';

/** Points d'accès EcoleDirecte utilisés par l'application, et verbes permis pour chacun. */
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

/** Vérifie le chemin et le verbe demandés. Renvoie un message d'erreur, ou null si la requête est permise. */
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
 * Requête venue de l'application (même site) ? Les navigateurs envoient Origin / Sec-Fetch-Site ;
 * un site tiers ne peut ni les falsifier ni ajouter l'en-tête de l'application.
 * `allowed` : origines supplémentaires permises (variable ALLOWED_ORIGINS, séparées par des virgules).
 */
export function checkOrigin(get, selfOrigin, allowed = '') {
  if (get(APP_HEADER) !== '1') return 'Requête refusée';
  const origin = get('origin');
  const extra = allowed.split(',').map((x) => x.trim()).filter(Boolean);
  if (origin && extra.includes(origin)) return null;
  // Navigateurs récents : leur propre verdict, impossible à falsifier depuis un autre site.
  const site = get('sec-fetch-site');
  if (site) return site === 'same-origin' ? null : 'Origine refusée';
  // Navigateurs plus anciens : comparaison de l'origine annoncée.
  if (origin && origin !== selfOrigin) return 'Origine refusée';
  return null;
}

/**
 * Limiteur de débit en mémoire (fenêtre glissante par adresse IP).
 * Sur Cloudflare, il ne vaut que pour une instance : à compléter par une règle de limitation Cloudflare.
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
