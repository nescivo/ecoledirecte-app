import { useState } from 'react';
import type { DevoirsJour, EDClient, Student } from '../api/ed';
import { b64decode } from '../api/ed';
import { SafeHtml, Status, frDate, useLoad } from '../util';

export default function DevoirsView({ client, eleve }: { client: EDClient; eleve: Student }) {
  const { data, error, loading } = useLoad(() => client.devoirs(eleve.id), [eleve.id]);
  const [details, setDetails] = useState<Record<string, DevoirsJour | 'loading' | { error: string }>>({});

  async function toggle(date: string) {
    if (details[date]) {
      const { [date]: _, ...rest } = details;
      setDetails(rest);
      return;
    }
    setDetails((d) => ({ ...d, [date]: 'loading' }));
    try {
      const j = await client.devoirsDuJour(eleve.id, date);
      setDetails((d) => ({ ...d, [date]: j }));
    } catch (e: any) {
      setDetails((d) => ({ ...d, [date]: { error: e?.message ?? String(e) } }));
    }
  }

  if (loading || error) return <Status loading={loading} error={error} />;
  const dates = Object.keys(data ?? {}).sort();
  if (!dates.length) return <p className="muted">Aucun devoir à venir.</p>;

  return (
    <section>
      {dates.map((date) => {
        const det = details[date];
        return (
          <div key={date} className="card">
            <div className="row between">
              <h3>Pour {frDate(date)}</h3>
              <button className="secondary" onClick={() => toggle(date)}>
                {det ? 'Masquer' : 'Voir le détail'}
              </button>
            </div>
            {!det || det === 'loading' || 'error' in det ? (
              <>
                <ul className="plain">
                  {data![date].map((d) => (
                    <li key={d.idDevoir}>
                      <span className={d.effectue ? 'done' : ''}>{d.matiere}</span>
                      {d.interrogation && <span className="badge warn">Contrôle</span>}
                      {d.effectue && <span className="badge ok">Fait</span>}
                      <span className="muted small"> · donné le {frDate(d.donneLe, { day: 'numeric', month: 'short' })}</span>
                    </li>
                  ))}
                </ul>
                {det === 'loading' && <p className="muted">Chargement…</p>}
                {det && det !== 'loading' && 'error' in det && <p className="error">{det.error}</p>}
              </>
            ) : (
              det.matieres
                .filter((m) => m.aFaire)
                .map((m) => (
                  <div key={m.id} className="devoir">
                    <div>
                      <strong>{m.matiere}</strong>
                      {m.nomProf && <span className="muted small"> · {m.nomProf}</span>}
                      {m.interrogation && <span className="badge warn">Contrôle</span>}
                    </div>
                    <SafeHtml html={b64decode(m.aFaire!.contenu)} />
                  </div>
                ))
            )}
          </div>
        );
      })}
    </section>
  );
}
