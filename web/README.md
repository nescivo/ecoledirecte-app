# Mon École — client web EcoleDirecte (non officiel)

Prototype web (React + Vite) pour tester l'API EcoleDirecte avant l'app iOS.
Comptes élève et parent (choix de l'enfant) : notes, emploi du temps, devoirs, messagerie.

## Lancer en local

    npm install
    npm run dev        # http://localhost:5173

Production : `npm run build && npm start` (port 3000, ou `PORT=…`).

### Compte démo

Le bouton « Essayer avec un compte démo » de l'écran de connexion ouvre un compte parent fictif
(2 enfants, notes sur l'année, emploi du temps, devoirs, messages). Les données sont générées dans
le navigateur (`src/api/demo.ts`), sans aucun appel à EcoleDirecte.

### Session

La session est conservée dans l'onglet (`sessionStorage`) : un rechargement de page ne déconnecte pas.
Elle disparaît à la fermeture de l'onglet ou à la déconnexion. Le mot de passe n'est jamais stocké.

## Architecture

- `src/api/ed.ts` : client API (login, GTK, double authentification, endpoints). Référence pour le portage Swift.
- `server/edProxy.mjs` : proxy sans état vers `api.ecoledirecte.com` (le navigateur ne peut pas l'appeler à cause de CORS).
  Il ne relaie que des chemins `*.awp` et ne stocke ni ne journalise rien.
- `src/views/` : un écran par fonctionnalité.
- Le HTML venant d'EcoleDirecte (devoirs, messages) est nettoyé avec DOMPurify.

## Variables d'environnement

- `ED_VERSION` : paramètre `v=` envoyé à l'API (défaut `4.75.0`). À aligner sur la version du site officiel si l'API refuse les requêtes.
- `ED_BASE` : URL de base de l'API (utile pour tester avec un serveur factice).

## Avertissement

L'API n'est pas publique et peut changer sans préavis. Application non affiliée à Aplim / EcoleDirecte.
