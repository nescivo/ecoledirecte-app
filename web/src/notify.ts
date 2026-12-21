// Serverless notifications: as long as the site is open (even in a background tab,
// or installed on the home screen), it regularly checks for anything new.
// No data leaves the device; only the IDs already seen are kept for comparison.
// Content stays discreet (no grade values), since the notification may show on the lock screen.

import { useEffect } from 'react';
import type { EDClient } from './api/ed';
import { pathOf } from './router';

const KEY = 'ed-notify';
const EVERY = 15 * 60_000;

export const notifySupported = () => typeof window !== 'undefined' && 'Notification' in window;

export function notifyEnabled(): boolean {
  try {
    return notifySupported() && Notification.permission === 'granted' && localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}

/** Asks the browser for permission. Returns an explanation message if that's not possible. */
export async function enableNotify(): Promise<string | null> {
  if (!notifySupported()) {
    return /iPhone|iPad/.test(navigator.userAgent)
      ? "Sur iPhone, ajoutez d'abord le site à l'écran d'accueil (Partager → Sur l'écran d'accueil), puis activez les notifications depuis l'icône."
      : 'Ce navigateur ne permet pas les notifications.';
  }
  const p = await Notification.requestPermission();
  if (p !== 'granted') return 'Les notifications ont été refusées. Elles peuvent être autorisées dans les réglages du navigateur pour ce site.';
  localStorage.setItem(KEY, '1');
  return null;
}

export function disableNotify() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignored */
  }
}

interface Seen {
  messages: string[];
  notes: string[];
  devoirs: string[];
}

const seenKey = (accountId: number) => `ed-seen:${accountId}`;

function loadSeen(accountId: number): Seen | undefined {
  try {
    const raw = localStorage.getItem(seenKey(accountId));
    return raw ? JSON.parse(raw) : undefined;
  } catch {
    return undefined;
  }
}

function saveSeen(accountId: number, s: Seen) {
  try {
    // Only the most recent are kept: the list doesn't grow forever.
    const cap = (a: string[]) => a.slice(-600);
    localStorage.setItem(seenKey(accountId), JSON.stringify({ messages: cap(s.messages), notes: cap(s.notes), devoirs: cap(s.devoirs) }));
  } catch {
    /* ignored */
  }
}

export interface Alert {
  title: string;
  body: string;
  url: string;
  tag: string;
}

/** Reads the current state and returns what's new since last time (nothing on the first run). */
export async function check(client: EDClient): Promise<Alert[]> {
  const a = client.account;
  if (!a) return [];
  const prev = loadSeen(a.id);
  const now: Seen = { messages: [], notes: [], devoirs: [] };
  const alerts: Alert[] = [];
  const students = client.students();
  const name = (id: number) => (students.length > 1 ? students.find((s) => s.id === id)?.prenom : undefined);

  try {
    const inbox = await client.messages();
    const fresh = [];
    for (const m of inbox.items) {
      const k = `${m.box ?? '-'}:${m.id}`;
      now.messages.push(k);
      if (prev && !m.read && !prev.messages.includes(k)) fresh.push(m);
    }
    if (fresh.length === 1) {
      const m = fresh[0];
      alerts.push({ title: 'Nouveau message', body: `${m.from?.name || [m.from?.prenom, m.from?.nom].filter(Boolean).join(' ') || 'EcoleDirecte'} · ${m.subject || '(sans objet)'}`, url: pathOf('messages', m.box ?? '-', m.id), tag: 'messages' });
    } else if (fresh.length > 1) {
      alerts.push({ title: `${fresh.length} nouveaux messages`, body: fresh.map((m) => m.subject || '(sans objet)').slice(0, 3).join(' · '), url: pathOf('messages'), tag: 'messages' });
    }
  } catch {
    if (prev) now.messages = prev.messages;
  }

  for (const s of students) {
    if (client.moduleEnabled('NOTES', s.id)) {
      try {
        const d = await client.notes(s.id);
        const fresh = [];
        for (const n of d.notes ?? []) {
          const k = `${s.id}:${n.id}`;
          now.notes.push(k);
          if (prev && !prev.notes.includes(k)) fresh.push(n);
        }
        if (fresh.length) {
          const subjects = [...new Set(fresh.map((n) => n.libelleMatiere))];
          const who = name(s.id);
          alerts.push({
            title: fresh.length > 1 ? `${fresh.length} nouvelles notes${who ? ` · ${who}` : ''}` : `Nouvelle note${who ? ` · ${who}` : ''}`,
            body: subjects.slice(0, 4).join(', '),
            url: pathOf('notes'),
            tag: `notes-${s.id}`,
          });
        }
      } catch {
        if (prev) now.notes.push(...prev.notes.filter((k) => k.startsWith(`${s.id}:`)));
      }
    }
    if (client.moduleEnabled('CAHIER_DE_TEXTES', s.id)) {
      try {
        const d = await client.devoirs(s.id);
        const fresh = [];
        for (const [date, list] of Object.entries(d)) {
          for (const h of list) {
            const k = `${s.id}:${h.idDevoir}`;
            now.devoirs.push(k);
            if (prev && !prev.devoirs.includes(k)) fresh.push({ ...h, date });
          }
        }
        if (fresh.length) {
          const who = name(s.id);
          const tests = fresh.filter((h) => h.interrogation).length;
          alerts.push({
            title: `${fresh.length > 1 ? `${fresh.length} nouveaux devoirs` : 'Nouveau devoir'}${who ? ` · ${who}` : ''}`,
            body: [fresh.map((h) => h.matiere).slice(0, 4).join(', '), tests ? `dont ${tests} contrôle${tests > 1 ? 's' : ''}` : ''].filter(Boolean).join(' · '),
            url: pathOf('devoirs'),
            tag: `devoirs-${s.id}`,
          });
        }
      } catch {
        if (prev) now.devoirs.push(...prev.devoirs.filter((k) => k.startsWith(`${s.id}:`)));
      }
    }
  }

  saveSeen(a.id, now);
  return alerts;
}

async function show(alert: Alert) {
  const opts: NotificationOptions = { body: alert.body, tag: alert.tag, icon: '/icons/icon-192.png', badge: '/icons/icon-192.png', data: { url: alert.url } };
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) return await reg.showNotification(alert.title, opts);
  } catch {
    /* fallback below */
  }
  const n = new Notification(alert.title, opts);
  n.onclick = () => {
    window.focus();
    window.dispatchEvent(new CustomEvent('app:open', { detail: alert.url }));
    n.close();
  };
}

/**
 * Checks every 15 minutes (and when coming back to the page). System notification if the page is in
 * the background, a simple in-page message otherwise. The first run records the state without notifying.
 */
export function useNotifications(client: EDClient, enabled: boolean, inPage: (a: Alert) => void) {
  useEffect(() => {
    if (client.isDemo || !client.account) return;
    let alive = true;
    let running = false;
    const tick = async () => {
      if (running || !navigator.onLine) return;
      running = true;
      try {
        // Subsequent checks request fresh data.
        client.clearCache();
        const alerts = await check(client);
        if (!alive || !enabled) return;
        for (const a of alerts) {
          if (document.visibilityState === 'visible') inPage(a);
          else await show(a);
        }
      } finally {
        running = false;
      }
    };
    // First reading: record the state without clearing the screens' cache.
    check(client).catch(() => undefined);
    if (!enabled) return () => {
      alive = false;
    };
    const timer = setInterval(tick, EVERY);
    return () => {
      alive = false;
      clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, enabled]);
}
