import { useState } from 'react';
import type { EDClient, Student, VieScolaireEvent } from '../api/ed';
import { SafeHtml, useLoad } from '../util';
import { Empty, ErrorBox, Icon, Skeleton, parseDate, shortDate, type IconName } from '../ui';

type Kind = 'absence' | 'retard' | 'sanction' | 'encouragement';
type Filter = 'all' | Kind;

const KINDS: { id: Kind; label: string; plural: string; icon: IconName }[] = [
  { id: 'absence', label: 'Absence', plural: 'Absences', icon: 'user' },
  { id: 'retard', label: 'Retard', plural: 'Retards', icon: 'clock' },
  { id: 'sanction', label: 'Sanction', plural: 'Sanctions', icon: 'alert' },
  { id: 'encouragement', label: 'Encouragement', plural: 'Encouragements', icon: 'award' },
];

function kindOf(e: VieScolaireEvent, fromAbsences: boolean): Kind {
  const t = (e.typeElement ?? '').toLowerCase();
  if (t.includes('retard')) return 'retard';
  if (t.includes('encourag')) return 'encouragement';
  if (fromAbsences || t.includes('absence')) return 'absence';
  return 'sanction';
}

const monthLabel = (d: string) => parseDate(d.slice(0, 10)).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
const clean = (s?: string) => (s ?? '').replace(/<br\s*\/?>/gi, ' · ').replace(/<[^>]+>/g, '').trim();

interface Item extends VieScolaireEvent {
  kind: Kind;
}

export default function VieScolaireView({ client, eleve }: { client: EDClient; eleve: Student }) {
  const { data, error, loading } = useLoad(() => client.vieScolaire(eleve.id), [client, eleve.id]);
  const carnet = useLoad(() => client.carnet(eleve.id).catch(() => []), [client, eleve.id]);
  const [filter, setFilter] = useState<Filter>('all');

  if (loading)
    return (
      <div className="stack">
        <Skeleton rows={2} />
        <Skeleton rows={5} />
      </div>
    );
  if (error) return <ErrorBox message={error} />;

  const p = data!.parametrage;
  const items: Item[] = [
    ...data!.absencesRetards.map((e) => ({ ...e, kind: kindOf(e, true) })),
    ...data!.sanctionsEncouragements.map((e) => ({ ...e, kind: kindOf(e, false) })),
  ]
    .filter((e) => (e.kind === 'sanction' ? p.sanctionsVisible !== false : e.kind === 'encouragement' ? p.encouragementsVisible !== false : true))
    .sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''));

  const count = (k: Kind) => items.filter((e) => e.kind === k).length;
  const toJustify = items.filter((e) => (e.kind === 'absence' || e.kind === 'retard') && !e.justifie).length;
  const visibleKinds = KINDS.filter((k) => (k.id === 'sanction' ? p.sanctionsVisible !== false : k.id === 'encouragement' ? p.encouragementsVisible !== false : true));
  const shown = items.filter((e) => filter === 'all' || e.kind === filter);

  const groups: [string, Item[]][] = [];
  for (const e of shown) {
    const m = monthLabel(e.date);
    const last = groups[groups.length - 1];
    if (last && last[0] === m) last[1].push(e);
    else groups.push([m, [e]]);
  }

  return (
    <div className="stack">
      <section className="stat-grid">
        {visibleKinds.map((k) => (
          <button key={k.id} className={`card stat-card k-${k.id} ${filter === k.id ? 'on' : ''}`} onClick={() => setFilter(filter === k.id ? 'all' : k.id)} aria-pressed={filter === k.id}>
            <span className="stat-icon">
              <Icon name={k.icon} size={18} />
            </span>
            <span className="fact-num big">{count(k.id)}</span>
            <span className="muted small">{count(k.id) > 1 ? k.plural : k.label}</span>
          </button>
        ))}
      </section>

      {toJustify > 0 && (
        <div className="notice notice-warn">
          <Icon name="alert" size={18} />
          <span>
            {toJustify} absence{toJustify > 1 ? 's ou retards' : ' ou retard'} à justifier.
            {p.justificationEnLigne ? ' La justification se fait sur EcoleDirecte.' : ' Contacter la vie scolaire pour la justification.'}
          </span>
        </div>
      )}

      <div className="section-head">
        <h3>Historique</h3>
        <div className="seg seg-sm">
          <button className={filter === 'all' ? 'on' : ''} onClick={() => setFilter('all')}>
            Tout
          </button>
          {visibleKinds.map((k) => (
            <button key={k.id} className={filter === k.id ? 'on' : ''} onClick={() => setFilter(k.id)}>
              {k.plural}
            </button>
          ))}
        </div>
      </div>

      {!shown.length && (
        <Empty
          icon="shield"
          title={{ all: 'Aucun événement', absence: 'Aucune absence', retard: 'Aucun retard', sanction: 'Aucune sanction', encouragement: 'Aucun encouragement' }[filter]}
          text="Rien n’a été signalé pour cette année scolaire."
        />
      )}

      {groups.map(([month, list]) => (
        <section key={month} className="day-group">
          <h4 className="day-title">
            <span className="capitalize">{month}</span>
            <span className="muted small">{list.length}</span>
          </h4>
          <div className="card list-card">
            {list.map((e) => (
              <EventRow key={`${e.kind}-${e.id}`} e={e} />
            ))}
          </div>
        </section>
      ))}

      {!!carnet.data?.length && (
        <>
          <div className="section-head">
            <h3>Carnet de correspondance</h3>
          </div>
          <div className="card list-card">
            {carnet.data.map((c) => (
              <div key={c.id} className="list-row">
                <span className="row-icon k-info">
                  <Icon name="clipboard" size={18} />
                </span>
                <div className="row-body">
                  <div className="row-top">
                    <strong>{c.titre}</strong>
                    {c.date && <span className="muted small">{shortDate(c.date.slice(0, 10))}</span>}
                  </div>
                  {c.html && <SafeHtml html={c.html} />}
                  {c.auteur && <span className="muted small">{c.auteur}</span>}
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function EventRow({ e }: { e: Item }) {
  const k = KINDS.find((x) => x.id === e.kind)!;
  const isAbs = e.kind === 'absence' || e.kind === 'retard';
  const when = clean(e.displayDate) || shortDate(e.date.slice(0, 10));
  const details = [e.motif && `Motif : ${clean(e.motif)}`, e.par && `Par ${clean(e.par)}`].filter(Boolean).join(' · ');
  return (
    <div className="list-row">
      <span className={`row-icon k-${e.kind}`}>
        <Icon name={k.icon} size={18} />
      </span>
      <div className="row-body">
        <div className="row-top">
          <strong>{clean(e.libelle) || (e.kind === 'sanction' ? clean(e.typeElement) : k.label)}</strong>
          {isAbs && (e.justifie ? <span className="pill pill-live">Justifié{e.kind === 'absence' ? 'e' : ''}</span> : <span className="pill pill-warn">À justifier</span>)}
        </div>
        <span className="muted small">
          {e.kind === 'sanction' && e.typeElement && clean(e.libelle) ? `${clean(e.typeElement)} · ` : ''}
          {when}
        </span>
        {details && <span className="small">{details}</span>}
        {e.aFaire && <span className="small">À faire : {clean(e.aFaire)}</span>}
        {e.dateDeroulement && <span className="muted small">Déroulement : {clean(e.dateDeroulement)}</span>}
        {e.commentaire && <span className="muted small">{clean(e.commentaire)}</span>}
      </div>
    </div>
  );
}
