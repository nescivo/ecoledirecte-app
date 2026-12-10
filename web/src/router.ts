import { useSyncExternalStore } from 'react';

/**
 * Petit routeur (API History du navigateur) : une adresse par page, bouton Retour fonctionnel,
 * liens partageables. `state` accompagne une entrée d'historique (conservé au rechargement).
 */

export interface Location {
  path: string;
  state: Record<string, unknown> | null;
}

const EVENT = 'app:navigate';
let snapshot: Location = read();

function read(): Location {
  const s = history.state;
  return { path: location.pathname, state: s && typeof s === 'object' ? (s as Record<string, unknown>).data as Location['state'] ?? null : null };
}

function update() {
  const next = read();
  if (next.path !== snapshot.path || next.state !== snapshot.state) snapshot = next;
}

function subscribe(cb: () => void) {
  const on = () => {
    update();
    cb();
  };
  window.addEventListener('popstate', on);
  window.addEventListener(EVENT, on);
  return () => {
    window.removeEventListener('popstate', on);
    window.removeEventListener(EVENT, on);
  };
}

export function useLocation(): Location {
  return useSyncExternalStore(subscribe, () => snapshot);
}

/** Position dans l'historique de l'app (0 = première page chargée). */
function depth(): number {
  return (history.state as { depth?: number } | null)?.depth ?? 0;
}

export function navigate(path: string, opts: { replace?: boolean; state?: Record<string, unknown>; keepScroll?: boolean } = {}) {
  const same = path === location.pathname && JSON.stringify(opts.state ?? null) === JSON.stringify(snapshot.state);
  if (same) return;
  const entry = { data: opts.state ?? null, depth: opts.replace ? depth() : depth() + 1 };
  if (opts.replace) history.replaceState(entry, '', path);
  else history.pushState(entry, '', path);
  window.dispatchEvent(new Event(EVENT));
  if (!opts.replace && !opts.keepScroll) window.scrollTo({ top: 0 });
}

/** Retour : revient dans l'historique s'il s'agit d'une page de l'app, sinon va à `fallback`. */
export function goBack(fallback: string) {
  if (depth() > 0) history.back();
  else navigate(fallback, { replace: true });
}

// Rubriques et adresses
export type Tab = 'home' | 'notes' | 'edt' | 'devoirs' | 'messages' | 'vie' | 'documents' | 'ressources' | 'plus';

export const PATHS: Record<Tab, string> = {
  home: '/',
  notes: '/notes',
  edt: '/agenda',
  devoirs: '/devoirs',
  messages: '/messages',
  vie: '/vie-scolaire',
  documents: '/documents',
  ressources: '/ressources',
  plus: '/plus',
};

/** "/messages/F/123" → { tab: 'messages', rest: ['F', '123'] } ; adresse inconnue → accueil. */
export function parsePath(path: string): { tab: Tab; rest: string[]; known: boolean } {
  const parts = path.split('/').filter(Boolean).map((p) => {
    try {
      return decodeURIComponent(p);
    } catch {
      return p;
    }
  });
  if (!parts.length) return { tab: 'home', rest: [], known: true };
  const tab = (Object.keys(PATHS) as Tab[]).find((t) => PATHS[t] === `/${parts[0]}`);
  return tab ? { tab, rest: parts.slice(1), known: true } : { tab: 'home', rest: [], known: false };
}

export const pathOf = (tab: Tab, ...rest: (string | number)[]) =>
  [PATHS[tab] === '/' ? '' : PATHS[tab], ...rest.map((r) => encodeURIComponent(String(r)))].join('/') || '/';
