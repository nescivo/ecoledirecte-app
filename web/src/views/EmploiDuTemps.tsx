import { useEffect, useRef, useState } from 'react';
import type { Cours, EDClient, Student } from '../api/ed';
import { useLoad } from '../util';
import { Empty, ErrorBox, Icon, Skeleton, isoDay, parseDate } from '../ui';

function mondayOf(d: Date) {
  const m = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  m.setDate(m.getDate() - ((m.getDay() + 6) % 7));
  return m;
}
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const minutes = (s: string) => Number(s.slice(11, 13)) * 60 + Number(s.slice(14, 16));
const HOUR_PX = 68;

function useNow() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);
  return now;
}

export default function EdtView({ client, eleve }: { client: EDClient; eleve: Student }) {
  const today = new Date();
  const [monday, setMonday] = useState(() => mondayOf(today.getDay() === 6 || today.getDay() === 0 ? addDays(today, 2) : today));
  const [selected, setSelected] = useState(() => isoDay(today.getDay() === 0 ? addDays(today, 1) : today.getDay() === 6 ? addDays(today, 2) : today));
  const sunday = addDays(monday, 6);
  const { data, error, loading } = useLoad(() => client.emploiDuTemps(eleve.id, monday, sunday), [eleve.id, monday.getTime()]);
  const now = useNow();

  const parJour = new Map<string, Cours[]>();
  for (const c of data ?? []) {
    const day = c.start_date.slice(0, 10);
    parJour.set(day, [...(parJour.get(day) ?? []), c]);
  }
  for (const list of parJour.values()) list.sort((a, b) => a.start_date.localeCompare(b.start_date));
  // Samedi affiché seulement s'il y a cours ; dimanche jamais.
  const days = Array.from({ length: 6 }, (_, i) => addDays(monday, i)).filter((d, i) => i < 5 || parJour.has(isoDay(d)));

  const moveWeek = (n: number, selectLast = false) => {
    const m = addDays(monday, 7 * n);
    setMonday(m);
    setSelected(isoDay(selectLast ? addDays(m, 4) : m));
  };
  const goToday = () => {
    setMonday(mondayOf(today));
    setSelected(isoDay(today));
  };
  /** Jour précédent / suivant (mobile), en changeant de semaine si besoin. */
  const stepDay = (dir: 1 | -1) => {
    const keys = days.map(isoDay);
    const i = keys.indexOf(selected) + dir;
    if (i < 0) moveWeek(-1, true);
    else if (i >= keys.length) moveWeek(1);
    else setSelected(keys[i]);
  };

  // Balayage horizontal sur mobile.
  const touch = useRef<{ x: number; y: number } | null>(null);
  const onTouchStart = (e: React.TouchEvent) => (touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY });
  const onTouchEnd = (e: React.TouchEvent) => {
    if (!touch.current) return;
    const dx = e.changedTouches[0].clientX - touch.current.x;
    const dy = e.changedTouches[0].clientY - touch.current.y;
    touch.current = null;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) stepDay(dx < 0 ? 1 : -1);
  };

  const label = `${monday.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })} – ${addDays(monday, 4).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })}`;
  const isThisWeek = isoDay(mondayOf(today)) === isoDay(monday);

  return (
    <div className="stack">
      <div className="week-head">
        <div className="week-nav">
          <button className="icon-btn" onClick={() => moveWeek(-1)} aria-label="Semaine précédente">
            <Icon name="left" />
          </button>
          <button className="icon-btn" onClick={() => moveWeek(1)} aria-label="Semaine suivante">
            <Icon name="right" />
          </button>
        </div>
        <strong className="week-label">{label}</strong>
        {!isThisWeek && (
          <button className="btn btn-ghost btn-sm" onClick={goToday}>
            Aujourd'hui
          </button>
        )}
      </div>

      {/* Mobile : bandeau des jours + journée */}
      <div className="only-mobile-block">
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
        <div className="swipe-zone" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
          {loading ? (
            <div className="stack">
              <Skeleton rows={2} />
              <Skeleton rows={2} />
            </div>
          ) : error ? (
            <ErrorBox message={error} />
          ) : (
            <DayTimeline key={selected} courses={parJour.get(selected) ?? []} now={now} />
          )}
          <p className="swipe-hint muted small">Balaye vers la gauche ou la droite pour changer de jour</p>
        </div>
      </div>

      {/* Ordinateur : vraie vue semaine */}
      <div className="only-desktop-block">
        {loading ? <Skeleton rows={8} /> : error ? <ErrorBox message={error} /> : <WeekGrid days={days} parJour={parJour} now={now} />}
      </div>
    </div>
  );
}

// ---------- Vue jour (mobile) ----------

function DayTimeline({ courses, now }: { courses: Cours[]; now: Date }) {
  if (!courses.length) return <Empty icon="calendar" title="Aucun cours ce jour-là" text="Profites-en pour souffler 😌" />;
  return (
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
              <CourseCard c={c} live={live} now={now} />
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function CourseCard({ c, live, now, compact }: { c: Cours; live?: boolean; now: Date; compact?: boolean }) {
  const s = parseDate(c.start_date);
  const e = parseDate(c.end_date);
  return (
    <div className={`course ${c.isAnnule ? 'cancelled' : ''} ${compact ? 'compact' : ''}`} style={{ ['--subject' as string]: c.color || 'var(--accent)' }}>
      <div className="course-top">
        <strong className="course-name">{c.matiere || c.text}</strong>
        {c.isAnnule && <span className="pill pill-warn">Annulé</span>}
        {!c.isAnnule && c.isModifie && <span className="pill pill-info">Modifié</span>}
        {live && !compact && (
          <span className="pill pill-live">
            <span className="live-dot" /> En cours
          </span>
        )}
      </div>
      <div className="course-meta">
        {compact && (
          <span>
            {c.start_date.slice(11, 16)} – {c.end_date.slice(11, 16)}
          </span>
        )}
        {c.salle && (
          <span>
            <Icon name="pin" size={13} /> {c.salle}
          </span>
        )}
        {c.prof && !compact && (
          <span>
            <Icon name="user" size={13} /> {c.prof}
          </span>
        )}
      </div>
      {live && !compact && (
        <div className="bar bar-live" aria-hidden="true">
          <span style={{ width: `${Math.round(((+now - +s) / (+e - +s)) * 100)}%` }} />
        </div>
      )}
    </div>
  );
}

// ---------- Vue semaine (ordinateur) ----------

function WeekGrid({ days, parJour, now }: { days: Date[]; parJour: Map<string, Cours[]>; now: Date }) {
  const all = [...parJour.values()].flat();
  if (!all.length) return <Empty icon="calendar" title="Aucun cours cette semaine" text="Vacances ? 🏖️" />;
  const startH = Math.min(8, ...all.map((c) => Math.floor(minutes(c.start_date) / 60)));
  const endH = Math.max(17, ...all.map((c) => Math.ceil(minutes(c.end_date) / 60)));
  const hours = Array.from({ length: endH - startH + 1 }, (_, i) => startH + i);
  const height = (endH - startH) * HOUR_PX;
  const todayKey = isoDay(now);
  const nowMin = now.getHours() * 60 + now.getMinutes();

  return (
    <div className="card week-grid" style={{ ['--cols' as string]: days.length }}>
      <div className="wg-head">
        <span />
        {days.map((d) => {
          const key = isoDay(d);
          return (
            <span key={key} className={`wg-day ${key === todayKey ? 'today' : ''}`}>
              <span className="dow">{d.toLocaleDateString('fr-FR', { weekday: 'short' }).replace('.', '')}</span>
              <span className="dom">{d.getDate()}</span>
            </span>
          );
        })}
      </div>
      <div className="wg-body" style={{ height }}>
        <div className="wg-hours">
          {hours.map((h) => (
            <span key={h} style={{ top: (h - startH) * HOUR_PX }}>
              {h}h
            </span>
          ))}
        </div>
        {days.map((d) => {
          const key = isoDay(d);
          return (
            <div key={key} className={`wg-col ${key === todayKey ? 'today' : ''}`}>
              {hours.slice(0, -1).map((h) => (
                <i key={h} className="wg-line" style={{ top: (h - startH) * HOUR_PX }} />
              ))}
              {(parJour.get(key) ?? []).map((c) => {
                const top = ((minutes(c.start_date) - startH * 60) / 60) * HOUR_PX;
                const h = ((minutes(c.end_date) - minutes(c.start_date)) / 60) * HOUR_PX;
                const live = !c.isAnnule && parseDate(c.start_date) <= now && parseDate(c.end_date) > now;
                const past = parseDate(c.end_date) <= now;
                return (
                  <div key={c.id} className={`wg-event ${live ? 'live' : ''} ${past ? 'past' : ''}`} style={{ top: top + 2, height: h - 4 }} title={`${c.matiere} · ${c.start_date.slice(11, 16)}–${c.end_date.slice(11, 16)} · ${c.salle} · ${c.prof}`}>
                    <CourseCard c={c} now={now} compact />
                  </div>
                );
              })}
              {key === todayKey && nowMin >= startH * 60 && nowMin <= endH * 60 && (
                <div className="now-line" style={{ top: ((nowMin - startH * 60) / 60) * HOUR_PX }}>
                  <span>{now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</span>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
