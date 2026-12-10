import { useEffect, useRef, useState } from 'react';
import type { Cours, DevoirResume, EDClient, Student } from '../api/ed';
import { saveBlob, useLoad } from '../util';
import { buildIcs } from '../ics';
import { Empty, ErrorBox, Icon, Skeleton, isoDay, parseDate, useToast } from '../ui';

export function mondayOf(d: Date) {
  const m = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  m.setDate(m.getDate() - ((m.getDay() + 6) % 7));
  return m;
}
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const minutes = (s: string) => Number(s.slice(11, 13)) * 60 + Number(s.slice(14, 16));
const HOUR_PX = 68;

/** Numéro de semaine ISO (celui d'Outlook / des agendas pro en France). */
export function weekNumber(d: Date) {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7));
  const y = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  return Math.ceil(((+t - +y) / 86_400_000 + 1) / 7);
}

/** Mini-calendrier mensuel (comme le volet gauche d'Outlook) : un clic choisit la semaine. */
export function MiniCalendar({ selectedMonday, today, onPick }: { selectedMonday: Date; today: Date; onPick: (d: Date) => void }) {
  const [month, setMonth] = useState(() => new Date(selectedMonday.getFullYear(), selectedMonday.getMonth(), 1));
  const start = mondayOf(month);
  const weeks = Array.from({ length: 6 }, (_, w) => Array.from({ length: 7 }, (_, i) => addDays(start, w * 7 + i))).filter(
    (wk, i) => i < 5 || wk[0].getMonth() === month.getMonth(),
  );
  const shift = (n: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + n, 1));
  const selKey = isoDay(selectedMonday);
  return (
    <div className="mini-cal card" role="dialog" aria-label="Choisir une semaine">
      <div className="mini-cal-head">
        <strong className="capitalize">{month.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })}</strong>
        <div className="week-nav">
          <button className="icon-btn" onClick={() => shift(-1)} aria-label="Mois précédent">
            <Icon name="left" size={18} />
          </button>
          <button className="icon-btn" onClick={() => shift(1)} aria-label="Mois suivant">
            <Icon name="right" size={18} />
          </button>
        </div>
      </div>
      <div className="mini-cal-grid">
        <span className="mc-wk" />
        {['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((d, i) => (
          <span key={i} className="mc-dow">
            {d}
          </span>
        ))}
        {weeks.map((wk) => (
          <div key={isoDay(wk[0])} className={`mc-week ${isoDay(wk[0]) === selKey ? 'on' : ''}`}>
            <span className="mc-wk">{weekNumber(wk[0])}</span>
            {wk.map((d) => (
              <button
                key={isoDay(d)}
                className={`mc-day ${d.getMonth() !== month.getMonth() ? 'out' : ''} ${isoDay(d) === isoDay(today) ? 'today' : ''} ${d.getDay() % 6 === 0 ? 'we' : ''}`}
                onClick={() => onPick(d)}
                aria-label={d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}
              >
                {d.getDate()}
              </button>
            ))}
          </div>
        ))}
      </div>
      <button className="btn btn-ghost btn-sm mini-cal-today" onClick={() => onPick(today)}>
        Revenir à aujourd'hui
      </button>
    </div>
  );
}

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
  const [pickerOpen, setPickerOpen] = useState(false);
  const pickerRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!pickerOpen) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !pickerRef.current?.contains(e.target as Node)) setPickerOpen(false);
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', close);
    };
  }, [pickerOpen]);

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

  // Export .ics : quatre semaines à partir de la semaine affichée, avec les contrôles prévus.
  const [exporting, setExporting] = useState(false);
  const toast = useToast();
  const exportIcs = async () => {
    setExporting(true);
    try {
      const fin = addDays(monday, 27);
      const cours = await client.emploiDuTemps(eleve.id, monday, fin);
      const devoirs = client.moduleEnabled('CAHIER_DE_TEXTES', eleve.id) ? await client.devoirs(eleve.id).catch(() => ({})) : {};
      const controles = Object.entries(devoirs as Record<string, DevoirResume[]>).flatMap(([date, list]) =>
        list.filter((d) => d.interrogation && date >= isoDay(monday) && date <= isoDay(fin)).map((d) => ({ ...d, date })),
      );
      const ics = buildIcs({ name: `Emploi du temps — ${eleve.prenom}`, eleveId: eleve.id, cours, controles });
      saveBlob(new Blob([ics], { type: 'text/calendar;charset=utf-8' }), `Emploi du temps ${eleve.prenom} ${isoDay(monday)}.ics`);
      toast({ text: `${cours.length} cours exportés${controles.length ? ` et ${controles.length} contrôle${controles.length > 1 ? 's' : ''}` : ''}, sur 4 semaines.`, tone: 'ok' });
    } catch (e: any) {
      toast({ text: `Export impossible : ${e?.message ?? e}`, tone: 'error' });
    } finally {
      setExporting(false);
    }
  };

  const label = `${monday.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })} – ${addDays(monday, 4).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })}`;
  const isThisWeek = isoDay(mondayOf(today)) === isoDay(monday);

  return (
    <div className="stack">
      <div className="week-head">
        <button className="btn btn-ghost btn-sm today-btn" onClick={goToday} disabled={isThisWeek && selected === isoDay(today)}>
          Aujourd'hui
        </button>
        <div className="week-nav">
          <button className="icon-btn" onClick={() => moveWeek(-1)} aria-label="Semaine précédente" title="Semaine précédente">
            <Icon name="left" />
          </button>
          <button className="icon-btn" onClick={() => moveWeek(1)} aria-label="Semaine suivante" title="Semaine suivante">
            <Icon name="right" />
          </button>
        </div>
        <div className="picker-wrap" ref={pickerRef}>
          <button className="week-label" onClick={() => setPickerOpen((o) => !o)} aria-expanded={pickerOpen} aria-haspopup="dialog">
            {label}
            <span className="week-num">Sem. {weekNumber(monday)}</span>
            <Icon name="down" size={18} />
          </button>
          {pickerOpen && (
            <MiniCalendar
              selectedMonday={monday}
              today={today}
              onPick={(d) => {
                const wd = d.getDay();
                const target = wd === 0 ? addDays(d, 1) : wd === 6 ? addDays(d, 2) : d;
                setMonday(mondayOf(target));
                setSelected(isoDay(target));
                setPickerOpen(false);
              }}
            />
          )}
        </div>
        <button className="btn btn-ghost btn-sm export-btn" onClick={exportIcs} disabled={exporting} title="Exporter 4 semaines vers un agenda (fichier .ics)">
          {exporting ? <span className="spinner" /> : <Icon name="calendarPlus" size={16} />}
          <span className="hide-sm">Exporter</span>
        </button>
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
  if (!courses.length) return <Empty icon="calendar" title="Aucun cours ce jour-là" text="Aucun cours n’est prévu ce jour-là." />;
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
  if (!all.length) return <Empty icon="calendar" title="Aucun cours cette semaine" text="Période de vacances ou emploi du temps non publié." />;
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
