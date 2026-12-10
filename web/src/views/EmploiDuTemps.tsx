import { useState } from 'react';
import type { Cours, EDClient, Student } from '../api/ed';
import { isoDate } from '../api/ed';
import { Status, frDate, useLoad } from '../util';

function mondayOf(d: Date) {
  const m = new Date(d);
  m.setHours(0, 0, 0, 0);
  m.setDate(m.getDate() - ((m.getDay() + 6) % 7));
  return m;
}
const addDays = (d: Date, n: number) => {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
};

export default function EdtView({ client, eleve }: { client: EDClient; eleve: Student }) {
  const [monday, setMonday] = useState(() => mondayOf(new Date()));
  const sunday = addDays(monday, 6);
  const { data, error, loading } = useLoad(
    () => client.emploiDuTemps(eleve.id, monday, sunday),
    [eleve.id, monday.getTime()],
  );

  const parJour = new Map<string, Cours[]>();
  for (const c of data ?? []) {
    const day = c.start_date.slice(0, 10);
    parJour.set(day, [...(parJour.get(day) ?? []), c]);
  }
  const today = isoDate(new Date());

  return (
    <section>
      <div className="row between">
        <button className="secondary" onClick={() => setMonday(addDays(monday, -7))}>
          ← Semaine préc.
        </button>
        <strong>
          {frDate(isoDate(monday), { day: 'numeric', month: 'short' })} – {frDate(isoDate(sunday), { day: 'numeric', month: 'short' })}
        </strong>
        <button className="secondary" onClick={() => setMonday(addDays(monday, 7))}>
          Semaine suiv. →
        </button>
      </div>
      <Status loading={loading} error={error} />
      {!loading && !error && parJour.size === 0 && <p className="muted">Aucun cours cette semaine.</p>}
      <div className="week">
        {[...parJour.keys()].sort().map((day) => (
          <div key={day} className={`card day ${day === today ? 'today' : ''}`}>
            <h3>{frDate(day)}</h3>
            {parJour
              .get(day)!
              .sort((a, b) => a.start_date.localeCompare(b.start_date))
              .map((c) => (
                <div key={c.id} className={`cours ${c.isAnnule ? 'annule' : ''}`} style={{ borderLeftColor: c.color || '#888' }}>
                  <div className="muted small">
                    {c.start_date.slice(11, 16)} – {c.end_date.slice(11, 16)}
                    {c.salle && ` · ${c.salle}`}
                  </div>
                  <div>
                    <strong>{c.matiere || c.text}</strong>
                    {c.isAnnule && <span className="badge warn">Annulé</span>}
                    {!c.isAnnule && c.isModifie && <span className="badge info">Modifié</span>}
                  </div>
                  {c.prof && <div className="muted small">{c.prof}</div>}
                </div>
              ))}
          </div>
        ))}
      </div>
    </section>
  );
}
