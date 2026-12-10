import { useMemo, useState } from 'react';
import type { EDClient, MessageDetail, MessageResume } from '../api/ed';
import { boxInfo } from '../hooks';
import { SafeHtml, useLoad } from '../util';
import { Avatar, Empty, ErrorBox, Icon, Skeleton, Tag, isoDay, parseDate } from '../ui';

const sender = (m: MessageResume) => m.from?.name || [m.from?.prenom, m.from?.nom].filter(Boolean).join(' ') || 'Expéditeur inconnu';

function when(s: string) {
  const d = parseDate(s);
  if (isoDay(d) === isoDay(new Date())) return d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
}

/** Regroupe par « Aujourd'hui », « Cette semaine », « Ce mois-ci », « Plus ancien ». */
function bucket(s: string) {
  const days = (Date.now() - +parseDate(s.slice(0, 10))) / 86_400_000;
  if (s.slice(0, 10) === isoDay(new Date())) return "Aujourd'hui";
  if (days < 7) return 'Cette semaine';
  if (days < 31) return 'Ce mois-ci';
  return 'Plus ancien';
}

const keyOf = (m: MessageResume) => `${m.box}:${m.id}`;

export default function MessagesView({ client }: { client: EDClient }) {
  const { data, error, loading } = useLoad(() => client.messages(), [client]);
  const [openKey, setOpenKey] = useState<string>();
  const [open, setOpen] = useState<MessageDetail>();
  const [openError, setOpenError] = useState('');
  const [readKeys, setReadKeys] = useState<Set<string>>(new Set());
  const [onlyUnread, setOnlyUnread] = useState(false);
  const [box, setBox] = useState<string>('all');
  const [query, setQuery] = useState('');

  async function show(m: MessageResume) {
    setOpenKey(keyOf(m));
    setOpen(undefined);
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

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return all.filter(
      (m) =>
        (box === 'all' || m.box === box) &&
        (!onlyUnread || !isRead(m)) &&
        (!q || `${m.subject} ${sender(m)}`.toLowerCase().includes(q)),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [all, box, onlyUnread, query, readKeys]);

  if (loading)
    return (
      <div className="stack">
        <Skeleton rows={2} />
        <Skeleton rows={6} />
      </div>
    );
  if (error) return <ErrorBox message={error} />;

  const unreadIn = (key: string) => all.filter((m) => (key === 'all' || m.box === key) && !isRead(m)).length;
  const groups: [string, MessageResume[]][] = [];
  for (const m of list) {
    const g = bucket(m.date);
    const last = groups[groups.length - 1];
    if (last && last[0] === g) last[1].push(m);
    else groups.push([g, [m]]);
  }
  const openMsg = all.find((m) => keyOf(m) === openKey);
  const openBox = openMsg && boxInfo(client, boxes, openMsg.box);

  return (
    <div className={`mail ${openKey ? 'has-open' : ''}`}>
      <div className="mail-list">
        {multi && (
          <div className="chips" role="tablist" aria-label="Destinataire">
            {[{ key: 'all', label: 'Tous' }, ...boxes.map((b) => ({ key: b.key, label: b.kind === 'famille' ? 'Famille' : b.label }))].map((b) => {
              const info = b.key === 'all' ? undefined : boxInfo(client, boxes, b.key);
              const n = unreadIn(b.key);
              return (
                <button key={b.key} role="tab" aria-selected={box === b.key} className={`filter-chip ${box === b.key ? 'on' : ''}`} onClick={() => setBox(b.key)}>
                  {info && <i className="dot" style={{ background: info.color ?? 'var(--muted)' }} />}
                  {b.label}
                  {n > 0 && <span className="chip-count">{n}</span>}
                </button>
              );
            })}
          </div>
        )}

        <div className="search-row">
          <label className="search">
            <Icon name="search" size={18} />
            <input type="search" placeholder="Rechercher un message" value={query} onChange={(e) => setQuery(e.target.value)} />
          </label>
          <div className="seg seg-sm">
            <button className={!onlyUnread ? 'on' : ''} onClick={() => setOnlyUnread(false)}>
              Tous
            </button>
            <button className={onlyUnread ? 'on' : ''} onClick={() => setOnlyUnread(true)}>
              Non lus
            </button>
          </div>
        </div>

        {data!.unavailable.length > 0 && (
          <p className="hint">
            <Icon name="alert" size={14} /> Messages de {data!.unavailable.join(', ')} non accessibles depuis ce compte.
          </p>
        )}

        {!list.length ? (
          <Empty icon="mail" title={query ? 'Aucun résultat' : onlyUnread ? 'Aucun message non lu' : 'Aucun message'} text={query ? 'Essaie avec d’autres mots.' : undefined} />
        ) : (
          groups.map(([g, msgs]) => (
            <section key={g} className="mail-group">
              <h4 className="group-title">{g}</h4>
              <ul className="card mail-items">
                {msgs.map((m) => {
                  const info = multi ? boxInfo(client, boxes, m.box) : undefined;
                  return (
                    <li key={keyOf(m)}>
                      <button className={`mail-item ${!isRead(m) ? 'unread' : ''} ${openKey === keyOf(m) ? 'active' : ''}`} onClick={() => show(m)}>
                        <Avatar name={sender(m)} size={42} />
                        <span className="mail-text">
                          <span className="mail-line">
                            <strong className="ellipsis">{sender(m)}</strong>
                            <span className="muted small nowrap">{when(m.date)}</span>
                          </span>
                          <span className="mail-line">
                            <span className="ellipsis mail-subject">{m.subject || '(sans objet)'}</span>
                            {!isRead(m) && <span className="unread-dot" aria-label="Non lu" />}
                          </span>
                          {info && box === 'all' && (
                            <span className="mail-tags">
                              <Tag label={info.label} color={info.color} />
                            </span>
                          )}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))
        )}
      </div>

      <div className="mail-reader card">
        {!openKey ? (
          <Empty icon="mail" title="Sélectionne un message" text="Son contenu s'affichera ici." />
        ) : (
          <>
            <button className="btn btn-ghost btn-sm only-mobile back" onClick={() => setOpenKey(undefined)}>
              <Icon name="left" size={16} /> Messages
            </button>
            {openError ? (
              <ErrorBox message={openError} />
            ) : !open ? (
              <Skeleton rows={5} card={false} />
            ) : (
              <article>
                {openBox && multi && (
                  <div>
                    <Tag label={openBox.label === 'Famille' ? 'Adressé à la famille' : `Adressé à ${openBox.label}`} color={openBox.color} />
                  </div>
                )}
                <h2 className="reader-title">{open.subject || '(sans objet)'}</h2>
                <div className="reader-from">
                  <Avatar name={sender(open)} size={42} />
                  <div>
                    <strong>{sender(open)}</strong>
                    <div className="muted small capitalize">
                      {parseDate(open.date).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}
                    </div>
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
