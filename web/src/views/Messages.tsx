import { useState } from 'react';
import type { EDClient, MessageDetail, MessageResume } from '../api/ed';
import { SafeHtml, Status, frDate, useLoad } from '../util';

const sender = (m: MessageResume) =>
  m.from?.name || [m.from?.prenom, m.from?.nom].filter(Boolean).join(' ') || 'Expéditeur inconnu';

export default function MessagesView({ client }: { client: EDClient }) {
  const { data, error, loading } = useLoad(() => client.messages(), [client]);
  const [open, setOpen] = useState<MessageDetail>();
  const [openError, setOpenError] = useState('');
  const [opening, setOpening] = useState<number>();
  const [readIds, setReadIds] = useState<Set<number>>(new Set());

  async function show(m: MessageResume) {
    setOpening(m.id);
    setOpenError('');
    try {
      setOpen(await client.message(m.id));
      setReadIds((s) => new Set(s).add(m.id));
    } catch (e: any) {
      setOpenError(e?.message ?? String(e));
    } finally {
      setOpening(undefined);
    }
  }

  if (open) {
    return (
      <section className="card">
        <button className="secondary" onClick={() => setOpen(undefined)}>
          ← Retour
        </button>
        <h3>{open.subject}</h3>
        <p className="muted small">
          {sender(open)} · {frDate(open.date, { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
        </p>
        <SafeHtml html={open.html} />
      </section>
    );
  }

  if (loading || error) return <Status loading={loading} error={error} />;
  const list = data?.messages?.received ?? [];
  if (!list.length) return <p className="muted">Aucun message.</p>;

  return (
    <section>
      {openError && <p className="error">{openError}</p>}
      <ul className="messages">
        {list.map((m) => (
          <li key={m.id}>
            <button className={`msg ${m.read || readIds.has(m.id) ? '' : 'unread'}`} onClick={() => show(m)} disabled={opening === m.id}>
              <span className="row between">
                <strong>{sender(m)}</strong>
                <span className="muted small">{frDate(m.date, { day: 'numeric', month: 'short' })}</span>
              </span>
              <span>{m.subject || '(sans objet)'}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
