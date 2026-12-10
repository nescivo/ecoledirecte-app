import { useEffect, useState, type DependencyList } from 'react';
import DOMPurify from 'dompurify';

export function useLoad<T>(fn: () => Promise<T>, deps: DependencyList) {
  const [state, setState] = useState<{ data?: T; error?: string; loading: boolean }>({ loading: true });
  useEffect(() => {
    let alive = true;
    setState({ loading: true });
    fn().then(
      (data) => alive && setState({ data, loading: false }),
      (e) => alive && setState({ error: e?.message ?? String(e), loading: false }),
    );
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return state;
}

/** Affiche du HTML venant d'EcoleDirecte après nettoyage (anti-XSS). */
export function SafeHtml({ html }: { html: string }) {
  const clean = DOMPurify.sanitize(html, { ADD_ATTR: ['target'] });
  return <div className="rich" dangerouslySetInnerHTML={{ __html: clean }} />;
}

export function Status({ loading, error }: { loading: boolean; error?: string }) {
  if (loading) return <p className="muted">Chargement…</p>;
  if (error) return <p className="error">{error}</p>;
  return null;
}

export const frDate = (s: string, opts: Intl.DateTimeFormatOptions = { weekday: 'long', day: 'numeric', month: 'long' }) =>
  new Date(s.replace(' ', 'T')).toLocaleDateString('fr-FR', opts);
