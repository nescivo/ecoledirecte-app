import { useEffect, useMemo, useState } from 'react';
import type { EDClient, Note, Student } from '../api/ed';
import { Status, frDate, useLoad } from '../util';

const num = (s?: string) => (s ? parseFloat(s.replace(',', '.')) : NaN);

/** Moyenne pondérée ramenée sur 20, en ignorant les notes non significatives ou non numériques. */
function moyenne(notes: Note[]): number | undefined {
  let total = 0;
  let coefs = 0;
  for (const n of notes) {
    const v = num(n.valeur);
    const sur = num(n.noteSur) || 20;
    const c = num(n.coef) || 1;
    if (n.nonSignificatif || isNaN(v)) continue;
    total += (v / sur) * 20 * c;
    coefs += c;
  }
  return coefs ? total / coefs : undefined;
}

const fmt = (n?: number) => (n === undefined || isNaN(n) ? '–' : n.toFixed(2).replace('.', ','));

export default function NotesView({ client, eleve }: { client: EDClient; eleve: Student }) {
  const { data, error, loading } = useLoad(() => client.notes(eleve.id), [eleve.id]);
  const periodes = useMemo(() => (data?.periodes ?? []).filter((p) => !p.annuel), [data]);
  const [periodeId, setPeriodeId] = useState<string>();

  useEffect(() => {
    if (!periodes.length) return;
    // Par défaut : la première période non clôturée, sinon la dernière.
    setPeriodeId((periodes.find((p) => !p.cloture) ?? periodes[periodes.length - 1]).idPeriode);
  }, [periodes]);

  if (loading || error) return <Status loading={loading} error={error} />;
  const periode = periodes.find((p) => p.idPeriode === periodeId);
  const notes = (data?.notes ?? []).filter((n) => !periodeId || n.codePeriode === periodeId);

  const parMatiere = new Map<string, { libelle: string; notes: Note[] }>();
  for (const n of notes) {
    const m = parMatiere.get(n.codeMatiere) ?? { libelle: n.libelleMatiere, notes: [] };
    m.notes.push(n);
    parMatiere.set(n.codeMatiere, m);
  }
  const moyOfficielle = new Map(
    (periode?.ensembleMatieres?.disciplines ?? []).map((d) => [d.codeMatiere, num(d.moyenne)] as const),
  );
  const generale = num(periode?.ensembleMatieres?.moyenneGenerale);

  return (
    <section>
      <div className="row wrap">
        {periodes.map((p) => (
          <button key={p.idPeriode} className={p.idPeriode === periodeId ? 'pill active' : 'pill'} onClick={() => setPeriodeId(p.idPeriode)}>
            {p.periode}
          </button>
        ))}
      </div>
      <p>
        Moyenne générale : <strong>{fmt(isNaN(generale) ? moyenne(notes) : generale)}</strong>
        {isNaN(generale) && <span className="muted small"> (calculée)</span>}
      </p>
      {parMatiere.size === 0 && <p className="muted">Aucune note pour cette période.</p>}
      {[...parMatiere.entries()]
        .sort((a, b) => a[1].libelle.localeCompare(b[1].libelle))
        .map(([code, m]) => {
          const off = moyOfficielle.get(code);
          return (
            <div key={code} className="card">
              <div className="row between">
                <strong>{m.libelle}</strong>
                <span className="badge">{fmt(off !== undefined && !isNaN(off) ? off : moyenne(m.notes))}</span>
              </div>
              <ul className="notes">
                {m.notes
                  .slice()
                  .sort((a, b) => b.date.localeCompare(a.date))
                  .map((n) => (
                    <li key={n.id} className={n.nonSignificatif ? 'muted' : ''}>
                      <span className="note">
                        {n.valeur}
                        <small>/{n.noteSur}</small>
                      </span>
                      <span className="grow">
                        {n.devoir || 'Évaluation'}
                        <span className="muted small">
                          {' '}
                          · {frDate(n.date, { day: 'numeric', month: 'short' })}
                          {n.coef && n.coef !== '1' ? ` · coef ${n.coef}` : ''}
                          {n.moyenneClasse ? ` · classe ${n.moyenneClasse}` : ''}
                        </span>
                      </span>
                    </li>
                  ))}
              </ul>
            </div>
          );
        })}
    </section>
  );
}
