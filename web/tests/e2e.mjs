// Parcours complets dans un navigateur (Playwright), sur le site construit (npm run build).
// Lance un faux serveur EcoleDirecte et le serveur du site, puis vérifie les principales fonctions.
// Usage : npm run build && npm run test:e2e
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const axeSource = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const MOCK_PORT = 4311;
const PORT = 3311;
const BASE = `http://localhost:${PORT}`;

const procs = [];
function start(args, env) {
  const p = spawn(process.execPath, args, { cwd: ROOT, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  p.stderr.on('data', (d) => process.stderr.write(d));
  procs.push(p);
  return p;
}
async function waitFor(url) {
  for (let i = 0; i < 100; i++) {
    try {
      await fetch(url);
      return;
    } catch {
      await new Promise((r) => setTimeout(r, 100));
    }
  }
  throw new Error(`${url} ne répond pas`);
}

let failures = 0;
const results = [];
async function scenario(name, fn) {
  const t = Date.now();
  try {
    await fn();
    results.push(`✓ ${name} (${Date.now() - t} ms)`);
  } catch (e) {
    failures++;
    results.push(`✗ ${name}\n    ${e?.message ?? e}${e?.stack ? `\n    ${e.stack.split('\n').find((l) => l.includes('e2e.mjs')) ?? ''}` : ''}`);
  }
}
function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

/** Page avec relevé des erreurs JavaScript et des violations de la politique de sécurité (CSP). */
async function open(browser, opts = {}) {
  const ctx = await browser.newContext({ acceptDownloads: true, ...opts });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' && /Content Security Policy|Refused to/.test(m.text())) errors.push(m.text());
  });
  return { ctx, page, errors };
}

async function demoLogin(page) {
  await page.goto(BASE);
  await page.click('button:has-text("compte démo")');
  await page.waitForSelector('.bento');
}

const a11y = [];
async function axe(page, label) {
  // Analyse une fois les animations terminées (sinon les fondus faussent les contrastes).
  await page.evaluate(() => document.getAnimations().forEach((a) => { try { a.finish(); } catch { /* animation infinie (chargement) */ } }));
  await page.addScriptTag({ content: axeSource });
  const r = await page.evaluate(async () => {
    // @ts-ignore
    const res = await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa'] }, resultTypes: ['violations'] });
    return res.violations
      .filter((v) => v.impact === 'critical' || v.impact === 'serious')
      .map((v) => `${v.id} (${v.nodes.length}) : ${v.nodes.slice(0, 3).map((n) => `${n.target.join(' ')}${n.any?.[0]?.message ? ` [${n.any[0].message.slice(0, 90)}]` : ''}`).join(' | ')}`);
  });
  if (r.length) a11y.push(`${label} :\n      ${r.join('\n      ')}`);
}

start(['tests/mock-ed.mjs'], { MOCK_PORT: String(MOCK_PORT) });
start(['server/index.mjs'], { ED_BASE: `http://localhost:${MOCK_PORT}/v3`, PORT: String(PORT) });
await waitFor(BASE);
const browser = await chromium.launch();

try {
  await scenario('Démo (ordinateur) : adresses, bouton Retour, rechargement', async () => {
    const { ctx, page, errors } = await open(browser, { viewport: { width: 1440, height: 900 } });
    await demoLogin(page);
    assert(new URL(page.url()).pathname === '/', 'accueil à /');
    await page.click('.sidebar [title="Notes"]');
    await page.waitForSelector('.avg-hero');
    assert(new URL(page.url()).pathname === '/notes', `adresse des notes : ${page.url()}`);
    assert((await page.title()).startsWith('Notes'), 'titre de l’onglet');
    await page.click('.sidebar [title="Messagerie"]');
    await page.click('.mail-item >> nth=0');
    await page.waitForSelector('.reader-title');
    const msgUrl = new URL(page.url()).pathname;
    assert(/^\/messages\/[^/]+\/\d+$/.test(msgUrl), `adresse du message : ${msgUrl}`);
    const subject = await page.textContent('.reader-title');
    await page.reload();
    await page.waitForSelector('.reader-title');
    assert((await page.textContent('.reader-title')) === subject, 'le message reste ouvert après rechargement');
    await page.goBack();
    await page.waitForURL(/\/messages$/);
    assert(!(await page.isVisible('.reader-title')), 'Retour referme le message');
    await page.goBack();
    await page.waitForURL(/\/notes$/);
    await page.goBack();
    await page.waitForURL((u) => u.pathname === '/');
    await page.goto(`${BASE}/devoirs/seances`);
    await page.waitForSelector('.page-tabs [aria-selected="true"]:has-text("Contenu des séances")');
    await page.goto(`${BASE}/nimporte-quoi`);
    await page.waitForURL((u) => u.pathname === '/');
    assert(!errors.length, errors.join('\n'));
    await ctx.close();
  });

  await scenario('Démo : recherche globale ⌘K, aide, raccourcis', async () => {
    const { ctx, page, errors } = await open(browser, { viewport: { width: 1280, height: 860 } });
    await demoLogin(page);
    await page.keyboard.press('Control+k');
    await page.waitForSelector('.palette input');
    await page.keyboard.type('musee');
    await page.waitForSelector('.palette-item:has-text("musée")');
    await page.keyboard.press('Enter');
    await page.waitForSelector('.reader-title:has-text("musée")');
    assert(new URL(page.url()).pathname.startsWith('/messages/'), 'ouvre le message trouvé');
    await page.keyboard.press('j');
    await page.waitForFunction((s) => !document.querySelector('.reader-title')?.textContent?.includes(s), 'musée');
    await page.keyboard.press('Escape');
    await page.waitForURL(/\/messages$/);
    await page.keyboard.press('?');
    await page.waitForSelector('.shortcuts');
    await page.keyboard.press('Escape');
    await page.keyboard.press('g');
    await page.keyboard.press('n');
    await page.waitForURL(/\/notes$/);
    assert(!errors.length, errors.join('\n'));
    await ctx.close();
  });

  await scenario('Démo : simulateur de moyenne, moyennes de classe, export agenda', async () => {
    const { ctx, page, errors } = await open(browser, { viewport: { width: 1280, height: 900 } });
    await demoLogin(page);
    await page.goto(`${BASE}/notes`);
    await page.waitForSelector('.avg-hero');
    assert(await page.isVisible('text=moyenne de la classe'), 'moyenne générale de la classe');
    assert((await page.locator('.subject-name:has-text("classe")').count()) > 0, 'moyenne de classe par matière');
    await page.click('button:has-text("Simuler une note")');
    await page.fill('.sim-form input >> nth=0', '20');
    await page.click('.sim-form button:has-text("Ajouter")');
    await page.waitForSelector('.sim-result');
    const line = await page.textContent('.sim-main');
    assert(/\+\d/.test(line), `la moyenne générale augmente : ${line}`);
    await page.goto(`${BASE}/agenda`);
    await page.waitForSelector('.export-btn');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('.export-btn')]);
    const ics = readFileSync(await dl.path(), 'utf8');
    assert(ics.startsWith('BEGIN:VCALENDAR') && ics.includes('BEGIN:VEVENT') && ics.includes('TZID=Europe/Paris'), 'fichier .ics valide');
    assert(ics.split('\r\n').every((l) => new TextEncoder().encode(l).length <= 75), 'lignes de 75 octets au plus');
    assert(!errors.length, errors.join('\n'));
    await ctx.close();
  });

  await scenario('Démo (téléphone) : onglet Plus et retour', async () => {
    const { ctx, page, errors } = await open(browser, { ...devices['iPhone 13'] });
    await demoLogin(page);
    await page.click('.tabbar button:has-text("Plus")');
    await page.waitForURL(/\/plus$/);
    await page.click('.list-row:has-text("Vie scolaire")');
    await page.waitForSelector('.stat-card');
    await page.goBack();
    await page.waitForURL(/\/plus$/);
    await page.click('.tabbar button:has-text("Messages")');
    await page.click('.mail-item >> nth=0');
    await page.waitForSelector('.reader-title');
    await page.click('.back');
    await page.waitForURL(/\/messages$/);
    assert(!(await page.isVisible('.reader-title')), 'retour à la liste');
    assert(!errors.length, errors.join('\n'));
    await ctx.close();
  });

  await scenario('Compte réel (faux serveur) : connexion, question de sécurité, documents', async () => {
    const { ctx, page, errors } = await open(browser, { viewport: { width: 1440, height: 900 } });
    await page.goto(`${BASE}/vie-scolaire`);
    await page.fill('input[autocomplete=username]', 'parent');
    await page.fill('input[type=password]', 'x');
    await page.click('button:has-text("Se connecter")');
    await page.click('.qcm-grid .chip >> nth=0');
    await page.waitForSelector('.stat-card');
    assert(new URL(page.url()).pathname === '/vie-scolaire', 'la page demandée s’ouvre après la connexion');
    await page.goto(`${BASE}/documents`);
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('.file-row >> nth=0')]);
    assert(readFileSync(await dl.path()).subarray(0, 8).toString('latin1').startsWith('%PDF'), 'PDF intact');
    assert(!errors.length, errors.join('\n'));
    await ctx.close();
  });

  await scenario('Rester connecté et hors ligne', async () => {
    const { ctx, page, errors } = await open(browser, { viewport: { width: 1280, height: 860 } });
    await page.goto(BASE);
    await page.fill('input[autocomplete=username]', 'parent');
    await page.fill('input[type=password]', 'x');
    await page.check('.remember input');
    await page.click('button:has-text("Se connecter")');
    await page.click('.qcm-grid .chip >> nth=0');
    await page.waitForSelector('.bento');
    await page.goto(`${BASE}/notes`);
    await page.waitForSelector('.avg-hero');
    // Le service worker est prêt (interface gardée sur l'appareil).
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
      for (let i = 0; i < 50 && !(await caches.keys()).includes('assets-v1'); i++) await new Promise((r) => setTimeout(r, 100));
    });
    await page.waitForTimeout(500);
    // Nouvel onglet : la session est gardée.
    const p2 = await ctx.newPage();
    await p2.goto(`${BASE}/notes`);
    await p2.waitForSelector('.avg-hero');
    await p2.close();
    // Hors ligne : l'interface et les dernières données restent affichées.
    await ctx.setOffline(true);
    await page.reload();
    await page.waitForSelector('.avg-hero');
    await page.waitForSelector('.offline-bar');
    await ctx.setOffline(false);
    // Déconnexion : plus rien n'est gardé.
    await page.goto(BASE);
    await page.click('.sidebar button[title="Déconnexion"]');
    await page.waitForSelector('.login-card');
    const left = await page.evaluate(() => ({ ls: Object.keys(localStorage).filter((k) => k.startsWith('ed-session') || k === 'ed-remember') }));
    assert(!left.ls.length, `stockage restant : ${left.ls}`);
    // Appareil reconnu : la reconnexion ne repose pas la question de sécurité.
    await page.fill('input[autocomplete=username]', 'parent');
    await page.fill('input[type=password]', 'x');
    await page.check('.remember input');
    await page.click('button:has-text("Se connecter")');
    await page.waitForSelector('.bento');
    assert(!(await page.isVisible('.qcm-grid')), 'pas de question de sécurité sur un appareil reconnu');
    assert(!errors.filter((e) => !/ERR_INTERNET_DISCONNECTED|Failed to fetch/.test(e)).length, errors.join('\n'));
    await ctx.close();
  });

  await scenario('Proxy : origine, chemins, débit ; en-têtes de sécurité', async () => {
    const post = (path, headers = {}) => fetch(`${BASE}/api/ed/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...headers }, body: 'data={}' });
    assert((await post('eleves/1/notes.awp?verbe=get')).status === 403, 'sans en-tête de l’application');
    assert((await post('eleves/1/notes.awp?verbe=get', { 'X-Mon-Ecole': '1', 'Sec-Fetch-Site': 'cross-site', Origin: 'https://evil.example' })).status === 403, 'depuis un autre site');
    assert((await post('admin/x.awp?verbe=get', { 'X-Mon-Ecole': '1' })).status === 400, 'chemin inconnu');
    assert((await post('eleves/1/messages.awp?verbe=post', { 'X-Mon-Ecole': '1' })).status === 400, 'envoi de message');
    let last = 0;
    for (let i = 0; i < 14; i++) last = (await fetch(`${BASE}/api/ed/gtk`, { headers: { 'X-Mon-Ecole': '1', 'X-Forwarded-For': '203.0.113.9' } })).status;
    assert(last === 429, `limite de connexion : ${last}`);
    const r = await fetch(`${BASE}/notes`);
    const csp = r.headers.get('content-security-policy') ?? '';
    assert(csp.includes("frame-ancestors 'none'") && csp.includes("script-src 'self'"), 'politique de sécurité');
    assert(r.headers.get('x-frame-options') === 'DENY', 'X-Frame-Options');
    const headersFile = readFileSync(new URL('../public/_headers', import.meta.url), 'utf8');
    assert(headersFile.includes(csp), 'public/_headers à jour (npm run headers)');
  });

  await scenario('Accessibilité (axe) : connexion, accueil, notes, messagerie, téléphone', async () => {
    // bypassCSP : seulement pour injecter l'outil d'analyse.
    const { ctx, page } = await open(browser, { viewport: { width: 1280, height: 860 }, bypassCSP: true });
    await page.goto(BASE);
    await axe(page, 'connexion');
    await page.click('button:has-text("compte démo")');
    await page.waitForSelector('.bento');
    await page.waitForTimeout(600);
    await axe(page, 'accueil');
    for (const path of ['/notes', '/agenda', '/devoirs', '/messages', '/vie-scolaire', '/documents', '/ressources']) {
      await page.goto(BASE + path);
      await page.waitForTimeout(900);
      await axe(page, path);
    }
    await ctx.close();
    const phone = await open(browser, { ...devices['iPhone 13'], bypassCSP: true });
    await demoLogin(phone.page);
    await phone.page.waitForTimeout(600);
    await axe(phone.page, 'accueil (téléphone)');
    await phone.page.goto(`${BASE}/plus`);
    await axe(phone.page, 'plus (téléphone)');
    await phone.ctx.close();
    const dark = await open(browser, { viewport: { width: 1280, height: 860 }, colorScheme: 'dark', bypassCSP: true });
    await dark.page.goto(BASE);
    await axe(dark.page, 'connexion (sombre)');
    await dark.page.click('button:has-text("compte démo")');
    await dark.page.waitForSelector('.bento');
    for (const path of ['/', '/notes', '/agenda', '/messages', '/vie-scolaire']) {
      await dark.page.goto(BASE + path);
      await dark.page.waitForTimeout(900);
      await axe(dark.page, `${path} (sombre)`);
    }
    await dark.ctx.close();
    assert(!a11y.length, `accessibilité :\n    ${a11y.join('\n    ')}`);
  });
} finally {
  await browser.close();
  for (const p of procs) p.kill();
}

console.log(results.join('\n'));
console.log(failures ? `\n${failures} échec(s)` : '\nTout est passé.');
process.exit(failures ? 1 : 0);
