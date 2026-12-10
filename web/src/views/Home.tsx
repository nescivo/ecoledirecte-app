import { useEffect, useState } from 'react';
import type { Cours, EDClient, Note, Student } from '../api/ed';
import type { Tab } from '../App';
import { useLoad } from '../util';
import { Avatar, Icon, Skeleton, fmtAvg, isoDay, num, parseDate, relDay, shortDate, tier } from '../ui';
import { currentPeriode, noteOn20 } from './Notes';

function useNow(ms = 30_000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

function greeting(d: Date) {
  const h = d.getHours();
  return h < 5 ? 'Bonne nuit' : h < 12 ? 'Bonjour' : h < 18 ? 'Bon après-midi' : 'Bonsoir';
}

function minutesLabel(min: number) {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} h ${String(m).padStart(2, '0')}` : `${h} h`;
}

export default function HomeView({ client, eleve, go }: { client: EDClient; eleve: Student; go: (t: Tab) => void }) {
  const now = useNow();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 7);

  const edt = useLoad(() => client.emploiDuTemps(eleve.id, start, end), [eleve.id]);
  const notes = useLoad(() => client.notes(eleve.id), [eleve.id]);
  const devoirs = useLoad(() => client.devoirs(eleve.id), [eleve.id]);
  const messages = useLoad(() => client.messages(), [client]);

  return (
    <div className="home">
      <section className="hero">
        <Avatar name={`${eleve.prenom} ${eleve.nom}`} size={52} />
        <div>
          <p className="muted">{now.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
          <h2>
            {greeting(now)}, {client.isParent ? client.account!.prenom : eleve.prenom}
          </h2>
          {client.isParent && (
            <p className="muted small">
              Suivi de {eleve.prenom}
              {eleve.classe ? ` · ${eleve.classe}` : ''}
            </p>
          )}
        </div>
      </section>

      <div className="bento">
        <NextClass data={edt.data} loading={edt.loading} error={edt.error} now={now} onOpen={() => go('edt')} />
        <AverageTile data={notes.data} loading={notes.loading} error={notes.error} onOpen={() => go('notes')} />
        <LatestGrades notes={notes.data?.notes} loading={notes.loading} error={notes.error} onOpen={() => go('notes')} />
        <UpcomingHomework data={devoirs.data} loading={devoirs.loading} error={devoirs.error} onOpen={() => go('devoirs')} />
        <Inbox data={messages.data} loading={messages.loading} error={messages.error} onOpen={() => go('messages')} />
      </div>
    </div>
  );
}

type TileProps<T> = { data?: T; loading: boolean; error?: string; onOpen: () => void };

function Tile({ title, icon, className = '', onOpen, children }: { title: string; icon: Parameters<typeof Icon>[0]['name']; className?: string; onOpen: () => void; children: React.ReactNode }) {
  return (
    <button className={`tile ${className}`} onClick={onOpen}>
      <span className="tile-head">
        <span className="tile-title">
          <Icon name={icon} size={16} /> {title}
        </span>
        <Icon name="right" size={16} className="tile-chev" />
      </span>
      {children}
    </button>
  );
}

function TileState({ loading, error }: { loading: boolean; error?: string }) {
  if (loading) return <Skeleton rows={2} card={false} />;
  if (error) return <span className="muted small">Indisponible pour le moment</span>;
  return null;
}

// ----- Prochain cours -----

function NextClass({ data, loading, error, now, onOpen }: TileProps<Cours[]> & { now: Date }) {
  const courses = (data ?? []).filter((c) => !c.isAnnule).sort((a, b) => a.start_date.localeCompare(b.start_date));
  const ongoing = courses.find((c) => parseDate(c.start_date) <= now && parseDate(c.end_date) > now);
  const next = courses.find((c) => parseDate(c.start_date) > now);
  const c = ongoing ?? next;
  const todayLeft = courses.filter((x) => x.start_date.slice(0, 10) === isoDay(now) && parseDate(x.end_date) > now).length;

  return (
    <Tile title={ongoing ? 'En cours' : 'Prochain cours'} icon="clock" className="tile-next" onOpen={onOpen}>
      {loading || error ? (
        <TileState loading={loading} error={error} />
      ) : !c ? (
        <span className="tile-big">Pas de cours prévu 🎉</span>
      ) : (
        <span className="next" style={{ ['--subject' as string]: c.color || 'var(--accent)' }}>
          <span className="next-subject">{c.matiere || c.text}</span>
          <span className="next-meta">
            <span>
              {relDay(c.start_date)} · {c.start_date.slice(11, 16)} – {c.end_date.slice(11, 16)}
            </span>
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
          </span>
          <span className="next-foot">
            {ongoing ? (
              <span className="pill pill-live">
                <span className="live-dot" /> encore {minutesLabel(Math.max(1, Math.round((+parseDate(c.end_date) - +now) / 60000)))}
              </span>
            ) : (
              parseDate(c.start_date).getTime() - now.getTime() < 12 * 3600_000 && (
                <span className="pill">dans {minutesLabel(Math.max(1, Math.round((+parseDate(c.start_date) - +now) / 60000)))}</span>
              )
            )}
            {todayLeft > 1 && <span className="muted small">{todayLeft} cours restants aujourd'hui</span>}
          </span>
        </span>
      )}
    </Tile>
  );
}

// ----- Moyenne -----

function AverageTile({ data, loading, error, onOpen }: TileProps<Awaited<ReturnType<EDClient['notes']>>>) {
  const p = data ? currentPeriode(data.periodes) : undefined;
  const avg = num(p?.ensembleMatieres?.moyenneGenerale);
  return (
    <Tile title="Moyenne générale" icon="chart" className="tile-avg" onOpen={onOpen}>
      {loading || error ? (
        <TileState loading={loading} error={error} />
      ) : (
        <>
          <span className={`stat tier-${tier(avg)}`}>
            {fmtAvg(avg)}
            <small>/20</small>
          </span>
          <span className="muted small">{p?.periode ?? 'Période en cours'}</span>
        </>
      )}
    </Tile>
  );
}

// ----- Dernières notes -----

function LatestGrades({ notes, loading, error, onOpen }: { notes?: Note[]; loading: boolean; error?: string; onOpen: () => void }) {
  const latest = (notes ?? []).slice().sort((a, b) => (b.dateSaisie ?? b.date).localeCompare(a.dateSaisie ?? a.date)).slice(0, 4);
  return (
    <Tile title="Dernières notes" icon="sparkle" className="tile-grades" onOpen={onOpen}>
      {loading || error ? (
        <TileState loading={loading} error={error} />
      ) : !latest.length ? (
        <span className="muted">Aucune note pour l'instant</span>
      ) : (
        <span className="grade-list">
          {latest.map((n) => (
            <span key={n.id} className="grade-row">
              <span className={`grade-chip tier-${tier(noteOn20(n))}`}>
                {n.valeur}
                <small>/{n.noteSur}</small>
              </span>
              <span className="grade-text">
                <strong>{n.libelleMatiere}</strong>
                <span className="muted small">
                  {n.devoir || 'Évaluation'} · {shortDate(n.date)}
                </span>
              </span>
            </span>
          ))}
        </span>
      )}
    </Tile>
  );
}

// ----- Devoirs -----

function UpcomingHomework({ data, loading, error, onOpen }: TileProps<Awaited<ReturnType<EDClient['devoirs']>>>) {
  const today = isoDay(new Date());
  const dates = Object.keys(data ?? {})
    .filter((d) => d >= today)
    .sort();
  const first = dates[0];
  const items = first ? data![first] : [];
  const todo = items.filter((d) => !d.effectue).length;
  return (
    <Tile title="Devoirs" icon="book" className="tile-hw" onOpen={onOpen}>
      {loading || error ? (
        <TileState loading={loading} error={error} />
      ) : !first ? (
        <span className="tile-big">Rien à faire 🙌</span>
      ) : (
        <>
          <span className="tile-sub">
            Pour <strong>{relDay(first).toLowerCase() === "aujourd'hui" ? "aujourd'hui" : relDay(first)}</strong> ·{' '}
            {todo ? `${todo} à faire` : 'tout est fait ✓'}
          </span>
          <span className="hw-list">
            {items.slice(0, 4).map((d) => (
              <span key={d.idDevoir} className={`hw-row ${d.effectue ? 'done' : ''}`}>
                <span className="check">{d.effectue && <Icon name="check" size={12} />}</span>
                <span>{d.matiere}</span>
                {d.interrogation && <span className="pill pill-warn">Contrôle</span>}
              </span>
            ))}
          </span>
          {dates.length > 1 && <span className="muted small">+ {dates.length - 1} autre(s) jour(s)</span>}
        </>
      )}
    </Tile>
  );
}

// ----- Messagerie -----

function Inbox({ data, loading, error, onOpen }: TileProps<Awaited<ReturnType<EDClient['messages']>>>) {
  const list = data?.messages?.received ?? [];
  const unread = list.filter((m) => !m.read);
  return (
    <Tile title="Messagerie" icon="mail" className="tile-mail" onOpen={onOpen}>
      {loading || error ? (
        <TileState loading={loading} error={error} />
      ) : (
        <>
          <span className="tile-sub">
            {unread.length ? (
              <>
                <span className="badge-count">{unread.length}</span> non lu{unread.length > 1 ? 's' : ''}
              </>
            ) : (
              'Tout est lu ✓'
            )}
          </span>
          <span className="mail-mini">
            {(unread.length ? unread : list).slice(0, 2).map((m) => (
              <span key={m.id} className="mail-mini-row">
                <Avatar name={m.from?.name || '?'} size={28} />
                <span>
                  <strong>{m.subject || '(sans objet)'}</strong>
                  <span className="muted small">{m.from?.name}</span>
                </span>
              </span>
            ))}
          </span>
        </>
      )}
    </Tile>
  );
}
