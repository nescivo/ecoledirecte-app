# Mon École — app iPhone (SwiftUI)

App native iOS 17+ pour suivre la scolarité sur EcoleDirecte : notes, agenda, devoirs et contenu des séances,
messagerie (avec pièces jointes), vie scolaire, documents, ressources (cantine, formulaires, manuels, cloud).
Comptes **parent** (plusieurs enfants) et **élève**, plus un **compte démo** sans connexion.

## Lancer l'app sur le Mac

1. Installer **Xcode 16 ou plus récent** (App Store).
2. Récupérer le projet :
   ```bash
   git clone https://github.com/nescivo/ecoledirecte-app.git
   ```
   (ou `git pull` si le dossier existe déjà)
3. Ouvrir `ios/MonEcole.xcodeproj` (double-clic).
4. En haut, choisir un simulateur (ex. **iPhone 16**), puis **⌘R** (ou le bouton ▶︎).
5. Sur l'écran de connexion : **« Essayer avec un compte démo »**, ou un compte EcoleDirecte.

### Sur un iPhone

1. Brancher l'iPhone au Mac (câble), l'accepter (« Se fier à cet ordinateur »).
2. Dans Xcode : cliquer sur le projet **MonEcole** → onglet **Signing & Capabilities** →
   **Team** : choisir son identifiant Apple (« Add an Account… » si besoin, un compte gratuit suffit pour tester).
3. Si Xcode signale que l'identifiant `com.nescivo.monecole` est pris, le remplacer par un autre unique
   (ex. `com.tonnom.monecole`).
4. Choisir l’iPhone en haut, puis **⌘R**. Sur l'iPhone : Réglages → Confidentialité et sécurité →
   **Mode développeur** à activer la première fois ; puis Réglages → Général → VPN et gestion de l'appareil →
   faire confiance au profil développeur.

> Avec un compte Apple gratuit, l'app installée expire au bout de 7 jours (il suffit de relancer depuis Xcode).
> Pour TestFlight et l'App Store, il faut l'Apple Developer Program (99 €/an).

## Organisation

```
MonEcole/
  App/        point d'entrée, état de l'app (session, enfant choisi, devoirs cochés)
  API/        client EcoleDirecte (portage de web/src/api/ed.ts), modèles, compte démo
  Views/      écrans : Aujourd'hui, Agenda, Devoirs, Messages, et sous « Plus » : Notes, Vie scolaire,
              Documents, Ressources ; connexion
  Assets.xcassets  icône et couleur principale
```

- Les appels partent **directement** de l'iPhone vers `api.ecoledirecte.com` (pas besoin du proxy du site web).
- Connexion identique au site : jeton GTK, identifiant / mot de passe, question de sécurité si nouvel appareil.
- **Le mot de passe n'est jamais enregistré** par l'app ; seule la session (jetons) est gardée dans le
  trousseau de l'iPhone. L'iPhone peut proposer le mot de passe via le remplissage automatique d'iOS.
- Devoirs : si EcoleDirecte refuse de cocher depuis le compte (cas possible des comptes parents),
  les coches sont gardées sur l'iPhone.
- Messagerie : la recherche porte sur l'objet, l'expéditeur et le contenu des messages **déjà lus**
  (ouvrir un message non lu le marquerait comme lu chez EcoleDirecte).
- Fichiers (pièces jointes, documents, fiches des devoirs, cloud) : téléchargés dans un dossier temporaire
  protégé, puis ouverts en aperçu (Coup d'œil), d'où l'on peut les partager ou les enregistrer.
- Les rubriques dont le module est désactivé par l'établissement sont masquées ; un bloc de « Ressources »
  indisponible (cloud, espaces de travail…) est simplement omis.
- L'envoi de messages n'est pas proposé : cette partie de l'API n'est pas documentée.
