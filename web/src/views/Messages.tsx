import { useState } from 'react';
import type { EDClient, MessageDetail, MessageResume } from '../api/ed';
import { SafeHtml, useLoad } from '../util';
import { Avatar, Empty, ErrorBox, Icon, Skeleton, isoDay, parseDate } from '../ui';

const sender = (m: MessageResume) => m.from?.name || [m.from?.prenom, m.from?.nom].filter(Boolean).join(' ') || 'Expéditeur inconnu';

function when(s: string) {
  const d = parseDate(s);
  if (isoDay(d) === isoDay(new Date())) return d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
}

export default function MessagesView({ client }: { client: EDClient }) {
  const { data, error, loading } = useLoad(() => client.messages(), [client]);
  const [openId, setOpenId] = useState<number>();
  const [open, setOpen] = useState<MessageDetail>();
  const [openError, setOpenError] = useState('');
  const [readIds, setReadIds] = useState<Set<number>>(new Set());
  const [onlyUnread, setOnlyUnread] = useState(false);

  async function show(m: MessageResume) {
    setOpenId(m.id);
    setOpen(undefined);
    setOpenError('');
    try {
      setOpen(await client.message(m.id));
      setReadIds((s) => new Set(s).add(m.id));
    } catch (e: any) {
      setOpenError(e?.message ?? String(e));
    }
  }

  if (loading) return <Skeleton rows={6} />;
  if (error) return <ErrorBox message={error} />;
  const all = data?.messages?.received ?? [];
  const isRead = (m: MessageResume) => m.read || readIds.has(m.id);
  const list = onlyUnread ? all.filter((m) => !isRead(m)) : all;
  const unread = all.filter((m) => !isRead(m)).length;

  return (
    <div className={`mail ${openId ? 'has-open' : ''}`}>
      <div className="mail-list">
        <div className="section-head">
          <h3>
            Reçus {unread > 0 && <span className="badge-count">{unread}</span>}
          </h3>
          <div className="seg seg-sm">
            <button className={!onlyUnread ? 'on' : ''} onClick={() => setOnlyUnread(false)}>
              Tous
            </button>
            <button className={onlyUnread ? 'on' : ''} onClick={() => setOnlyUnread(true)}>
              Non lus
            </button>
          </div>
        </div>
        {!list.length ? (
          <Empty icon="mail" title={onlyUnread ? 'Aucun message non lu' : 'Aucun message'} />
        ) : (
          <ul className="card mail-items">
            {list.map((m) => (
              <li key={m.id}>
                <button className={`mail-item ${!isRead(m) ? 'unread' : ''} ${openId === m.id ? 'active' : ''}`} onClick={() => show(m)}>
                  <Avatar name={sender(m)} size={40} />
                  <span className="mail-text">
                    <span className="mail-line">
                      <strong className="ellipsis">{sender(m)}</strong>
                      <span className="muted small nowrap">{when(m.date)}</span>
                    </span>
                    <span className="ellipsis mail-subject">{m.subject || '(sans objet)'}</span>
                  </span>
                  {!isRead(m) && <span className="unread-dot" aria-label="Non lu" />}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="mail-reader card">
        {!openId ? (
          <Empty icon="mail" title="Sélectionne un message" text="Son contenu s'affichera ici." />
        ) : (
          <>
            <button className="btn btn-ghost btn-sm only-mobile back" onClick={() => setOpenId(undefined)}>
              <Icon name="left" size={16} /> Messages
            </button>
            {openError ? (
              <ErrorBox message={openError} />
            ) : !open ? (
              <Skeleton rows={5} card={false} />
            ) : (
              <article>
                <h2 className="reader-title">{open.subject || '(sans objet)'}</h2>
                <div className="reader-from">
                  <Avatar name={sender(open)} size={40} />
                  <div>
                    <strong>{sender(open)}</strong>
                    <div className="muted small">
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
