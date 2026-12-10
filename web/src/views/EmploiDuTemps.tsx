import { useEffect, useState } from 'react';
import type { Cours, EDClient, Student } from '../api/ed';
import { useLoad } from '../util';
import { Empty, ErrorBox, Icon, Skeleton, isoDay, parseDate } from '../ui';

function mondayOf(d: Date) {
  const m = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  m.setDate(m.getDate() - ((m.getDay() + 6) % 7));
  return m;
}
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

export default function EdtView({ client, eleve }: { client: EDClient; eleve: Student }) {
  const today = new Date();
  const [monday, setMonday] = useState(() => mondayOf(today));
  const [selected, setSelected] = useState(() => isoDay(today.getDay() === 0 ? addDays(today, 1) : today));
  const sunday = addDays(monday, 6);
  const { data, error, loading } = useLoad(() => client.emploiDuTemps(eleve.id, monday, sunday), [eleve.id, monday.getTime()]);

  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);

  const parJour = new Map<string, Cours[]>();
  for (const c of data ?? []) {
    const day = c.start_date.slice(0, 10);
    parJour.set(day, [...(parJour.get(day) ?? []), c]);
  }
  // Samedi affiché seulement s'il y a cours ; dimanche jamais.
  const days = Array.from({ length: 6 }, (_, i) => addDays(monday, i)).filter((d, i) => i < 5 || parJour.has(isoDay(d)));
  const courses = (parJour.get(selected) ?? []).slice().sort((a, b) => a.start_date.localeCompare(b.start_date));

  const moveWeek = (n: number) => {
    const m = addDays(monday, 7 * n);
    setMonday(m);
    setSelected(isoDay(m));
  };
  const goToday = () => {
    setMonday(mondayOf(today));
    setSelected(isoDay(today));
  };

  const monthLabel = monday.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });

  return (
    <div className="stack">
      <div className="week-head">
        <button className="icon-btn" onClick={() => moveWeek(-1)} aria-label="Semaine précédente">
          <Icon name="left" />
        </button>
        <strong className="capitalize">{monthLabel}</strong>
        <button className="icon-btn" onClick={() => moveWeek(1)} aria-label="Semaine suivante">
          <Icon name="right" />
        </button>
        <button className="btn btn-ghost btn-sm" onClick={goToday}>
          Aujourd'hui
        </button>
      </div>

      <div className="day-strip" role="tablist" aria-label="Jour">
        {days.map((d) => {
          const key = isoDay(d);
          const n = (parJour.get(key) ?? []).filter((c) => !c.isAnnule).length;
          return (
            <button key={key} role="tab" aria-selected={key === selected} className={`day-pill ${key === selected ? 'on' : ''} ${key === isoDay(today) ? 'today' : ''}`} onClick={() => setSelected(key)}>
              <span className="dow">{d.toLocaleDateString('fr-FR', { weekday: 'short' }).replace('.', '')}</span>
              <span className="dom">{d.getDate()}</span>
              <span className="dots">{n > 0 && <i />}</span>
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="stack">
          <Skeleton rows={2} />
          <Skeleton rows={2} />
          <Skeleton rows={2} />
        </div>
      ) : error ? (
        <ErrorBox message={error} />
      ) : !courses.length ? (
        <Empty icon="calendar" title="Aucun cours ce jour-là" text="Profites-en pour souffler 😌" />
      ) : (
        <ol className="timeline">
          {courses.map((c, i) => {
            const s = parseDate(c.start_date);
            const e = parseDate(c.end_date);
            const live = !c.isAnnule && s <= now && e > now;
            const past = e <= now;
            const prev = courses[i - 1];
            const gap = prev ? (+s - +parseDate(prev.end_date)) / 60000 : 0;
            return (
              <li key={c.id} className={`${live ? 'live' : ''} ${past ? 'past' : ''}`}>
                {gap >= 30 && <div className="gap">Pause · {gap >= 60 ? `${Math.floor(gap / 60)} h${gap % 60 ? ` ${gap % 60}` : ''}` : `${gap} min`}</div>}
                <div className="slot">
                  <div className="slot-time">
                    <strong>{c.start_date.slice(11, 16)}</strong>
                    <span className="muted">{c.end_date.slice(11, 16)}</span>
                  </div>
                  <div className={`course ${c.isAnnule ? 'cancelled' : ''}`} style={{ ['--subject' as string]: c.color || 'var(--accent)' }}>
                    <div className="course-top">
                      <strong className="course-name">{c.matiere || c.text}</strong>
                      {c.isAnnule && <span className="pill pill-warn">Annulé</span>}
                      {!c.isAnnule && c.isModifie && <span className="pill pill-info">Modifié</span>}
                      {live && (
                        <span className="pill pill-live">
                          <span className="live-dot" /> En cours
                        </span>
                      )}
                    </div>
                    <div className="course-meta">
                      {c.salle && (
                        <span>
                          <Icon name="pin" size={14} /> {c.salle}
                        </span>
                      )}
                      {c.prof && (
                        <span>
                          <Icon name="user" size={14} /> {c.prof}
                        </span>
                      )}
                    </div>
                    {live && (
                      <div className="progress" aria-hidden="true">
                        <span style={{ width: `${Math.round(((+now - +s) / (+e - +s)) * 100)}%` }} />
                      </div>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
