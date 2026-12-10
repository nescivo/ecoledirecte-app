import { useMemo, useState } from 'react';
import type { EDClient, Note, Periode, Student } from '../api/ed';
import { useLoad } from '../util';
import { Empty, ErrorBox, Icon, Ring, Skeleton, Sparkline, fmtAvg, num, parseDate, shortDate, tier } from '../ui';

const isNew = (n: Note) => (Date.now() - +parseDate(n.dateSaisie ?? n.date)) / 86_400_000 < 4;

/** Écart à la moyenne de classe, ramené sur 20. */
function vsClass(n: Note) {
  const v = noteOn20(n);
  const c = num(n.moyenneClasse);
  const sur = num(n.noteSur) || 20;
  if (isNaN(v) || isNaN(c) || n.nonSignificatif) return undefined;
  return v - (c / sur) * 20;
}

export function noteOn20(n: Note) {
  const v = num(n.valeur);
  const sur = num(n.noteSur) || 20;
  return isNaN(v) ? NaN : (v / sur) * 20;
}

/** Moyenne pondérée sur 20, sans les notes non significatives ou non numériques. */
export function moyenne(notes: Note[]): number {
  let total = 0;
  let coefs = 0;
  for (const n of notes) {
    const v = noteOn20(n);
    const c = num(n.coef) || 1;
    if (n.nonSignificatif || isNaN(v)) continue;
    total += v * c;
    coefs += c;
  }
  return coefs ? total / coefs : NaN;
}

export function currentPeriode(periodes: Periode[]) {
  const list = periodes.filter((p) => !p.annuel);
  return list.find((p) => !p.cloture) ?? list[list.length - 1];
}

type Sort = 'alpha' | 'avg';

export default function NotesView({ client, eleve }: { client: EDClient; eleve: Student }) {
  const { data, error, loading } = useLoad(() => client.notes(eleve.id), [eleve.id]);
  const periodes = useMemo(() => (data?.periodes ?? []).filter((p) => !p.annuel), [data]);
  const [periodeId, setPeriodeId] = useState<string>();
  const [sort, setSort] = useState<Sort>('alpha');
  const [open, setOpen] = useState<string>();

  if (loading)
    return (
      <div className="stack">
        <Skeleton rows={2} />
        <Skeleton rows={3} />
        <Skeleton rows={3} />
      </div>
    );
  if (error) return <ErrorBox message={error} />;

  const periode = periodes.find((p) => p.idPeriode === periodeId) ?? currentPeriode(data!.periodes);
  const notes = (data?.notes ?? []).filter((n) => !periode || n.codePeriode === periode.idPeriode);

  const parMatiere = new Map<string, { code: string; libelle: string; notes: Note[] }>();
  for (const n of notes) {
    const m = parMatiere.get(n.codeMatiere) ?? { code: n.codeMatiere, libelle: n.libelleMatiere, notes: [] };
    m.notes.push(n);
    parMatiere.set(n.codeMatiere, m);
  }
  const officielles = new Map((periode?.ensembleMatieres?.disciplines ?? []).map((d) => [d.codeMatiere, num(d.moyenne)] as const));
  const matieres = [...parMatiere.values()].map((m) => {
    const off = officielles.get(m.code);
    return { ...m, avg: off !== undefined && !isNaN(off) ? off : moyenne(m.notes), official: off !== undefined && !isNaN(off) };
  });
  matieres.sort((a, b) => (sort === 'alpha' ? a.libelle.localeCompare(b.libelle) : (isNaN(b.avg) ? -1 : b.avg) - (isNaN(a.avg) ? -1 : a.avg)));

  const officialGen = num(periode?.ensembleMatieres?.moyenneGenerale);
  const gen = isNaN(officialGen) ? moyenne(notes) : officialGen;
  const best = matieres.filter((m) => !isNaN(m.avg)).sort((a, b) => b.avg - a.avg)[0];

  return (
    <div className="stack">
      {periodes.length > 1 && (
        <div className="seg seg-wide" role="tablist" aria-label="Période">
          {periodes.map((p) => (
            <button key={p.idPeriode} role="tab" aria-selected={p.idPeriode === periode?.idPeriode} className={p.idPeriode === periode?.idPeriode ? 'on' : ''} onClick={() => setPeriodeId(p.idPeriode)}>
              {p.periode}
            </button>
          ))}
        </div>
      )}

      <section className="card avg-hero">
        <div className="ring-wrap">
          <Ring value={gen} size={132} />
          <div className="ring-label">
            <span className="ring-value-text">{fmtAvg(gen)}</span>
            <span className="muted small">sur 20</span>
          </div>
        </div>
        <div className="avg-facts">
          <h2>Moyenne générale</h2>
          <p className="muted small">{isNaN(officialGen) ? 'Calculée à partir de tes notes' : 'Moyenne officielle de la période'}</p>
          <div className="facts">
            <div>
              <span className="fact-num">{notes.length}</span>
              <span className="muted small">notes</span>
            </div>
            <div>
              <span className="fact-num">{matieres.length}</span>
              <span className="muted small">matières</span>
            </div>
            {best && (
              <div>
                <span className="fact-num">{fmtAvg(best.avg)}</span>
                <span className="muted small">meilleure : {best.libelle}</span>
              </div>
            )}
          </div>
        </div>
      </section>

      <div className="section-head">
        <h3>Par matière</h3>
        <div className="seg seg-sm">
          <button className={sort === 'alpha' ? 'on' : ''} onClick={() => setSort('alpha')}>
            A → Z
          </button>
          <button className={sort === 'avg' ? 'on' : ''} onClick={() => setSort('avg')}>
            Moyenne
          </button>
        </div>
      </div>

      {!matieres.length && <Empty icon="chart" title="Aucune note pour cette période" text="Les nouvelles notes apparaîtront ici." />}

      <div className="subject-list">
        {matieres.map((m) => {
          const chrono = m.notes.slice().sort((a, b) => a.date.localeCompare(b.date));
          const points = chrono
            .filter((n) => !n.nonSignificatif && !isNaN(noteOn20(n)))
            .map((n) => ({ value: noteOn20(n), label: `${n.valeur}/${n.noteSur} · ${n.devoir || 'Évaluation'} · ${shortDate(n.date)}` }));
          const isOpen = open === m.code;
          return (
            <div key={m.code} className={`card subject ${isOpen ? 'open' : ''}`}>
              <button className="subject-head" onClick={() => setOpen(isOpen ? undefined : m.code)} aria-expanded={isOpen}>
                <span className="subject-name">
                  <strong>
                    {m.libelle}
                    {m.notes.some(isNew) && <span className="new-dot" aria-label="Nouvelle note" />}
                  </strong>
                  <span className="muted small">
                    {m.notes.length} note{m.notes.length > 1 ? 's' : ''}
                  </span>
                </span>
                <Sparkline points={points} />
                <span className={`avg-pill tier-${tier(m.avg)}`} title={m.official ? 'Moyenne officielle' : 'Moyenne calculée'}>
                  {fmtAvg(m.avg)}
                </span>
                <Icon name="right" size={16} className="chev" />
              </button>
              {isOpen && (
                <ul className="grade-detail">
                  {chrono
                    .slice()
                    .reverse()
                    .map((n) => (
                      <li key={n.id} className={n.nonSignificatif ? 'ns' : ''}>
                        <span className={`grade-chip tier-${tier(noteOn20(n))}`}>
                          {n.valeur}
                          <small>/{n.noteSur}</small>
                        </span>
                        <span className="grade-text">
                          <strong>
                            {n.devoir || 'Évaluation'}
                            {isNew(n) && <span className="pill pill-new">Nouveau</span>}
                          </strong>
                          <span className="muted small">
                            {shortDate(n.date)}
                            {n.coef && n.coef !== '1' ? ` · coef ${n.coef}` : ''}
                            {n.moyenneClasse ? ` · classe ${n.moyenneClasse}` : ''}
                            {n.nonSignificatif ? ' · non significative' : ''}
                          </span>
                        </span>
                        {(() => {
                          const d = vsClass(n);
                          if (d === undefined || Math.abs(d) < 0.05) return null;
                          return (
                            <span className={`delta ${d > 0 ? 'up' : 'down'}`} title="Écart avec la moyenne de la classe">
                              {d > 0 ? '▲' : '▼'} {Math.abs(d).toFixed(1).replace('.', ',')}
                            </span>
                          );
                        })()}
                      </li>
                    ))}
                </ul>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
