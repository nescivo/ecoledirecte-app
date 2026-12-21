# EcoleDirecte App (unofficial)

A modern, fast and privacy-friendly client for [EcoleDirecte](https://www.ecoledirecte.com), for both **students** and **parents**: grades, timetable, homework, messages and more.

> [!WARNING]
> The EcoleDirecte API is not public and may change without notice. This project is **not affiliated with Aplim / EcoleDirecte**.

## Screenshots (demo data)

| Home (mobile) | Timetable (mobile) | Homework (mobile) |
|---|---|---|
| <img src="web/docs/screenshots/mobile-accueil.png" width="300" alt="Home screen on mobile"> | <img src="web/docs/screenshots/mobile-emploi-du-temps.png" width="300" alt="Timetable on mobile"> | <img src="web/docs/screenshots/mobile-devoirs.png" width="300" alt="Homework on mobile"> |

![Grades on desktop](web/docs/screenshots/desktop-notes.png)

![Weekly view on desktop](web/docs/screenshots/desktop-semaine.png)

![Messages in dark mode](web/docs/screenshots/desktop-messagerie-sombre.png)

## Features

- **Student and parent accounts**, with a child picker for parents.
- **Grades**: class averages per subject, a grade simulator (nothing is saved) and printing.
- **Timetable**: day and week views, and `.ics` export of the next 4 weeks (lessons and tests) to any calendar app.
- **Homework**, **messages**, **school life** (absences, sanctions…), **documents** and **resources**.
- **Installable app (PWA)** that works on mobile and desktop, with light and dark themes.
- **Offline mode**: with “Stay signed in”, the latest data is kept on the device and shown instantly, even without a connection.
- **Global search** (<kbd>⌘K</kbd> / <kbd>Ctrl+K</kbd>) and keyboard shortcuts (press <kbd>?</kbd> to list them).
- **Notifications** while the site is open (checked every 15 minutes, in the browser).
- **Demo account**: try the whole app with fake data, without an EcoleDirecte account.

## Privacy

- Your password is **never stored**, anywhere.
- The small relay server that forwards requests to EcoleDirecte (needed because of CORS) is **stateless**: it stores and logs nothing.
- Session data stays in your browser. Logging out clears it.
- HTML coming from EcoleDirecte (homework, messages) is sanitized with DOMPurify, and strict security headers (CSP…) are applied.

## Quick start

Requirements: **Node.js 22**.

```bash
cd web
npm install
npm run dev        # http://localhost:5173
```

Then click **“Essayer avec un compte démo”** on the login screen to explore the app with fake data, or sign in with your own EcoleDirecte credentials.

Production build:

```bash
npm run build
npm start          # http://localhost:3000 (or PORT=…)
```

A ready-to-use [Dev Container](.devcontainer/devcontainer.json) is also provided (e.g. for GitHub Codespaces): it installs dependencies and starts the dev server automatically.

## Repository layout

| Path | Contents |
|---|---|
| [`web/`](web/) | The web app (React + Vite + TypeScript) and its relay server |
| `web/src/api/` | EcoleDirecte API client (login, 2FA, endpoints), offline cache, demo data |
| `web/src/views/` | One screen per feature, lazy-loaded |
| `web/server/` | Node.js server: static files + stateless EcoleDirecte relay |
| `web/functions/`, `web/worker.js` | The same relay for Cloudflare Pages / Workers |
| `web/tests/` | Unit tests and end-to-end tests against a mock EcoleDirecte server |

## Tests

```bash
cd web
npm test                               # relay unit tests
npm run build && npm run test:e2e      # end-to-end flows in Chromium + accessibility checks (axe)
```

End-to-end tests run against a fake EcoleDirecte server (`web/tests/mock-ed.mjs`): no real account is used. They can also be run on GitHub Actions (**Actions → “Site web” → Run workflow**).

## Deployment

The app can be hosted for free on **Cloudflare Workers** (or Cloudflare Pages): the repository already contains `wrangler.jsonc`, `worker.js` and the Pages Functions relay. Use `web` as the root directory, `npm run build` as the build command and set `NODE_VERSION=22`.

Step-by-step instructions, environment variables (`ED_VERSION`, `ALLOWED_ORIGINS`…) and details on relay protection (origin checks, endpoint allowlist, rate limiting) are in [`web/README.md`](web/README.md).

## Disclaimer

This is an independent project, not affiliated with, endorsed by or supported by Aplim / EcoleDirecte. Use it at your own risk; the unofficial API it relies on may break at any time.
