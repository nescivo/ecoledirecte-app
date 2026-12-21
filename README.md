# EcoleDirecte App (unofficial)

A modern, fast and privacy-friendly web client for [EcoleDirecte](https://www.ecoledirecte.com), for both **students** and **parents**: grades, timetable, homework, messages and more. It works in any browser and can be installed as an app on phones and computers.

> [!WARNING]
> The EcoleDirecte API is not public and may change without notice. This project is **not affiliated with Aplim / EcoleDirecte**.

![Home screen of the app on desktop, showing today's lessons, the overall average, the latest grades and homework](docs/screenshots/desktop-home.png)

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

The interface is in French, like EcoleDirecte itself. See the [tour](#tour) below for screenshots of each screen.

## Tour

All screenshots below use the built-in **demo account** (a fictional parent with two children, Léo and Zoé), so you can reproduce them without an EcoleDirecte account. The interface is in French; English translations of the main labels are given in parentheses.

### Sign in

<img src="docs/screenshots/desktop-login.png" alt="Sign-in page with a short introduction on the left and the login form on the right">

The landing page explains what the app does and how to get started, next to the login form. You sign in with your usual EcoleDirecte username and password (student or parent account). Three short notes answer the usual questions: EcoleDirecte sends a confirmation email on the first login, no data is kept by the app, and the app is independent from EcoleDirecte. Check **“Rester connecté sur cet appareil”** (stay signed in on this device) to keep your session and use the app offline, or click **“Essayer avec un compte démo”** (try a demo account) to explore without credentials.

### Home: today at a glance

The home screen (shown at the top of this page) gathers what matters today:

- **En ce moment / Prochain cours** (now / next lesson): the current or upcoming lesson with room, teacher and a countdown, plus the rest of the day; cancelled lessons are flagged.
- **Informations de l'établissement** (school announcements) published by the school.
- **Moyenne** (average): the overall average for the current term.
- **Dernières notes** (latest grades), with new ones highlighted.
- **Devoirs** (homework) due next, which you can tick off right here.

Parents switch between children with the selector at the top right; each child has their own color throughout the app.

### Grades and averages

<img src="docs/screenshots/desktop-grades.png" alt="Grades page with the overall average gauge and one card per subject with a trend line">

Pick a term, then see the overall average, the number of grades, the best subject and the class average. Each subject card shows your average, the class average and a small trend line of recent grades; open a card to see every grade with its coefficient. Subjects can be sorted alphabetically or by average, and the page can be printed.

### Grade simulator

<img src="docs/screenshots/desktop-grade-simulator.png" alt="Grade simulator showing the overall and subject averages before and after adding a simulated 19/20">

**“Simuler une note”** (simulate a grade) answers “what if I get 19/20 in English next week?”. Add one or more hypothetical grades (subject, grade, scale, coefficient) and see how the subject and overall averages would change. Simulated grades stay in your browser: nothing is sent to EcoleDirecte.

### Timetable

<img src="docs/screenshots/desktop-timetable-week.png" alt="Week view of the timetable with colored lessons, a red line for the current time and a cancelled lesson">

A real week view on desktop (and a day-by-day view on mobile), with a line marking the current time, cancelled lessons struck through, and a week picker with a mini calendar. **Exporter** (export) downloads the next four weeks of lessons and tests as an `.ics` file for Google Calendar, Apple Calendar or Outlook.

### Homework

<img src="docs/screenshots/desktop-homework.png" alt="Homework list grouped by due date with instructions, a test badge and a downloadable worksheet">

Homework is grouped by due date, with the full instructions, test badges and attachments you can download in one click. Tick items as done to track your progress, filter by **À faire / Contrôles / Tout** (to do / tests / all), or switch to **Contenu des séances** (lesson content) to see what was covered in class each day.

### Messages

<img src="docs/screenshots/desktop-messages-dark.png" alt="Messages in dark mode: mailbox filters, a date-grouped message list and an open message with an attachment">

An inbox inspired by familiar email apps: messages grouped by date, unread counts, a reading pane with attachments, and fast search across all folders. Parents see the family mailbox and each child's mailbox together, with a colored tag showing who each message is for. Keyboard shortcuts work here too (<kbd>/</kbd> to search, <kbd>J</kbd>/<kbd>K</kbd> to move between messages). The whole app also has a **dark mode** that follows your system setting:

<img src="docs/screenshots/desktop-home-dark.png" alt="Home screen in dark mode">

### School life

<img src="docs/screenshots/desktop-school-life.png" alt="School life page with counters for absences, late arrivals, sanctions and encouragements, and a history by month">

**Vie scolaire** (school life) summarizes absences, late arrivals, sanctions and encouragements, reminds you of anything still to be justified, and lists the full history month by month, with filters.

### Resources and documents

<img src="docs/screenshots/desktop-resources.png" alt="Resources page with canteen menus, forms, digital textbooks, workspaces and the student cloud">

**Ressources** gathers the canteen menus, school forms, digital textbooks, workspaces and the student's cloud storage. Blocks the school doesn't use are hidden automatically. **Documents** lists report cards, administrative documents and invoices by school year, ready to download.

### Global search

<img src="docs/screenshots/desktop-search.png" alt="Global search window listing a matching message and a matching document">

Press <kbd>⌘K</kbd> (or <kbd>Ctrl+K</kbd>) anywhere to search across sections, messages, homework, grades and documents, then open a result with <kbd>Enter</kbd>. Press <kbd>?</kbd> to see every keyboard shortcut.

### On your phone

The same app adapts to small screens, with a tab bar at the bottom. Add it to your home screen to use it like a native app, even offline.

| Sign in | Home | Timetable |
|---|---|---|
| <img src="docs/screenshots/mobile-login.png" width="260" alt="Sign-in page on mobile"> | <img src="docs/screenshots/mobile-home.png" width="260" alt="Home screen on mobile"> | <img src="docs/screenshots/mobile-timetable.png" width="260" alt="Day view of the timetable on mobile"> |
| **Homework** | **Grades** | **Messages** |
| <img src="docs/screenshots/mobile-homework.png" width="260" alt="Homework on mobile"> | <img src="docs/screenshots/mobile-grades.png" width="260" alt="Grades on mobile"> | <img src="docs/screenshots/mobile-messages.png" width="260" alt="Messages on mobile"> |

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
