import { useEffect, useMemo, useState } from 'react';
import type { EDClient, Note, Periode, Student } from '../api/ed';
import { useLoad } from '../util';
import { classAverage, currentPeriode, moyenne, noteOn20, simToNote, simulate, vsClass, type SimNote } from '../grades';
import { Empty, ErrorBox, Icon, Ring, Skeleton, Sparkline, fmtAvg, num, parseDate, shortDate, tier } from '../ui';

const isNew = (n: Note) => (Date.now() - +parseDate(n.dateSaisie ?? n.date)) / 86_400_000 < 4;

type Sort = 'alpha' | 'avg';

export default function NotesView({ client, eleve }: { client: EDClient; eleve: Student }) {
  const { data, error, loading } = useLoad(() => client.notes(eleve.id), [eleve.id]);
  const periodes = useMemo(() => (data?.periodes ?? []).filter((p) => !p.annuel), [data]);
  const [periodeId, setPeriodeId] = useState<string>();
  const [sort, setSort] = useState<Sort>('alpha');
  const [open, setOpen] = useState<string>();
  const [sims, setSims] = useState<SimNote[]>([]);
  const [simOpen, setSimOpen] = useState(false);
  // À l'impression, toutes les matières sont dépliées.
  const [printing, setPrinting] = useState(false);
  useEffect(() => {
    const on = () => setPrinting(true);
    const off = () => setPrinting(false);
    window.addEventListener('beforeprint', on);
    window.addEventListener('afterprint', off);
    return () => {
      window.removeEventListener('beforeprint', on);
      window.removeEventListener('afterprint', off);
    };
  }, []);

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
  const disciplines = periode?.ensembleMatieres?.disciplines ?? [];
  const officielles = new Map(disciplines.map((d) => [d.codeMatiere, num(d.moyenne)] as const));
  const matieres = [...parMatiere.values()].map((m) => {
    const off = officielles.get(m.code);
    const d = disciplines.find((x) => x.codeMatiere === m.code);
    const offClass = num(d?.moyenneClasse);
    return {
      ...m,
      avg: off !== undefined && !isNaN(off) ? off : moyenne(m.notes),
      official: off !== undefined && !isNaN(off),
      classAvg: isNaN(offClass) ? classAverage(m.notes) : offClass,
      classOfficial: !isNaN(offClass),
      min: num(d?.moyenneMin),
      max: num(d?.moyenneMax),
    };
  });
  matieres.sort((a, b) => (sort === 'alpha' ? a.libelle.localeCompare(b.libelle) : (isNaN(b.avg) ? -1 : b.avg) - (isNaN(a.avg) ? -1 : a.avg)));

  const officialGen = num(periode?.ensembleMatieres?.moyenneGenerale);
  const gen = isNaN(officialGen) ? moyenne(notes) : officialGen;
  const best = matieres.filter((m) => !isNaN(m.avg)).sort((a, b) => b.avg - a.avg)[0];
  const genClass = num(periode?.ensembleMatieres?.moyenneClasse);

  // Simulation : effet de notes fictives sur les moyennes (rien n'est envoyé à EcoleDirecte).
  const coefs = new Map(disciplines.filter((d) => d.coef).map((d) => [d.codeMatiere, d.coef!] as const));
  const sim = sims.length ? simulate(notes, sims.map((x) => simToNote(x, periode?.idPeriode ?? '')), coefs) : undefined;
  const simSubject = (code: string, avg: number) => {
    if (!sim?.subjectDelta.has(code)) return undefined;
    const d = sim.subjectDelta.get(code)!;
    return sim.newSubjects.includes(code) || isNaN(avg) ? d : avg + d;
  };
  const simGen = sim ? gen + sim.generalDelta : undefined;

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
          <p className="muted small">{isNaN(officialGen) ? 'Calculée à partir des notes' : 'Moyenne officielle de la période'}</p>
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
            {!isNaN(genClass) && (
              <div>
                <span className="fact-num">{fmtAvg(genClass)}</span>
                <span className="muted small">moyenne de la classe</span>
              </div>
            )}
          </div>
        </div>
      </section>

      <div className="notes-tools no-print">
        <button className={`btn btn-ghost btn-sm ${simOpen ? 'on' : ''}`} onClick={() => setSimOpen((v) => !v)} aria-expanded={simOpen}>
          <Icon name="calculator" size={16} /> Simuler une note
        </button>
        <button className="btn btn-ghost btn-sm" onClick={() => window.print()}>
          <Icon name="printer" size={16} /> Imprimer
        </button>
      </div>

      {simOpen && (
        <Simulator
          subjects={matieres.map((m) => ({ code: m.code, libelle: m.libelle }))}
          sims={sims}
          onChange={setSims}
          result={
            sim && (
              <div className="sim-result">
                <div className="sim-line sim-main">
                  <span>Moyenne générale</span>
                  <SimDelta from={gen} to={simGen!} />
                </div>
                {[...sim.subjectDelta.keys()].map((code) => {
                  const m = matieres.find((x) => x.code === code);
                  const label = m?.libelle ?? sims.find((x) => x.codeMatiere === code)?.libelleMatiere ?? code;
                  return (
                    <div key={code} className="sim-line">
                      <span>{label}</span>
                      <SimDelta from={m?.avg ?? NaN} to={simSubject(code, m?.avg ?? NaN)!} />
                    </div>
                  );
                })}
                <p className="muted small">Estimation : le calcul officiel de l'établissement peut différer légèrement. Rien n'est envoyé à EcoleDirecte.</p>
              </div>
            )
          }
        />
      )}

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
          const isOpen = printing || open === m.code;
          return (
            <div key={m.code} className={`card subject ${isOpen ? 'open' : ''}`}>
              <button className="subject-head" onClick={() => setOpen(isOpen ? undefined : m.code)} aria-expanded={isOpen}>
                <span className="subject-name">
                  <strong>
                    {m.libelle}
                    {m.notes.some(isNew) && <span className="new-dot" role="img" aria-label="Nouvelle note" />}
                  </strong>
                  <span className="muted small">
                    {m.notes.length} note{m.notes.length > 1 ? 's' : ''}
                    {!isNaN(m.classAvg) && (
                      <span title={m.classOfficial ? `Moyenne de la classe${!isNaN(m.min) ? ` (de ${fmtAvg(m.min)} à ${fmtAvg(m.max)})` : ''}` : 'Moyenne de la classe estimée à partir des devoirs'}>
                        {' '}· classe {m.classOfficial ? '' : '≈ '}{fmtAvg(m.classAvg)}
                      </span>
                    )}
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

function SimDelta({ from, to }: { from: number; to: number }) {
  const d = to - from;
  return (
    <span className="sim-delta">
      <span className="muted">{fmtAvg(from)}</span>
      <Icon name="right" size={14} />
      <strong className={`tier-${tier(to)} tier-text`}>{fmtAvg(to)}</strong>
      {!isNaN(d) && Math.abs(d) >= 0.005 && <span className={`delta ${d > 0 ? 'up' : 'down'}`}>{d > 0 ? '+' : '−'}{Math.abs(d).toFixed(2).replace('.', ',')}</span>}
    </span>
  );
}

/** Ajout de notes fictives : matière, note, barème, coefficient. */
function Simulator({
  subjects,
  sims,
  onChange,
  result,
}: {
  subjects: { code: string; libelle: string }[];
  sims: SimNote[];
  onChange: (s: SimNote[]) => void;
  result: React.ReactNode;
}) {
  const [code, setCode] = useState(subjects[0]?.code ?? '');
  const [valeur, setValeur] = useState('');
  const [sur, setSur] = useState('20');
  const [coef, setCoef] = useState('1');
  const v = num(valeur);
  const s = num(sur);
  const k = num(coef);
  const valid = !!code && !isNaN(v) && !isNaN(s) && s > 0 && v >= 0 && v <= s && !isNaN(k) && k > 0;

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    const subj = subjects.find((x) => x.code === code);
    onChange([...sims, { id: Date.now(), codeMatiere: code, libelleMatiere: subj?.libelle ?? code, valeur: v, sur: s, coef: k }]);
    setValeur('');
  };

  return (
    <section className="card sim-card" aria-label="Simulateur de moyenne">
      <h3 className="res-title">
        <Icon name="calculator" size={18} /> Simulateur de moyenne
      </h3>
      <form className="sim-form" onSubmit={add}>
        <label className="field">
          <span>Matière</span>
          <select value={code} onChange={(e) => setCode(e.target.value)}>
            {subjects.map((x) => (
              <option key={x.code} value={x.code}>
                {x.libelle}
              </option>
            ))}
          </select>
        </label>
        <label className="field field-sm">
          <span>Note</span>
          <input inputMode="decimal" value={valeur} onChange={(e) => setValeur(e.target.value)} placeholder="14,5" aria-invalid={!!valeur && !valid} />
        </label>
        <label className="field field-sm">
          <span>Sur</span>
          <input inputMode="decimal" value={sur} onChange={(e) => setSur(e.target.value)} />
        </label>
        <label className="field field-sm">
          <span>Coef.</span>
          <input inputMode="decimal" value={coef} onChange={(e) => setCoef(e.target.value)} />
        </label>
        <button className="btn btn-primary" disabled={!valid}>
          Ajouter
        </button>
      </form>
      {sims.length > 0 && (
        <div className="sim-chips">
          {sims.map((x) => (
            <span key={x.id} className="sim-chip">
              {x.libelleMatiere} · {String(x.valeur).replace('.', ',')}/{x.sur}
              {x.coef !== 1 ? ` · coef ${String(x.coef).replace('.', ',')}` : ''}
              <button onClick={() => onChange(sims.filter((y) => y.id !== x.id))} aria-label={`Retirer la note simulée en ${x.libelleMatiere}`}>
                ✕
              </button>
            </span>
          ))}
          <button className="btn btn-ghost btn-sm" onClick={() => onChange([])}>
            Tout effacer
          </button>
        </div>
      )}
      {result}
    </section>
  );
}
