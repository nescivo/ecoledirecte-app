import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { EDClient, MessageDetail, MessageResume } from '../api/ed';
import { createPortal } from 'react-dom';
import { boxInfo, useMedia } from '../hooks';
import { SafeHtml, useLoad } from '../util';
import { Avatar, Empty, ErrorBox, Icon, Skeleton, isoDay, parseDate } from '../ui';

const sender = (m: MessageResume) => m.from?.name || [m.from?.prenom, m.from?.nom].filter(Boolean).join(' ') || 'Expéditeur inconnu';

/** Heure si aujourd'hui, jour de la semaine si < 7 jours, sinon date courte — comme Outlook/Gmail. */
function when(s: string) {
  const d = parseDate(s);
  const days = (Date.now() - +parseDate(s.slice(0, 10))) / 86_400_000;
  if (isoDay(d) === isoDay(new Date())) return d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  const y = new Date();
  y.setDate(y.getDate() - 1);
  if (isoDay(d) === isoDay(y)) return 'Hier';
  if (days < 7) return d.toLocaleDateString('fr-FR', { weekday: 'short' }).replace('.', '');
  return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
}

/** Groupes de dates à la Outlook. */
function bucket(s: string) {
  const day = parseDate(s.slice(0, 10));
  const t = new Date();
  const today = new Date(t.getFullYear(), t.getMonth(), t.getDate());
  const diff = Math.round((+today - +day) / 86_400_000);
  const monday = new Date(today);
  monday.setDate(today.getDate() - ((today.getDay() + 6) % 7));
  if (diff <= 0) return "Aujourd'hui";
  if (diff === 1) return 'Hier';
  if (day >= monday) return 'Cette semaine';
  if (+monday - +day <= 7 * 86_400_000) return 'La semaine dernière';
  if (day.getMonth() === today.getMonth() && day.getFullYear() === today.getFullYear()) return 'Ce mois-ci';
  return 'Plus ancien';
}

const keyOf = (m: MessageResume) => `${m.box}:${m.id}`;

/** Minuscules sans accents : « reunion » trouve « Réunion ». */
const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const termsOf = (q: string) => fold(q).split(/\s+/).filter((t) => t.length > 0);

/** Surligne les mots cherchés (comme Outlook/Gmail). */
function Hl({ text, terms }: { text: string; terms: string[] }) {
  if (!terms.length) return <>{text}</>;
  const f = fold(text); // même longueur que text pour les caractères latins usuels
  const marks: [number, number][] = [];
  for (const t of terms) {
    let i = f.indexOf(t);
    while (i >= 0) {
      marks.push([i, i + t.length]);
      i = f.indexOf(t, i + t.length);
    }
  }
  if (!marks.length || f.length !== text.length) return <>{text}</>;
  marks.sort((a, b) => a[0] - b[0]);
  const out: ReactNode[] = [];
  let pos = 0;
  for (const [a, b] of marks) {
    if (a < pos) continue;
    out.push(text.slice(pos, a), <mark key={a}>{text.slice(a, b)}</mark>);
    pos = b;
  }
  out.push(text.slice(pos));
  return <>{out}</>;
}

/** Extrait du corps autour du premier mot trouvé. */
function snippet(body: string, terms: string[]) {
  const clean = body.replace(/\s+/g, ' ').trim();
  const f = fold(clean);
  const i = Math.min(...terms.map((t) => f.indexOf(t)).filter((x) => x >= 0));
  if (!isFinite(i)) return '';
  let start = Math.max(0, i - 40);
  if (start > 0) start = clean.indexOf(' ', start) + 1 || start; // commence sur un mot entier
  return (start > 0 ? '… ' : '') + clean.slice(start, start + 140) + (start + 140 < clean.length ? ' …' : '');
}

const MAX_INDEX = 150;

type Folder = { key: string; label: string; color?: string };

export default function MessagesView({ client }: { client: EDClient }) {
  const { data, error, loading } = useLoad(() => client.messages(), [client]);
  const [openKey, setOpenKey] = useState<string>();
  const [open, setOpen] = useState<MessageDetail>();
  const [openError, setOpenError] = useState('');
  const [readKeys, setReadKeys] = useState<Set<string>>(new Set());
  const [onlyUnread, setOnlyUnread] = useState(false);
  const [box, setBox] = useState<string>('all');
  const [query, setQuery] = useState('');
  const listRef = useRef<HTMLDivElement>(null);
  const readerRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  // Sur grand écran, la recherche monte dans la barre du haut, large, comme dans Outlook.
  const wide = useMedia('(min-width: 960px)');
  const [searchSlot, setSearchSlot] = useState<HTMLElement | null>(null);
  useEffect(() => setSearchSlot(document.getElementById('topbar-search')), []);
  const [bodies, setBodies] = useState<Map<string, string>>(() => new Map());
  const [indexing, setIndexing] = useState(false);
  const [wantIndex, setWantIndex] = useState(false);

  async function show(m: MessageResume) {
    setOpenKey(keyOf(m));
    setOpen(undefined);
    readerRef.current?.scrollTo({ top: 0 });
    setOpenError('');
    try {
      setOpen(await client.message(m));
      setReadKeys((s) => new Set(s).add(keyOf(m)));
    } catch (e: any) {
      setOpenError(e?.message ?? String(e));
    }
  }

  const all = data?.items ?? [];
  const boxes = data?.boxes ?? [];
  const multi = boxes.length > 1;
  const isRead = (m: MessageResume) => m.read || readKeys.has(keyOf(m));

  const terms = termsOf(query);
  const searching = terms.length > 0;
  const haystack = (m: MessageResume) => fold(`${m.subject} ${sender(m)} ${bodies.get(keyOf(m)) ?? ''}`);

  const list = useMemo(() => {
    // Une recherche porte sur tous les dossiers (Famille et chaque enfant), comme « Tous les dossiers » d'Outlook.
    if (searching) return all.filter((m) => terms.every((t) => haystack(m).includes(t)));
    return all.filter(
      (m) =>
        (box === 'all' || m.box === box) &&
        // Le message ouvert reste dans « Non lus » tant qu'on ne change pas de vue (comme Outlook).
        (!onlyUnread || !isRead(m) || keyOf(m) === openKey),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [all, box, onlyUnread, query, readKeys, openKey, bodies]);

  // Indexe le contenu des messages déjà lus dès qu'on commence à chercher (une seule fois).
  useEffect(() => {
    if (!wantIndex || !data) return;
    let cancelled = false;
    (async () => {
      setIndexing(true);
      const todo = data.items.filter((m) => m.read).slice(0, MAX_INDEX);
      for (const m of todo) {
        if (cancelled) return;
        if (bodies.has(keyOf(m))) continue;
        try {
          const txt = await client.messageText(m);
          if (txt !== undefined && !cancelled) setBodies((b) => new Map(b).set(keyOf(m), txt));
        } catch {
          /* un message illisible ne bloque pas la recherche */
        }
      }
      if (!cancelled) setIndexing(false);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantIndex, data]);

  // Raccourcis : « / » ou Ctrl+E pour chercher (Gmail / Outlook), Échap pour effacer.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = ['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName);
      if ((e.key === '/' && !typing) || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'e')) {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  if (loading)
    return (
      <div className="stack">
        <Skeleton rows={2} />
        <Skeleton rows={6} />
      </div>
    );
  if (error) return <ErrorBox message={error} />;

  const folders: Folder[] = [
    { key: 'all', label: multi ? 'Tous les messages' : 'Boîte de réception' },
    ...(multi
      ? boxes.map((b) => {
          const info = boxInfo(client, boxes, b.key);
          return { key: b.key, label: info?.label ?? b.label, color: info?.color };
        })
      : []),
  ];
  const unreadIn = (key: string) => all.filter((m) => (key === 'all' || m.box === key) && !isRead(m)).length;
  const current = folders.find((f) => f.key === box) ?? folders[0];

  const groups: [string, MessageResume[]][] = [];
  for (const m of list) {
    const g = bucket(m.date);
    const last = groups[groups.length - 1];
    if (last && last[0] === g) last[1].push(m);
    else groups.push([g, [m]]);
  }
  const openMsg = all.find((m) => keyOf(m) === openKey);
  const openBox = openMsg && multi ? boxInfo(client, boxes, openMsg.box) : undefined;
  const recipient = openBox ? (openBox.label === 'Famille' ? 'Famille (parents)' : openBox.label) : undefined;

  const pickFolder = (key: string) => {
    setBox(key);
    setOpenKey(undefined);
  };

  /** ↑ / ↓ pour passer d'un message à l'autre, comme dans Outlook. */
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    if ((e.target as HTMLElement).tagName === 'INPUT') return;
    e.preventDefault();
    const i = list.findIndex((m) => keyOf(m) === openKey);
    const next = list[Math.max(0, Math.min(list.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))];
    if (next && keyOf(next) !== openKey) {
      show(next);
      requestAnimationFrame(() => listRef.current?.querySelector<HTMLElement>('.mail-item.active')?.focus());
    }
  };

  const searchBox = (
    <label className={`search ${searching ? 'active' : ''}`}>
      <Icon name="search" size={18} />
      <input
        ref={searchRef}
        type="text"
        inputMode="search"
        enterKeyHint="search"
        placeholder="Rechercher un message, un expéditeur, un mot…"
        value={query}
        onFocus={() => setWantIndex(true)}
        onChange={(e) => {
          setQuery(e.target.value);
          setWantIndex(true);
        }}
        onKeyDown={(e) => e.key === 'Escape' && setQuery('')}
        aria-label="Rechercher dans les messages"
      />
      {query && (
        <button className="search-clear" onClick={() => setQuery('')} aria-label="Effacer la recherche" title="Effacer (Échap)">
          ✕
        </button>
      )}
    </label>
  );

  return (
    <div className={`mail ${openKey ? 'has-open' : ''} ${multi ? 'with-folders' : ''}`}>
      {multi && (
        <nav className="folders" aria-label="Dossiers">
          <p className="folders-title">Boîte de réception</p>
          {folders.map((f) => {
            const n = unreadIn(f.key);
            return (
              <button key={f.key} className={`folder ${box === f.key ? 'on' : ''} ${n ? 'has-unread' : ''}`} onClick={() => pickFolder(f.key)} aria-current={box === f.key ? 'true' : undefined}>
                {f.key === 'all' ? <Icon name="inbox" size={18} /> : <i className="folder-dot" style={{ background: f.color ?? 'var(--muted)' }} />}
                <span className="ellipsis">{f.label}</span>
                {n > 0 && <span className="folder-count">{n}</span>}
              </button>
            );
          })}
        </nav>
      )}

      <div className="mail-list" ref={listRef} onKeyDown={onKeyDown}>
        {multi && (
          <label className="folder-select">
            <span className="sr-only">Dossier</span>
            <select value={box} onChange={(e) => pickFolder(e.target.value)}>
              {folders.map((f) => {
                const n = unreadIn(f.key);
                return (
                  <option key={f.key} value={f.key}>
                    {f.label}
                    {n ? ` (${n})` : ''}
                  </option>
                );
              })}
            </select>
            <span className="folder-select-face" aria-hidden="true">
              {current.color ? <i className="folder-dot" style={{ background: current.color }} /> : <Icon name="inbox" size={18} />}
              <span className="ellipsis">{current.label}</span>
              <Icon name="down" size={18} />
            </span>
          </label>
        )}

        {wide && searchSlot ? createPortal(searchBox, searchSlot) : searchBox}

        {searching ? (
          <div className="search-status">
            <span>
              {list.length} résultat{list.length > 1 ? 's' : ''} pour « {query.trim()} »
            </span>
            <span className="muted small">
              {indexing ? 'Recherche dans le contenu des messages…' : 'Objet, expéditeur et contenu des messages lus'}
            </span>
          </div>
        ) : (
        <div className="list-tabs" role="tablist">
          <button role="tab" aria-selected={!onlyUnread} className={!onlyUnread ? 'on' : ''} onClick={() => setOnlyUnread(false)}>
            Tous
          </button>
          <button role="tab" aria-selected={onlyUnread} className={onlyUnread ? 'on' : ''} onClick={() => setOnlyUnread(true)}>
            Non lus{unreadIn(box) ? ` (${unreadIn(box)})` : ''}
          </button>
        </div>
        )}

        {data!.unavailable.length > 0 && (
          <p className="hint">
            <Icon name="alert" size={14} /> Messages de {data!.unavailable.join(', ')} non accessibles depuis ce compte.
          </p>
        )}

        {!list.length ? (
          <Empty
            icon={searching ? 'search' : 'mail'}
            title={searching ? (indexing ? 'Recherche en cours…' : 'Aucun résultat') : onlyUnread ? 'Tout est lu' : 'Aucun message'}
            text={searching && !indexing ? 'Essayez un autre mot. Les messages non lus sont recherchés par objet et expéditeur uniquement.' : undefined}
          />
        ) : (
          <div className="card mail-items">
            {groups.map(([g, msgs]) => (
              <section key={g}>
                <h4 className="group-title">{g}</h4>
                <ul>
                  {msgs.map((m) => {
                    const info = multi && (box === 'all' || searching) ? boxInfo(client, boxes, m.box) : undefined;
                    const body = searching ? bodies.get(keyOf(m)) : undefined;
                    const extract = body && terms.some((t) => fold(body).includes(t)) ? snippet(body, terms) : '';
                    return (
                      <li key={keyOf(m)}>
                        <button className={`mail-item ${!isRead(m) ? 'unread' : ''} ${openKey === keyOf(m) ? 'active' : ''}`} onClick={() => show(m)}>
                          <Avatar name={sender(m)} size={38} />
                          <span className="mail-text">
                            <span className="mail-line">
                              <span className="ellipsis mail-from">
                                <Hl text={sender(m)} terms={terms} />
                              </span>
                              <span className="mail-date">{when(m.date)}</span>
                            </span>
                            <span className="mail-line">
                              <span className="ellipsis mail-subject">
                                <Hl text={m.subject || '(sans objet)'} terms={terms} />
                              </span>
                              {info && (
                                <span className="mail-for" style={{ ['--tag' as string]: info.color ?? 'var(--muted)' }}>
                                  {info.label}
                                </span>
                              )}
                            </span>
                            {extract && (
                              <span className="mail-snippet">
                                <Hl text={extract} terms={terms} />
                              </span>
                            )}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>
        )}
      </div>

      <div className="mail-reader card" ref={readerRef}>
        {!openKey ? (
          <Empty icon="mail" title="Aucun message sélectionné" text="Sélectionnez un message dans la liste pour l’afficher." />
        ) : (
          <>
            <button className="btn btn-ghost btn-sm only-mobile back" onClick={() => setOpenKey(undefined)}>
              <Icon name="left" size={16} /> {current.label}
            </button>
            {openError ? (
              <ErrorBox message={openError} />
            ) : !open ? (
              <Skeleton rows={5} card={false} />
            ) : (
              <article>
                <h2 className="reader-title">{open.subject || '(sans objet)'}</h2>
                <div className="reader-from">
                  <Avatar name={sender(open)} size={42} />
                  <div className="reader-meta">
                    <div className="reader-line">
                      <strong>{sender(open)}</strong>
                      <span className="muted small nowrap">
                        {parseDate(open.date).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>
                    {recipient && (
                      <div className="muted small">
                        À : <span className="reader-to" style={{ ['--tag' as string]: openBox?.color ?? 'var(--muted)' }}>{recipient}</span>
                      </div>
                    )}
                  </div>
                </div>
                <SafeHtml html={open.html} />
                {Array.isArray(open.files) && open.files.length > 0 && (
                  <p className="muted small attach">
                    <Icon name="paperclip" size={14} /> {open.files.length} pièce(s) jointe(s) — à consulter sur EcoleDirecte
                  </p>
                )}
              </article>
            )}
          </>
        )}
      </div>
    </div>
  );
}
