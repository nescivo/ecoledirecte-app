import { useEffect, useState } from 'react';
import type { DevoirsJour, EDClient, Student } from '../api/ed';
import { b64decode } from '../api/ed';
import { useDevoirs } from '../hooks';
import { SafeHtml } from '../util';
import { Check, Empty, ErrorBox, Skeleton, isoDay, parseDate, relDay, shortDate } from '../ui';

type Filter = 'todo' | 'all' | 'tests';

function inDays(date: string) {
  const n = Math.round((+parseDate(date) - +parseDate(isoDay(new Date()))) / 86_400_000);
  return n <= 1 ? '' : `dans ${n} jours`;
}

export default function DevoirsView({ client, eleve }: { client: EDClient; eleve: Student }) {
  const { data, error, loading, toggle, pending } = useDevoirs(client, eleve.id);
  const [details, setDetails] = useState<Record<string, DevoirsJour | { error: string }>>({});
  const [filter, setFilterRaw] = useState<Filter>('todo');
  // Les devoirs cochés pendant la visite restent visibles (barrés) jusqu'au changement de filtre.
  const [touched, setTouched] = useState<Set<number>>(() => new Set());
  const setFilter = (f: Filter) => {
    setTouched(new Set());
    setFilterRaw(f);
  };

  const today = isoDay(new Date());
  const dates = Object.keys(data ?? {})
    .filter((d) => d >= today)
    .sort();

  // Les consignes sont chargées automatiquement, jour par jour (les appels sont mis en file d'attente).
  useEffect(() => {
    if (!data) return;
    let alive = true;
    (async () => {
      for (const date of dates) {
        try {
          const j = await client.devoirsDuJour(eleve.id, date);
          if (alive) setDetails((d) => ({ ...d, [date]: j }));
        } catch (e: any) {
          if (alive) setDetails((d) => ({ ...d, [date]: { error: e?.message ?? String(e) } }));
        }
      }
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data ? dates.join() : '', client, eleve.id]);

  if (loading)
    return (
      <div className="stack">
        <Skeleton rows={2} />
        <Skeleton rows={4} />
        <Skeleton rows={3} />
      </div>
    );
  if (error) return <ErrorBox message={error} />;
  if (!dates.length) return <Empty icon="book" title="Aucun devoir à venir" text="Le cahier de textes est vide pour le moment." />;

  const allItems = dates.flatMap((d) => data![d]);
  const todo = allItems.filter((x) => !x.effectue).length;
  const tests = allItems.filter((x) => x.interrogation).length;
  const pct = allItems.length ? Math.round(((allItems.length - todo) / allItems.length) * 100) : 0;

  return (
    <div className="stack">
      <section className="card hw-summary">
        <div className="hw-summary-main">
          <span className="fact-num big">{todo}</span>
          <span>
            <strong>{todo ? `devoir${todo > 1 ? 's' : ''} à faire` : 'Tous les devoirs sont faits'}</strong>
            <span className="muted small">
              {allItems.length - todo} terminé{allItems.length - todo > 1 ? 's' : ''} · {tests} contrôle{tests > 1 ? 's' : ''} à venir
            </span>
          </span>
        </div>
        <div className="bar" aria-label={`${pct} % des devoirs faits`}>
          <span style={{ width: `${pct}%` }} />
        </div>
      </section>

      <div className="section-head">
        <h3>À venir</h3>
        <div className="seg seg-sm">
          <button className={filter === 'todo' ? 'on' : ''} onClick={() => setFilter('todo')}>
            À faire
          </button>
          <button className={filter === 'tests' ? 'on' : ''} onClick={() => setFilter('tests')}>
            Contrôles
          </button>
          <button className={filter === 'all' ? 'on' : ''} onClick={() => setFilter('all')}>
            Tout
          </button>
        </div>
      </div>

      {dates.every((date) => !data![date].some((d) => (filter === 'all' ? true : filter === 'tests' ? d.interrogation : !d.effectue || touched.has(d.idDevoir)))) && (
        <Empty icon="check" title={filter === 'tests' ? 'Aucun contrôle prévu' : 'Tous les devoirs sont faits'} text={filter === 'todo' ? 'Le filtre « Tout » affiche les devoirs terminés.' : undefined} />
      )}

      {dates.map((date) => {
        const dayAll = data![date];
        const items = dayAll.filter((d) => (filter === 'all' ? true : filter === 'tests' ? d.interrogation : !d.effectue || touched.has(d.idDevoir)));
        if (!items.length) return null;
        const det = details[date];
        const detail = det && !('error' in det) ? det : undefined;
        const done = dayAll.filter((d) => d.effectue).length;
        return (
          <section key={date} className="day-group">
            <h4 className="day-title">
              <span>
                <span className="capitalize">{relDay(date)}</span>
                {inDays(date) && <span className="muted small"> · {inDays(date)}</span>}
              </span>
              <span className={`day-progress ${done === dayAll.length ? 'complete' : ''}`}>
                {done}/{dayAll.length}
              </span>
            </h4>
            <div className="card hw-card">
              {items.map((d) => {
                const content = detail?.matieres.find((m) => m.aFaire?.idDevoir === d.idDevoir) ?? detail?.matieres.find((m) => m.codeMatiere === d.codeMatiere);
                return (
                  <div key={d.idDevoir} className={`hw-item ${d.effectue ? 'done' : ''}`}>
                    <Check checked={d.effectue} busy={pending.has(d.idDevoir)} onChange={() => {
                        setTouched((t) => new Set(t).add(d.idDevoir));
                        toggle(d);
                      }} label={`${d.matiere} : ${d.effectue ? 'fait' : 'à faire'}`} />
                    <div className="hw-body">
                      <div className="hw-top">
                        <strong>{d.matiere}</strong>
                        {d.interrogation && <span className="pill pill-warn">Contrôle</span>}
                      </div>
                      {content?.aFaire ? (
                        <div className="hw-content">
                          <SafeHtml html={b64decode(content.aFaire.contenu)} />
                        </div>
                      ) : det && 'error' in det ? (
                        <span className="muted small">Consignes indisponibles</span>
                      ) : (
                        !detail && <div className="skeleton hw-skel" />
                      )}
                      <span className="muted small">
                        Donné le {shortDate(d.donneLe)}
                        {content?.nomProf ? ` · ${content.nomProf}` : ''}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}
