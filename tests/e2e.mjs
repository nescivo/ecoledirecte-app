// End-to-end flows in a browser (Playwright), on the built site (npm run build).
// Starts a fake EcoleDirecte server and the site server, then checks the main features.
// Usage: npm run build && npm run test:e2e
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
  throw new Error(`${url} is not responding`);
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

/** Page that records JavaScript errors and Content Security Policy (CSP) violations. */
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
  // Analyze once animations are finished (otherwise fades skew contrast).
  await page.evaluate(() => document.getAnimations().forEach((a) => { try { a.finish(); } catch { /* infinite animation (loading) */ } }));
  await page.addScriptTag({ content: axeSource });
  const r = await page.evaluate(async () => {
    // @ts-ignore
    const res = await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa'] }, resultTypes: ['violations'] });
    return res.violations
      .filter((v) => v.impact === 'critical' || v.impact === 'serious')
      .map((v) => `${v.id} (${v.nodes.length}) : ${v.nodes.slice(0, 3).map((n) => `${n.target.join(' ')}${n.any?.[0]?.message ? ` [${n.any[0].message.slice(0, 90)}]` : ''}`).join(' | ')}`);
  });
  if (r.length) a11y.push(`${label}:\n      ${r.join('\n      ')}`);
}

start(['tests/mock-ed.mjs'], { MOCK_PORT: String(MOCK_PORT) });
start(['server/index.mjs'], { ED_BASE: `http://localhost:${MOCK_PORT}/v3`, PORT: String(PORT) });
await waitFor(BASE);
const browser = await chromium.launch();

try {
  await scenario('Demo (desktop): URLs, Back button, reload', async () => {
    const { ctx, page, errors } = await open(browser, { viewport: { width: 1440, height: 900 } });
    await demoLogin(page);
    assert(new URL(page.url()).pathname === '/', 'home at /');
    await page.click('.sidebar [title="Notes"]');
    await page.waitForSelector('.avg-hero');
    assert(new URL(page.url()).pathname === '/notes', `grades URL: ${page.url()}`);
    assert((await page.title()).startsWith('Notes'), 'tab title');
    await page.click('.sidebar [title="Messagerie"]');
    await page.click('.mail-item >> nth=0');
    await page.waitForSelector('.reader-title');
    const msgUrl = new URL(page.url()).pathname;
    assert(/^\/messages\/[^/]+\/\d+$/.test(msgUrl), `message URL: ${msgUrl}`);
    const subject = await page.textContent('.reader-title');
    await page.reload();
    await page.waitForSelector('.reader-title');
    assert((await page.textContent('.reader-title')) === subject, 'the message stays open after reload');
    await page.goBack();
    await page.waitForURL(/\/messages$/);
    assert(!(await page.isVisible('.reader-title')), 'Back closes the message');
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

  await scenario('Demo: ⌘K global search, help, shortcuts', async () => {
    const { ctx, page, errors } = await open(browser, { viewport: { width: 1280, height: 860 } });
    await demoLogin(page);
    await page.keyboard.press('Control+k');
    await page.waitForSelector('.palette input');
    await page.keyboard.type('musee');
    await page.waitForSelector('.palette-item:has-text("musée")');
    await page.keyboard.press('Enter');
    await page.waitForSelector('.reader-title:has-text("musée")');
    assert(new URL(page.url()).pathname.startsWith('/messages/'), 'opens the found message');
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

  await scenario('Demo: grade simulator, class averages, calendar export', async () => {
    const { ctx, page, errors } = await open(browser, { viewport: { width: 1280, height: 900 } });
    await demoLogin(page);
    await page.goto(`${BASE}/notes`);
    await page.waitForSelector('.avg-hero');
    assert(await page.isVisible('text=moyenne de la classe'), 'overall class average');
    assert((await page.locator('.subject-name:has-text("classe")').count()) > 0, 'class average per subject');
    await page.click('button:has-text("Simuler une note")');
    await page.fill('.sim-form input >> nth=0', '20');
    await page.click('.sim-form button:has-text("Ajouter")');
    await page.waitForSelector('.sim-result');
    const line = await page.textContent('.sim-main');
    assert(/\+\d/.test(line), `the overall average goes up: ${line}`);
    await page.goto(`${BASE}/agenda`);
    await page.waitForSelector('.export-btn');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('.export-btn')]);
    const ics = readFileSync(await dl.path(), 'utf8');
    assert(ics.startsWith('BEGIN:VCALENDAR') && ics.includes('BEGIN:VEVENT') && ics.includes('TZID=Europe/Paris'), 'valid .ics file');
    assert(ics.split('\r\n').every((l) => new TextEncoder().encode(l).length <= 75), 'lines of at most 75 bytes');
    assert(!errors.length, errors.join('\n'));
    await ctx.close();
  });

  await scenario('Demo (phone): Plus tab and back', async () => {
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
    assert(!(await page.isVisible('.reader-title')), 'back to the list');
    assert(!errors.length, errors.join('\n'));
    await ctx.close();
  });

  await scenario('Real account (fake server): login, security question, documents', async () => {
    const { ctx, page, errors } = await open(browser, { viewport: { width: 1440, height: 900 } });
    await page.goto(`${BASE}/vie-scolaire`);
    await page.fill('input[autocomplete=username]', 'parent');
    await page.fill('input[type=password]', 'x');
    await page.click('button:has-text("Se connecter")');
    await page.click('.qcm-grid .chip >> nth=0');
    await page.waitForSelector('.stat-card');
    assert(new URL(page.url()).pathname === '/vie-scolaire', 'the requested page opens after login');
    await page.goto(`${BASE}/documents`);
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('.file-row >> nth=0')]);
    assert(readFileSync(await dl.path()).subarray(0, 8).toString('latin1').startsWith('%PDF'), 'intact PDF');
    assert(!errors.length, errors.join('\n'));
    await ctx.close();
  });

  await scenario('Stay signed in and offline', async () => {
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
    // The service worker is ready (interface kept on the device).
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
      for (let i = 0; i < 50 && !(await caches.keys()).includes('assets-v1'); i++) await new Promise((r) => setTimeout(r, 100));
    });
    await page.waitForTimeout(500);
    // New tab: the session is kept.
    const p2 = await ctx.newPage();
    await p2.goto(`${BASE}/notes`);
    await p2.waitForSelector('.avg-hero');
    await p2.close();
    // Offline: the interface and the latest data stay visible.
    await ctx.setOffline(true);
    await page.reload();
    await page.waitForSelector('.avg-hero');
    await page.waitForSelector('.offline-bar');
    await ctx.setOffline(false);
    // Logout: nothing is kept anymore.
    await page.goto(BASE);
    await page.click('.sidebar button[title="Déconnexion"]');
    await page.waitForSelector('.login-card');
    const left = await page.evaluate(() => ({ ls: Object.keys(localStorage).filter((k) => k.startsWith('ed-session') || k === 'ed-remember') }));
    assert(!left.ls.length, `remaining storage: ${left.ls}`);
    // Recognized device: signing in again doesn't ask the security question again.
    await page.fill('input[autocomplete=username]', 'parent');
    await page.fill('input[type=password]', 'x');
    await page.check('.remember input');
    await page.click('button:has-text("Se connecter")');
    await page.waitForSelector('.bento');
    assert(!(await page.isVisible('.qcm-grid')), 'no security question on a recognized device');
    assert(!errors.filter((e) => !/ERR_INTERNET_DISCONNECTED|Failed to fetch/.test(e)).length, errors.join('\n'));
    await ctx.close();
  });

  await scenario('Proxy: origin, paths, rate; security headers', async () => {
    const post = (path, headers = {}) => fetch(`${BASE}/api/ed/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...headers }, body: 'data={}' });
    assert((await post('eleves/1/notes.awp?verbe=get')).status === 403, 'without the app header');
    assert((await post('eleves/1/notes.awp?verbe=get', { 'X-Mon-Ecole': '1', 'Sec-Fetch-Site': 'cross-site', Origin: 'https://evil.example' })).status === 403, 'from another site');
    assert((await post('admin/x.awp?verbe=get', { 'X-Mon-Ecole': '1' })).status === 400, 'unknown path');
    assert((await post('eleves/1/messages.awp?verbe=post', { 'X-Mon-Ecole': '1' })).status === 400, 'sending a message');
    let last = 0;
    for (let i = 0; i < 14; i++) last = (await fetch(`${BASE}/api/ed/gtk`, { headers: { 'X-Mon-Ecole': '1', 'X-Forwarded-For': '203.0.113.9' } })).status;
    assert(last === 429, `login rate limit: ${last}`);
    const r = await fetch(`${BASE}/notes`);
    const csp = r.headers.get('content-security-policy') ?? '';
    assert(csp.includes("frame-ancestors 'none'") && csp.includes("script-src 'self'"), 'security policy');
    assert(r.headers.get('x-frame-options') === 'DENY', 'X-Frame-Options');
    const headersFile = readFileSync(new URL('../public/_headers', import.meta.url), 'utf8');
    assert(headersFile.includes(csp), 'public/_headers up to date (npm run headers)');
  });

  await scenario('Accessibility (axe): login, home, grades, messages, phone', async () => {
    // bypassCSP: only to inject the analysis tool.
    const { ctx, page } = await open(browser, { viewport: { width: 1280, height: 860 }, bypassCSP: true });
    await page.goto(BASE);
    await axe(page, 'login');
    await page.click('button:has-text("compte démo")');
    await page.waitForSelector('.bento');
    await page.waitForTimeout(600);
    await axe(page, 'home');
    for (const path of ['/notes', '/agenda', '/devoirs', '/messages', '/vie-scolaire', '/documents', '/ressources']) {
      await page.goto(BASE + path);
      await page.waitForTimeout(900);
      await axe(page, path);
    }
    await ctx.close();
    const phone = await open(browser, { ...devices['iPhone 13'], bypassCSP: true });
    await demoLogin(phone.page);
    await phone.page.waitForTimeout(600);
    await axe(phone.page, 'home (phone)');
    await phone.page.goto(`${BASE}/plus`);
    await axe(phone.page, 'plus (phone)');
    await phone.ctx.close();
    const dark = await open(browser, { viewport: { width: 1280, height: 860 }, colorScheme: 'dark', bypassCSP: true });
    await dark.page.goto(BASE);
    await axe(dark.page, 'login (dark)');
    await dark.page.click('button:has-text("compte démo")');
    await dark.page.waitForSelector('.bento');
    for (const path of ['/', '/notes', '/agenda', '/messages', '/vie-scolaire']) {
      await dark.page.goto(BASE + path);
      await dark.page.waitForTimeout(900);
      await axe(dark.page, `${path} (dark)`);
    }
    await dark.ctx.close();
    assert(!a11y.length, `accessibility:\n    ${a11y.join('\n    ')}`);
  });
} finally {
  await browser.close();
  for (const p of procs) p.kill();
}

console.log(results.join('\n'));
console.log(failures ? `\n${failures} failure(s)` : '\nAll passed.');
process.exit(failures ? 1 : 0);
