import { useEffect, useState, type ReactNode } from 'react';
import type { Cours, EDClient, Inbox, Note, NotesData, Student } from '../api/ed';
import type { Tab } from '../App';
import { boxInfo, kidColor, useDevoirs } from '../hooks';
import { SafeHtml, useLoad } from '../util';
import { Avatar, Check, Icon, Skeleton, Tag, fmtAvg, isoDay, num, parseDate, relDay, shortDate, tier, type IconName } from '../ui';
import { currentPeriode, noteOn20 } from '../grades';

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
  return h >= 18 || h < 5 ? 'Bonsoir' : 'Bonjour';
}

function minutesLabel(min: number) {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} h ${String(m).padStart(2, '0')}` : `${h} h`;
}

/** Note saisie il y a moins de 4 jours. */
export const isNew = (n: Note) => (Date.now() - +parseDate(n.dateSaisie ?? n.date)) / 86_400_000 < 4;

export default function HomeView({ client, eleve, go }: { client: EDClient; eleve: Student; go: (t: Tab) => void }) {
  const now = useNow();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 7);

  const edt = useLoad(() => client.emploiDuTemps(eleve.id, start, end), [eleve.id]);
  const notes = useLoad(() => client.notes(eleve.id), [eleve.id]);
  const devoirs = useDevoirs(client, eleve.id);
  const messages = useLoad(() => client.messages(), [client]);

  return (
    <div className="home">
      <section className="hero">
        <Avatar name={`${eleve.prenom} ${eleve.nom}`} size={56} color={kidColor(client, eleve.id)} />
        <div>
          <p className="muted capitalize">{now.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
          <h2>
            {greeting(now)}, {client.isParent ? client.account!.prenom : eleve.prenom}
          </h2>
          {client.isParent && (
            <p className="muted small">
              Voici la journée de <strong>{eleve.prenom}</strong>
              {eleve.classe ? ` · ${eleve.classe}` : ''}
            </p>
          )}
        </div>
      </section>

      <SchoolInfo client={client} eleveId={eleve.id} />

      <div className="bento">
        <Today data={edt.data} loading={edt.loading} error={edt.error} now={now} onOpen={() => go('edt')} />
        <AverageTile data={notes.data} loading={notes.loading} error={notes.error} onOpen={() => go('notes')} />
        <LatestGrades notes={notes.data?.notes} loading={notes.loading} error={notes.error} onOpen={() => go('notes')} />
        <Homework hw={devoirs} onOpen={() => go('devoirs')} />
        <InboxTile client={client} data={messages.data} loading={messages.loading} error={messages.error} onOpen={() => go('messages')} />
      </div>
    </div>
  );
}

// ---------- informations de l'établissement (post-it) ----------

/** "09/12/2026" ou "2026-12-09" → "9 déc." */
function frDate(s: string) {
  const m = s.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  return shortDate(m ? `${m[3]}-${m[2]}-${m[1]}` : s.slice(0, 10));
}

function SchoolInfo({ client, eleveId }: { client: EDClient; eleveId: number }) {
  const { data } = useLoad(() => client.infos(eleveId).catch(() => []), [client, eleveId]);
  const [open, setOpen] = useState(false);
  if (!data?.length) return null;
  const list = open ? data : data.slice(0, 1);
  return (
    <section className="card info-card" aria-label="Informations de l'établissement">
      <div className="tile-head">
        <span className="tile-title">
          <Icon name="info" size={16} /> Informations de l’établissement
        </span>
        {data.length > 1 && (
          <button className="tile-link" onClick={() => setOpen(!open)}>
            {open ? 'Réduire' : `Tout afficher (${data.length})`}
          </button>
        )}
      </div>
      {list.map((p) => (
        <div key={p.id} className="info-item">
          <SafeHtml html={p.html} />
          {(p.auteur || p.debut) && (
            <span className="muted small">
              {[p.auteur, p.debut && `publié le ${frDate(p.debut)}`].filter(Boolean).join(' · ')}
            </span>
          )}
        </div>
      ))}
    </section>
  );
}

// ---------- tuile générique ----------

function Tile({ title, icon, className = '', onOpen, action = 'Voir', children }: { title: string; icon: IconName; className?: string; onOpen: () => void; action?: string; children: ReactNode }) {
  return (
    <section className={`tile ${className}`}>
      <header className="tile-head">
        <span className="tile-title">
          <Icon name={icon} size={16} /> {title}
        </span>
        <button className="tile-link" onClick={onOpen}>
          {action} <Icon name="right" size={14} />
        </button>
      </header>
      {children}
    </section>
  );
}

function TileState({ loading, error }: { loading: boolean; error?: string }) {
  if (loading) return <Skeleton rows={2} card={false} />;
  if (error) return <span className="muted small">Indisponible pour le moment</span>;
  return null;
}

type TileProps<T> = { data?: T; loading: boolean; error?: string; onOpen: () => void };

// ---------- Aujourd'hui : cours en cours / suivant + reste de la journée ----------

function Today({ data, loading, error, now, onOpen }: TileProps<Cours[]> & { now: Date }) {
  const courses = (data ?? []).filter((c) => !c.isAnnule).sort((a, b) => a.start_date.localeCompare(b.start_date));
  const ongoing = courses.find((c) => parseDate(c.start_date) <= now && parseDate(c.end_date) > now);
  const next = courses.find((c) => parseDate(c.start_date) > now);
  const c = ongoing ?? next;
  const day = c?.start_date.slice(0, 10);
  const rest = courses.filter((x) => x !== c && x.start_date.slice(0, 10) === day && parseDate(x.start_date) > (c ? parseDate(c.start_date) : now));
  const cancelled = (data ?? []).filter((x) => x.isAnnule && x.start_date.slice(0, 10) === isoDay(now) && parseDate(x.end_date) > now);

  return (
    <Tile title={ongoing ? 'En ce moment' : 'Prochain cours'} icon="clock" className="tile-next" onOpen={onOpen} action="Agenda">
      {loading || error ? (
        <TileState loading={loading} error={error} />
      ) : !c ? (
        <span className="tile-big">Aucun cours prévu cette semaine</span>
      ) : (
        <div className="today-tile">
          <div className="next" style={{ ['--subject' as string]: c.color || 'var(--accent)' }}>
            <span className="next-subject">{c.matiere || c.text}</span>
            <span className="next-meta">
              <span className="capitalize">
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
            {ongoing ? (
              <span className="next-progress">
                <span className="pill pill-live">
                  <span className="live-dot" /> encore {minutesLabel(Math.max(1, Math.round((+parseDate(c.end_date) - +now) / 60000)))}
                </span>
                <span className="bar bar-live">
                  <span style={{ width: `${Math.round(((+now - +parseDate(c.start_date)) / (+parseDate(c.end_date) - +parseDate(c.start_date))) * 100)}%` }} />
                </span>
              </span>
            ) : (
              +parseDate(c.start_date) - +now < 12 * 3600_000 && (
                <span>
                  <span className="pill">dans {minutesLabel(Math.max(1, Math.round((+parseDate(c.start_date) - +now) / 60000)))}</span>
                </span>
              )
            )}
          </div>
          {(rest.length > 0 || cancelled.length > 0) && (
            <ol className="mini-agenda" aria-label="Ensuite">
              {rest.slice(0, 4).map((x) => (
                <li key={x.id}>
                  <span className="mini-time">{x.start_date.slice(11, 16)}</span>
                  <i style={{ background: x.color || 'var(--accent)' }} />
                  <span className="ellipsis">{x.matiere}</span>
                  {x.isModifie && <span className="pill pill-info">Modifié</span>}
                </li>
              ))}
              {rest.length > 4 && <li className="muted small">+ {rest.length - 4} autre(s)</li>}
              {cancelled.map((x) => (
                <li key={x.id} className="cancelled">
                  <span className="mini-time">{x.start_date.slice(11, 16)}</span>
                  <i style={{ background: x.color || 'var(--accent)' }} />
                  <span className="ellipsis">{x.matiere}</span>
                  <span className="pill pill-warn">Annulé</span>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </Tile>
  );
}

// ---------- Moyenne ----------

function AverageTile({ data, loading, error, onOpen }: TileProps<NotesData>) {
  const p = data ? currentPeriode(data.periodes) : undefined;
  const avg = num(p?.ensembleMatieres?.moyenneGenerale);
  return (
    <Tile title="Moyenne" icon="chart" className="tile-avg" onOpen={onOpen} action="Détail">
      {loading || error ? (
        <TileState loading={loading} error={error} />
      ) : (
        <div className="avg-tile">
          <span className={`stat tier-${tier(avg)}`}>
            {fmtAvg(avg)}
            <small>/20</small>
          </span>
          <span className="muted small">{p?.periode ?? 'Période en cours'}</span>
        </div>
      )}
    </Tile>
  );
}

// ---------- Dernières notes ----------

function LatestGrades({ notes, loading, error, onOpen }: { notes?: Note[]; loading: boolean; error?: string; onOpen: () => void }) {
  const latest = (notes ?? []).slice().sort((a, b) => (b.dateSaisie ?? b.date).localeCompare(a.dateSaisie ?? a.date)).slice(0, 4);
  const fresh = (notes ?? []).filter(isNew).length;
  return (
    <Tile title={fresh ? `Dernières notes · ${fresh} nouvelle${fresh > 1 ? 's' : ''}` : 'Dernières notes'} icon="sparkle" className="tile-grades" onOpen={onOpen} action="Toutes">
      {loading || error ? (
        <TileState loading={loading} error={error} />
      ) : !latest.length ? (
        <span className="muted">Aucune note pour l'instant</span>
      ) : (
        <ul className="grade-list">
          {latest.map((n) => (
            <li key={n.id} className="grade-row">
              <span className={`grade-chip tier-${tier(noteOn20(n))}`}>
                {n.valeur}
                <small>/{n.noteSur}</small>
              </span>
              <span className="grade-text">
                <strong>
                  {n.libelleMatiere}
                  {isNew(n) && <span className="new-dot" role="img" aria-label="Nouvelle note" />}
                </strong>
                <span className="muted small">
                  {n.devoir || 'Évaluation'} · {shortDate(n.date)}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </Tile>
  );
}

// ---------- Devoirs (cochables) ----------

function Homework({ hw, onOpen }: { hw: ReturnType<typeof useDevoirs>; onOpen: () => void }) {
  const today = isoDay(new Date());
  const dates = Object.keys(hw.data ?? {})
    .filter((d) => d >= today)
    .sort();
  // Premier jour qui a encore quelque chose à faire (sinon le premier jour).
  const first = dates.find((d) => hw.data![d].some((x) => !x.effectue)) ?? dates[0];
  const items = first ? hw.data![first] : [];
  const todo = items.filter((d) => !d.effectue).length;
  return (
    <Tile title="Devoirs" icon="book" className="tile-hw" onOpen={onOpen} action="Tous">
      {hw.loading || hw.error ? (
        <TileState loading={hw.loading} error={hw.error} />
      ) : !first ? (
        <span className="tile-big">Aucun devoir à faire</span>
      ) : (
        <>
          <span className="tile-sub">
            Pour <strong className="lower">{relDay(first)}</strong>
            <span className="muted">· {todo ? `${todo} à faire` : 'tout est fait ✓'}</span>
          </span>
          <ul className="hw-list">
            {items.slice(0, 5).map((d) => (
              <li key={d.idDevoir} className={`hw-row ${d.effectue ? 'done' : ''}`}>
                <Check checked={d.effectue} busy={hw.pending.has(d.idDevoir)} onChange={() => hw.toggle(d)} label={`${d.matiere} : ${d.effectue ? 'fait' : 'à faire'}`} />
                <span className="ellipsis">{d.matiere}</span>
                {d.interrogation && <span className="pill pill-warn">Contrôle</span>}
              </li>
            ))}
          </ul>
        </>
      )}
    </Tile>
  );
}

// ---------- Messagerie ----------

function InboxTile({ client, data, loading, error, onOpen }: TileProps<Inbox> & { client: EDClient }) {
  const list = data?.items ?? [];
  const unread = list.filter((m) => !m.read);
  const shown = (unread.length ? unread : list).slice(0, 3);
  const multi = (data?.boxes.length ?? 0) > 1;
  return (
    <Tile title="Messagerie" icon="mail" className="tile-mail" onOpen={onOpen} action="Ouvrir">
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
          <ul className="mail-mini">
            {shown.map((m) => {
              const info = multi ? boxInfo(client, data!.boxes, m.box) : undefined;
              return (
                <li key={`${m.box}:${m.id}`} className="mail-mini-row">
                  <Avatar name={m.from?.name || '?'} size={32} />
                  <span>
                    <strong>{m.subject || '(sans objet)'}</strong>
                    <span className="muted small">
                      {m.from?.name}
                      {info && (
                        <>
                          {' '}
                          <Tag label={info.label} color={info.color} />
                        </>
                      )}
                    </span>
                  </span>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </Tile>
  );
}
