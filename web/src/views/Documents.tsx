import { useState } from 'react';
import { schoolYear, type DocumentsData, type EDClient, type EDDocument, type Student } from '../api/ed';
import { FileRow, useLoad } from '../util';
import { Empty, ErrorBox, Skeleton, shortDate } from '../ui';

type Cat = keyof DocumentsData;
const CATS: { id: Cat; label: string }[] = [
  { id: 'notes', label: 'Bulletins' },
  { id: 'viescolaire', label: 'Vie scolaire' },
  { id: 'administratifs', label: 'Administratifs' },
  { id: 'factures', label: 'Factures' },
  { id: 'inscriptions', label: 'Inscriptions' },
];

function years(n = 3) {
  const [y] = schoolYear().split('-').map(Number);
  return Array.from({ length: n }, (_, i) => `${y - i}-${y - i + 1}`);
}

export default function DocumentsView({ client, eleve }: { client: EDClient; eleve: Student }) {
  const [year, setYear] = useState(schoolYear());
  const archive = year === schoolYear() ? '' : year;
  const { data, error, loading } = useLoad(() => client.documents(archive), [client, archive]);
  const [cat, setCat] = useState<Cat | undefined>();

  // Compte parent : documents de l'enfant choisi + documents de la famille (sans élève associé).
  const mine = (d: EDDocument) => !client.isParent || !d.idEleve || d.idEleve === eleve.id;
  const lists = data ? (Object.fromEntries(CATS.map((c) => [c.id, (data[c.id] ?? []).filter(mine).sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''))])) as Record<Cat, EDDocument[]>) : undefined;
  const available = lists ? CATS.filter((c) => lists[c.id].length) : [];
  const active = cat && available.some((c) => c.id === cat) ? cat : available[0]?.id;

  return (
    <div className="stack">
      <div className="section-head">
        <div className="seg seg-sm" role="tablist" aria-label="Année scolaire">
          {years().map((y) => (
            <button key={y} role="tab" aria-selected={y === year} className={y === year ? 'on' : ''} onClick={() => setYear(y)}>
              {y.replace('-', ' – ')}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <Skeleton rows={5} />
      ) : error ? (
        <ErrorBox message={error} />
      ) : !available.length ? (
        <Empty icon="file" title="Aucun document" text={`Aucun document disponible pour ${year.replace('-', ' – ')}.`} />
      ) : (
        <>
          <div className="list-tabs" role="tablist">
            {available.map((c) => (
              <button key={c.id} role="tab" aria-selected={active === c.id} className={active === c.id ? 'on' : ''} onClick={() => setCat(c.id)}>
                {c.label} <span className="muted">({lists![c.id].length})</span>
              </button>
            ))}
          </div>
          <div className="card list-card">
            {lists![active!].map((d) => (
              <FileRow
                key={d.id}
                client={client}
                file={{ id: d.id, name: d.libelle, archive: archive || undefined }}
                meta={
                  <>
                    {d.date ? `Publié le ${shortDate(d.date.slice(0, 10))}` : 'Document'}
                    {client.isParent && !d.idEleve ? ' · Famille' : ''}
                    {d.signatureDemandee ? ' · Signature demandée' : ''}
                  </>
                }
              />
            ))}
          </div>
          <p className="muted small center">Les fichiers sont téléchargés directement depuis EcoleDirecte.</p>
        </>
      )}
    </div>
  );
}
