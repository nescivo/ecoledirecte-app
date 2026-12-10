import { useState } from 'react';
import type { DevoirsJour, EDClient, Student } from '../api/ed';
import { b64decode } from '../api/ed';
import { SafeHtml, useLoad } from '../util';
import { Empty, ErrorBox, Icon, Skeleton, isoDay, relDay, shortDate } from '../ui';

type DetailState = DevoirsJour | 'loading' | { error: string };

export default function DevoirsView({ client, eleve }: { client: EDClient; eleve: Student }) {
  const { data, error, loading } = useLoad(() => client.devoirs(eleve.id), [eleve.id]);
  const [details, setDetails] = useState<Record<string, DetailState>>({});
  const [filter, setFilter] = useState<'todo' | 'all'>('todo');

  async function load(date: string) {
    if (details[date] && details[date] !== 'loading' && !('error' in (details[date] as object))) return;
    setDetails((d) => ({ ...d, [date]: 'loading' }));
    try {
      const j = await client.devoirsDuJour(eleve.id, date);
      setDetails((d) => ({ ...d, [date]: j }));
    } catch (e: any) {
      setDetails((d) => ({ ...d, [date]: { error: e?.message ?? String(e) } }));
    }
  }

  if (loading)
    return (
      <div className="stack">
        <Skeleton rows={3} />
        <Skeleton rows={2} />
      </div>
    );
  if (error) return <ErrorBox message={error} />;

  const today = isoDay(new Date());
  const dates = Object.keys(data ?? {})
    .filter((d) => d >= today)
    .sort();
  const total = dates.reduce((n, d) => n + data![d].length, 0);
  const todo = dates.reduce((n, d) => n + data![d].filter((x) => !x.effectue).length, 0);
  const controls = dates.reduce((n, d) => n + data![d].filter((x) => x.interrogation).length, 0);

  if (!dates.length) return <Empty icon="book" title="Aucun devoir à venir" text="Rien dans le cahier de textes pour le moment 🙌" />;

  return (
    <div className="stack">
      <div className="summary-row">
        <div className="summary card">
          <span className="fact-num">{todo}</span>
          <span className="muted small">à faire</span>
        </div>
        <div className="summary card">
          <span className="fact-num">{total - todo}</span>
          <span className="muted small">terminés</span>
        </div>
        <div className="summary card">
          <span className="fact-num">{controls}</span>
          <span className="muted small">contrôles</span>
        </div>
      </div>

      <div className="section-head">
        <h3>À venir</h3>
        <div className="seg seg-sm">
          <button className={filter === 'todo' ? 'on' : ''} onClick={() => setFilter('todo')}>
            À faire
          </button>
          <button className={filter === 'all' ? 'on' : ''} onClick={() => setFilter('all')}>
            Tout
          </button>
        </div>
      </div>

      {dates.map((date) => {
        const items = data![date].filter((d) => filter === 'all' || !d.effectue);
        if (!items.length) return null;
        const det = details[date];
        const detail = det && det !== 'loading' && !('error' in det) ? det : undefined;
        return (
          <section key={date} className="day-group">
            <h4 className="day-title">
              <span className="capitalize">{relDay(date)}</span>
              <span className="muted small">{items.length} devoir{items.length > 1 ? 's' : ''}</span>
            </h4>
            <div className="card hw-card">
              {items.map((d) => {
                const content = detail?.matieres.find((m) => m.aFaire?.idDevoir === d.idDevoir || m.codeMatiere === d.codeMatiere);
                return (
                  <div key={d.idDevoir} className={`hw-item ${d.effectue ? 'done' : ''}`}>
                    <span className="check" aria-label={d.effectue ? 'Fait' : 'À faire'}>
                      {d.effectue && <Icon name="check" size={12} />}
                    </span>
                    <div className="hw-body">
                      <div className="hw-top">
                        <strong>{d.matiere}</strong>
                        {d.interrogation && <span className="pill pill-warn">Contrôle</span>}
                      </div>
                      <span className="muted small">Donné le {shortDate(d.donneLe)}</span>
                      {content?.aFaire && (
                        <div className="hw-content">
                          <SafeHtml html={b64decode(content.aFaire.contenu)} />
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
              {!detail && (
                <button className="btn btn-ghost btn-sm hw-more" onClick={() => load(date)} disabled={det === 'loading'}>
                  {det === 'loading' ? <span className="spinner" /> : 'Afficher les consignes'}
                </button>
              )}
              {det && det !== 'loading' && 'error' in det && <ErrorBox message={det.error} />}
            </div>
          </section>
        );
      })}
    </div>
  );
}
