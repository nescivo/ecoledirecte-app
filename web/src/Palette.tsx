import { useEffect, useMemo, useRef, useState } from 'react';
import type { EDClient, Student } from './api/ed';
import { navigate, pathOf, type Tab } from './router';
import { Icon, shortDate, type IconName } from './ui';

// Recherche globale (⌘K / Ctrl+K) : rubriques, messages, devoirs, notes et documents,
// à partir des données déjà chargées ou mises en cache. Rien n'est envoyé ailleurs qu'à EcoleDirecte.

export const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

interface Item {
  id: string;
  group: string;
  icon: IconName;
  label: string;
  sub?: string;
  url: string;
}

const LIMIT = 8;

export function Palette({
  client,
  student,
  tabs,
  onClose,
}: {
  client: EDClient;
  student?: Student;
  tabs: { id: Tab; label: string; icon: IconName }[];
  onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [data, setData] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const previous = useRef<Element | null>(document.activeElement);

  useEffect(() => {
    inputRef.current?.focus();
    const prev = previous.current;
    return () => (prev as HTMLElement | null)?.focus?.();
  }, []);

  // Données (en parallèle, chacune facultative).
  useEffect(() => {
    let alive = true;
    const sid = student?.id;
    const has = (code: string) => client.moduleEnabled(code, sid);
    const jobs: Promise<Item[]>[] = [];
    if (has('MESSAGERIE'))
      jobs.push(
        client.messages().then((inbox) =>
          inbox.items.map((m) => ({
            id: `m:${m.box}:${m.id}`,
            group: 'Messages',
            icon: 'mail' as IconName,
            label: m.subject || '(sans objet)',
            sub: [m.from?.name || [m.from?.prenom, m.from?.nom].filter(Boolean).join(' '), shortDate(m.date.slice(0, 10))].filter(Boolean).join(' · '),
            url: pathOf('messages', m.box ?? '-', m.id),
          })),
        ),
      );
    if (sid && has('CAHIER_DE_TEXTES'))
      jobs.push(
        client.devoirs(sid).then((d) =>
          Object.entries(d).flatMap(([date, list]) =>
            list.map((h) => ({
              id: `d:${h.idDevoir}`,
              group: 'Devoirs',
              icon: 'book' as IconName,
              label: `${h.matiere}${h.interrogation ? ' · contrôle' : ''}`,
              sub: `Pour le ${shortDate(date)}`,
              url: pathOf('devoirs'),
            })),
          ),
        ),
      );
    if (sid && has('NOTES'))
      jobs.push(
        client.notes(sid).then((d) =>
          (d.notes ?? [])
            .slice()
            .sort((a, b) => b.date.localeCompare(a.date))
            .map((n) => ({
              id: `n:${n.id}`,
              group: 'Notes',
              icon: 'chart' as IconName,
              label: `${n.libelleMatiere} · ${n.devoir || 'Évaluation'}`,
              sub: `${n.valeur}/${n.noteSur} · ${shortDate(n.date)}`,
              url: pathOf('notes'),
            })),
        ),
      );
    jobs.push(
      client.documents('').then((d) =>
        Object.values(d)
          .flat()
          .filter((doc) => !sid || !doc.idEleve || doc.idEleve === sid)
          .map((doc) => ({ id: `doc:${doc.id}`, group: 'Documents', icon: 'file' as IconName, label: doc.libelle, sub: doc.date ? shortDate(doc.date.slice(0, 10)) : undefined, url: pathOf('documents') })),
      ),
    );
    Promise.allSettled(jobs).then((rs) => {
      if (!alive) return;
      setData(rs.flatMap((r) => (r.status === 'fulfilled' ? r.value : [])));
      setLoading(false);
    });
    return () => {
      alive = false;
    };
  }, [client, student?.id]);

  const pages: Item[] = tabs.map((t) => ({ id: `p:${t.id}`, group: 'Rubriques', icon: t.icon, label: t.label, url: pathOf(t.id) }));

  const results = useMemo(() => {
    const terms = fold(query).split(/\s+/).filter(Boolean);
    if (!terms.length) return [...pages, ...data.filter((i) => i.group === 'Messages').slice(0, 5)];
    const match = (i: Item) => {
      const hay = fold(`${i.label} ${i.sub ?? ''} ${i.group}`);
      return terms.every((t) => hay.includes(t));
    };
    const out: Item[] = [];
    for (const group of ['Rubriques', 'Messages', 'Devoirs', 'Notes', 'Documents']) {
      out.push(...[...pages, ...data].filter((i) => i.group === group && match(i)).slice(0, LIMIT));
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, data]);

  useEffect(() => setActive(0), [query]);
  useEffect(() => {
    listRef.current?.querySelector(`[data-i="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const go = (i: Item | undefined) => {
    if (!i) return;
    onClose();
    navigate(i.url);
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((a) => Math.min(results.length - 1, a + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => Math.max(0, a - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      go(results[active]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onClose();
    } else if (e.key === 'Tab') {
      // Le focus reste dans la recherche.
      e.preventDefault();
    }
  };

  let lastGroup = '';
  return (
    <div className="palette-backdrop" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="palette glass" role="dialog" aria-modal="true" aria-label="Recherche globale" onKeyDown={onKey}>
        <label className="palette-search">
          <Icon name="search" size={20} />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Rechercher une rubrique, un message, un devoir, une note…"
            role="combobox"
            aria-expanded="true"
            aria-controls="palette-list"
            aria-activedescendant={results[active] ? `pal-${active}` : undefined}
            aria-autocomplete="list"
          />
          <kbd>Échap</kbd>
        </label>
        <div className="palette-list" id="palette-list" role="listbox" ref={listRef}>
          {results.map((i, n) => {
            const head = i.group !== lastGroup ? (lastGroup = i.group) : null;
            return (
              <div key={i.id}>
                {head && <div className="palette-group">{head}</div>}
                <div
                  id={`pal-${n}`}
                  data-i={n}
                  role="option"
                  aria-selected={n === active}
                  className={`palette-item ${n === active ? 'on' : ''}`}
                  onPointerMove={() => setActive(n)}
                  onClick={() => go(i)}
                >
                  <span className="row-icon k-info">
                    <Icon name={i.icon} size={16} />
                  </span>
                  <span className="palette-text">
                    <strong className="ellipsis">{i.label}</strong>
                    {i.sub && <span className="muted small ellipsis">{i.sub}</span>}
                  </span>
                  {n === active && <Icon name="right" size={16} className="muted" />}
                </div>
              </div>
            );
          })}
          {!results.length && <p className="palette-empty muted">{loading ? 'Chargement…' : 'Aucun résultat'}</p>}
          {loading && results.length > 0 && <p className="palette-empty muted small">Chargement des messages, devoirs et notes…</p>}
        </div>
        <div className="palette-foot muted small">
          <span>
            <kbd>↑</kbd> <kbd>↓</kbd> naviguer
          </span>
          <span>
            <kbd>Entrée</kbd> ouvrir
          </span>
          <span>
            <kbd>?</kbd> raccourcis
          </span>
        </div>
      </div>
    </div>
  );
}

const SHORTCUTS: [string[], string][] = [
  [['⌘', 'K'], 'Recherche globale (Ctrl+K sur Windows)'],
  [['/'], 'Rechercher dans la messagerie'],
  [['↑', '↓'], 'Message précédent / suivant'],
  [['J', 'K'], 'Message suivant / précédent'],
  [['Échap'], 'Fermer le message ou la fenêtre'],
  [['G', 'A'], "Aller à l'accueil"],
  [['G', 'N'], 'Aller aux notes'],
  [['G', 'E'], "Aller à l'emploi du temps"],
  [['G', 'D'], 'Aller aux devoirs'],
  [['G', 'M'], 'Aller à la messagerie'],
  [['?'], 'Afficher cette aide'],
];

export function ShortcutsHelp({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopImmediatePropagation();
      onClose();
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [onClose]);
  return (
    <div className="palette-backdrop" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="palette glass shortcuts" role="dialog" aria-modal="true" aria-labelledby="shortcuts-title">
        <div className="shortcuts-head">
          <h2 id="shortcuts-title">
            <Icon name="keyboard" size={20} /> Raccourcis clavier
          </h2>
          <button ref={ref} className="icon-btn" onClick={onClose} aria-label="Fermer">
            ✕
          </button>
        </div>
        <dl>
          {SHORTCUTS.map(([keys, label]) => (
            <div key={label}>
              <dt>
                {keys.map((k, i) => (
                  <kbd key={i}>{k}</kbd>
                ))}
              </dt>
              <dd>{label}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}
