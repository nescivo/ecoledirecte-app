# Mon École — client web EcoleDirecte (non officiel)

Site web (React + Vite) et application installable. Comptes élève et parent (choix de l'enfant) :
notes, emploi du temps, devoirs, messagerie, vie scolaire, documents, ressources.

## Lancer en local

    npm install
    npm run dev        # http://localhost:5173

Production : `npm run build && npm start` (port 3000, ou `PORT=…`).

### Compte démo

Le bouton « Essayer avec un compte démo » de l'écran de connexion ouvre un compte parent fictif
(2 enfants, notes sur l'année, emploi du temps, devoirs, messages). Les données sont générées dans
le navigateur (`src/api/demo.ts`), sans aucun appel à EcoleDirecte.

### Session et « Rester connecté »

Par défaut, la session reste dans l'onglet (`sessionStorage`) : un rechargement ne déconnecte pas, la
fermeture de l'onglet si. Si la case « Rester connecté sur cet appareil » est cochée à la connexion :

- les jetons de session sont gardés dans `localStorage` ;
- les dernières données consultées sont gardées sur l'appareil (IndexedDB), pour un affichage immédiat
  et une consultation hors ligne (bandeau « Hors ligne » et bouton Réessayer) ;
- l'appareil est mémorisé (`ed-device` : un `uuid` fixe et les `cn`/`cv` reçus après la question de
  sécurité, renvoyés dans `fa` au login). EcoleDirecte reconnaît alors l'appareil : plus de question de
  sécurité ni de mail « nouvelle connexion » à chaque fois. Se connecter sans cocher la case l'oublie.

La déconnexion efface la session et les données, mais garde l'appareil reconnu. Le mot de passe n'est
jamais stocké, dans aucun cas.

## Fonctions du site

- **Une adresse par page** (`/notes`, `/agenda`, `/messages/<boîte>/<id>`, `/devoirs/seances`…) :
  bouton Retour, rechargement et liens partageables. Routeur maison dans `src/router.ts`.
- **Application installable** (PWA) : `public/manifest.webmanifest`, icônes dans `public/icons/`
  (régénérées depuis `icon.svg` par `npm run icons`), service worker `public/sw.js`. Le service worker
  met en cache l'interface seulement ; il ne touche jamais aux appels `/api/`.
- **Recherche globale** : ⌘K (Ctrl+K) parmi les rubriques, messages, devoirs, notes et documents.
  `?` affiche la liste des raccourcis (`G` puis `A`/`N`/`E`/`D`/`M`/`V`, `/`, `J`/`K`, Échap…).
- **Notes** : moyennes de classe par matière, simulateur de note (n'est pas enregistré), impression.
- **Emploi du temps** : export `.ics` des 4 prochaines semaines (cours et contrôles) pour un agenda.
- **Notifications** : réglage dans l'onglet Plus (ou la cloche). Elles fonctionnent **uniquement
  pendant que le site est ouvert** (vérification toutes les 15 minutes, dans le navigateur). Des
  notifications site fermé demanderaient un serveur qui garde les jetons de session de chaque
  utilisateur pour interroger EcoleDirecte à sa place : ce n'est volontairement pas fait.

## Architecture

- `src/api/ed.ts` : client API (login, GTK, double authentification, endpoints). Référence pour le portage Swift.
- `src/api/offline.ts` : choix du stockage de session et cache hors ligne.
- `server/edProxy.mjs` : proxy sans état vers `api.ecoledirecte.com` (le navigateur ne peut pas l'appeler à cause de CORS).
  Il ne stocke ni ne journalise rien. Même logique côté Cloudflare dans `functions/api/ed/[[path]].js`.
- `server/guard.mjs` : protections communes aux deux proxys (voir ci-dessous).
- `server/headers.mjs` : en-têtes de sécurité (CSP, etc.). `npm run headers` régénère `public/_headers`
  pour Cloudflare Pages ; à relancer après toute modification.
- `src/views/` : un écran par fonctionnalité, chargés à la demande.
- Le HTML venant d'EcoleDirecte (devoirs, messages) est nettoyé avec DOMPurify.

### Protection du relais

Le relais refuse :

- les requêtes qui ne viennent pas du site lui-même (en-tête `X-Mon-Ecole`, `Sec-Fetch-Site`, `Origin`) ;
- les chemins, verbes et paramètres qui ne figurent pas dans la liste de ceux utilisés par le site ;
- au-delà de 240 requêtes par minute et par adresse IP (12 pour la connexion).

Sur Cloudflare, cette limite est gardée en mémoire par instance : pour une limite stricte, ajouter une
règle **Security → WAF → Rate limiting rules** sur le chemin `/api/ed/login.awp` (offre gratuite).

## Variables d'environnement

- `ED_VERSION` : paramètre `v=` envoyé à l'API (défaut `8.1.0`). À aligner sur la version du site officiel si l'API refuse les requêtes.
- `ED_BASE` : URL de base de l'API (utile pour tester avec un serveur factice).
- `ALLOWED_ORIGINS` : autres origines autorisées à utiliser le relais, séparées par des virgules
  (ex. `https://ecole.exemple.fr`). Inutile si le site et le relais sont à la même adresse.
- `TRUST_PROXY` : `0` pour ignorer les en-têtes `X-Forwarded-*` (serveur Node exposé directement).

## Tests

    npm test                                  # tests unitaires du relais
    npm run build && npm run test:e2e         # parcours complets dans Chromium + accessibilité (axe)

Les tests de bout en bout lancent un faux serveur EcoleDirecte (`tests/mock-ed.mjs`) : aucun vrai compte
n'est utilisé. Ils tournent aussi automatiquement sur GitHub (`.github/workflows/web.yml`) à chaque push.

## Avertissement

L'API n'est pas publique et peut changer sans préavis. Application non affiliée à Aplim / EcoleDirecte.

## Mettre le site en ligne gratuitement (Cloudflare Workers)

Le dépôt contient `wrangler.jsonc` et `worker.js` : le site (`dist/`) est servi par Cloudflare et seul
`/api/*` passe par le relais (le même code que `functions/`, ci-dessous).

1. Cloudflare → **Workers & Pages** → **Create application** → **Import a repository** → `nescivo/ecoledirecte-app`.
2. Réglages :
   - **Build command** : `npm run build`
   - **Deploy command** : `npx wrangler deploy` (par défaut)
   - **Advanced settings → Root directory** (ou *Path*) : `web`
   - **Advanced settings → Build variables** : `NODE_VERSION` = `22`
3. **Deploy**. Le site est en ligne sur `https://ecoledirecte-app.<compte>.workers.dev`.
4. Adresse personnalisée : dans le Worker, **Settings → Domains & Routes → Add → Custom domain**. Le
   domaine doit être géré par Cloudflare ; sinon ajouter chez le registraire un CNAME vers l'adresse
   `workers.dev` n'est pas accepté : déplacer le domaine (ses DNS) chez Cloudflare.

Chaque push sur `main` redéploie automatiquement.

## Variante : Cloudflare Pages

Le site a besoin d'un petit relais vers EcoleDirecte (le navigateur ne peut pas l'appeler directement).
Sur Cloudflare Pages, ce relais est déjà prêt dans `functions/api/ed/[[path]].js` (Pages Functions,
inclus dans l'offre gratuite) : il ne stocke ni ne journalise aucun identifiant.

1. Cloudflare → **Workers & Pages** → **Create** → onglet **Pages** → **Connect to Git** → dépôt `ecoledirecte-app`.
2. Réglages de build :
   - **Framework preset** : `None`
   - **Build command** : `npm run build`
   - **Build output directory** : `dist`
   - **Root directory (advanced)** : `web`
   - Variable d'environnement : `NODE_VERSION` = `22`
3. **Save and Deploy**. Le site est en ligne sur `https://<nom>.pages.dev`, puis on peut ajouter un
   sous-domaine (ex. `ecole.necivo.com`) dans **Custom domains**.

Chaque `git push` sur `main` redéploie automatiquement.
Pour réserver l'accès à quelques personnes : **Cloudflare Zero Trust → Access** (gratuit jusqu'à 50 utilisateurs).
