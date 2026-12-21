# EcoleDirecte App (unofficial)

A modern, fast and privacy-friendly web client for [EcoleDirecte](https://www.ecoledirecte.com), for both **students** and **parents**: grades, timetable, homework, messages and more. It works in any browser and can be installed as an app on phones and computers.

> [!WARNING]
> The EcoleDirecte API is not public and may change without notice. This project is **not affiliated with Aplim / EcoleDirecte**.

## Screenshots (demo data)

| Home (mobile) | Timetable (mobile) | Homework (mobile) |
|---|---|---|
| <img src="docs/screenshots/mobile-accueil.png" width="300" alt="Home screen on mobile"> | <img src="docs/screenshots/mobile-emploi-du-temps.png" width="300" alt="Timetable on mobile"> | <img src="docs/screenshots/mobile-devoirs.png" width="300" alt="Homework on mobile"> |

![Grades on desktop](docs/screenshots/desktop-notes.png)

![Weekly view on desktop](docs/screenshots/desktop-semaine.png)

![Messages in dark mode](docs/screenshots/desktop-messagerie-sombre.png)

## Features

- **Student and parent accounts**, with a child picker for parents.
- **Grades**: class averages per subject, a grade simulator (nothing is saved) and printing.
- **Timetable**: day and week views, and `.ics` export of the next 4 weeks (lessons and tests) to any calendar app.
- **Homework**, **messages**, **school life** (absences, sanctions…), **documents** and **resources**.
- **One URL per page** (`/notes`, `/agenda`, `/messages/<mailbox>/<id>`, `/devoirs/seances`…): the Back button, reloading and sharing links all work.
- **Installable app (PWA)** for mobile and desktop, with light and dark themes.
- **Offline mode**: with “Stay signed in”, the latest data is kept on the device and shown instantly, even without a connection.
- **Global search** (<kbd>⌘K</kbd> / <kbd>Ctrl+K</kbd>) across sections, messages, homework, grades and documents. Press <kbd>?</kbd> to list keyboard shortcuts (<kbd>G</kbd> then a letter, <kbd>/</kbd>, <kbd>J</kbd>/<kbd>K</kbd>, <kbd>Esc</kbd>…).
- **Notifications** for new messages, grades and homework.
- **Demo account**: try the whole app with fake data, without an EcoleDirecte account.

The interface is in French, like EcoleDirecte itself.

## Quick start

Requirements: **Node.js 22**.

```bash
npm install
npm run dev        # http://localhost:5173
```

Then click **“Essayer avec un compte démo”** (try with a demo account) on the login screen to explore the app with fake data, or sign in with your own EcoleDirecte credentials.

Production build:

```bash
npm run build
npm start          # http://localhost:3000 (or PORT=…)
```

A ready-to-use [Dev Container](.devcontainer/devcontainer.json) is also provided (e.g. for GitHub Codespaces): it installs dependencies and starts the dev server automatically.

## Privacy and security

- Your password is **never stored**, anywhere.
- The relay that forwards requests to EcoleDirecte (needed because browsers can't call its API directly, due to CORS) is **stateless**: it stores and logs nothing.
- HTML coming from EcoleDirecte (homework, messages) is sanitized with DOMPurify, and strict security headers (CSP…) are applied.
- Notifications run **only while the site is open** (a check every 15 minutes, in the browser). Notifications with the site closed would need a server holding every user's session tokens to query EcoleDirecte on their behalf: this is deliberately not done.

### Sessions and “Stay signed in”

By default, the session lives in the browser tab (`sessionStorage`): reloading keeps you signed in, closing the tab signs you out. If **“Rester connecté sur cet appareil”** (stay signed in on this device) is checked at login:

- session tokens are kept in `localStorage`;
- the latest data viewed is kept on the device (IndexedDB), for instant display and offline use (an “offline” banner and a Retry button are shown);
- the device is remembered (`ed-device`: a fixed `uuid` plus the `cn`/`cv` values received after the security question, sent back in `fa` at login). EcoleDirecte then recognizes the device: no more security question or “new login” email every time. Signing in without checking the box forgets it.

Logging out clears the session and the data, but keeps the device recognized.

### Relay protection

The relay refuses:

- requests that don't come from the site itself (`X-Mon-Ecole` header, `Sec-Fetch-Site`, `Origin`);
- paths, methods and parameters that aren't on the list of those used by the site;
- more than 240 requests per minute per IP address (12 for login).

On Cloudflare this limit is kept in memory per instance: for a strict limit, add a **Security → WAF → Rate limiting rules** rule on the `/api/ed/login.awp` path (free plan).

## Project structure

| Path | Contents |
|---|---|
| `src/api/ed.ts` | EcoleDirecte API client (login, GTK, two-factor authentication, endpoints) |
| `src/api/offline.ts` | Session storage choice and offline cache |
| `src/api/demo.ts` | Demo account, with data generated in the browser |
| `src/views/` | One screen per feature, lazy-loaded |
| `src/router.ts` | Small home-made router (browser History API) |
| `server/edProxy.mjs` | Stateless relay to `api.ecoledirecte.com` for the Node server |
| `server/guard.mjs` | Protection rules shared by both relays (see above) |
| `server/headers.mjs` | Security headers (CSP…). `npm run headers` regenerates `public/_headers` for Cloudflare; run it after any change |
| `functions/`, `worker.js` | The same relay for Cloudflare Pages / Workers |
| `public/` | PWA manifest, icons (regenerated from `icon.svg` with `npm run icons`) and service worker. The service worker only caches the interface, never `/api/` calls |
| `tests/` | Relay unit tests, end-to-end tests and a mock EcoleDirecte server |

## Environment variables

| Variable | Description |
|---|---|
| `ED_VERSION` | `v=` parameter sent to the API (default `8.1.0`). Align it with the official website's version if the API starts rejecting requests. |
| `ED_BASE` | Base URL of the API (useful to test against a mock server). |
| `ALLOWED_ORIGINS` | Other origins allowed to use the relay, comma-separated (e.g. `https://school.example.com`). Not needed when the site and the relay share the same address. |
| `TRUST_PROXY` | Set to `0` to ignore `X-Forwarded-*` headers (Node server exposed directly). |

## Tests

```bash
npm test                               # relay unit tests
npm run build && npm run test:e2e      # end-to-end flows in Chromium + accessibility checks (axe)
```

End-to-end tests run against a fake EcoleDirecte server (`tests/mock-ed.mjs`): no real account is used. They can also be run on GitHub Actions (**Actions → “CI” → Run workflow**).

## Deployment (free)

### Cloudflare Workers (recommended)

The repository contains `wrangler.jsonc` and `worker.js`: the site (`dist/`) is served by Cloudflare and only `/api/*` goes through the relay (the same code as `functions/`, below).

1. Cloudflare → **Workers & Pages** → **Create application** → **Import a repository** → `nescivo/ecoledirecte-app`.
2. Settings:
   - **Build command**: `npm run build`
   - **Deploy command**: `npx wrangler deploy` (default)
   - **Advanced settings → Root directory** (or *Path*): leave empty
   - **Advanced settings → Build variables**: `NODE_VERSION` = `22`
3. **Deploy**. The site is live at `https://ecoledirecte-app.<account>.workers.dev`.
4. Custom domain: in the Worker, **Settings → Domains & Routes → Add → Custom domain**. The domain must be managed by Cloudflare (its DNS): a plain CNAME at another DNS provider pointing to the `workers.dev` address does not work.

Every push to `main` redeploys automatically.

### Cloudflare Pages (alternative)

The relay is ready in `functions/api/ed/[[path]].js` (Pages Functions, included in the free plan).

1. Cloudflare → **Workers & Pages** → **Create** → **Pages** tab → **Connect to Git** → `ecoledirecte-app` repository.
2. Build settings:
   - **Framework preset**: `None`
   - **Build command**: `npm run build`
   - **Build output directory**: `dist`
   - Environment variable: `NODE_VERSION` = `22`
3. **Save and Deploy**. The site is live at `https://<name>.pages.dev`; a custom subdomain can then be added under **Custom domains**.

To restrict access to a few people: **Cloudflare Zero Trust → Access** (free for up to 50 users).

## Disclaimer

This is an independent project, not affiliated with, endorsed by or supported by Aplim / EcoleDirecte. Use it at your own risk; the unofficial API it relies on may break at any time.
