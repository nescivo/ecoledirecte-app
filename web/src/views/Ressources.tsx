import { type ReactNode } from 'react';
import { navigate, pathOf, useLocation } from '../router';
import type { CloudNode, EDClient, Student } from '../api/ed';
import { FileRow, fileSize, useLoad } from '../util';
import { Empty, Icon, Skeleton, shortDate, type IconName } from '../ui';

/**
 * Ressources : menus de la cantine, formulaires, manuels numériques, espaces de travail, cloud.
 * Chaque bloc se charge seul ; un bloc que l'établissement ne propose pas (erreur) est masqué.
 */
export default function RessourcesView({ client, eleve }: { client: EDClient; eleve: Student }) {
  const menus = useLoad(() => client.menus(), [client]);
  const forms = useLoad(() => client.formulaires(eleve.id), [client, eleve.id]);
  const manuels = useLoad(() => client.manuels(eleve.id), [client, eleve.id]);
  const espaces = useLoad(() => client.espacesTravail(eleve.id), [client, eleve.id]);
  const cloudOn = client.moduleEnabled('CLOUD', eleve.id);

  const blocks = [menus, forms, manuels, espaces];
  const allFailed = blocks.every((b) => !b.loading && (b.error || !(b.data as unknown[] | undefined)?.length)) && !cloudOn;

  if (allFailed) return <Empty icon="grid" title="Aucune ressource" text="L’établissement ne propose pas de ressource en ligne pour ce compte." />;

  return (
    <div className="res-grid">
      <Block title="Menus de la cantine" icon="utensils" state={menus} empty="Aucun menu publié.">
        {(list) => (
          <div className="list-card">
            {list.flatMap((w) =>
              w.docs.map((d) => (
                <FileRow key={d.id} client={client} icon="utensils" file={{ id: d.id, kind: 'FICHIER_MENU_RESTAURATION', name: d.libelle }} meta={`Semaine ${w.semaine}`} />
              )),
            )}
          </div>
        )}
      </Block>

      <Block title="Formulaires" icon="clipboard" state={forms} empty="Aucun formulaire en cours.">
        {(list) => (
          <div className="list-card">
            {list.map((f) => (
              <div key={f.id} className="list-row">
                <span className={`row-icon ${f.fini ? 'k-encouragement' : 'k-retard'}`}>
                  <Icon name={f.fini ? 'check' : 'clipboard'} size={18} />
                </span>
                <div className="row-body">
                  <div className="row-top">
                    <strong>{f.titre}</strong>
                    {f.fini ? <span className="pill pill-live">Complété</span> : <span className="pill pill-warn">À compléter</span>}
                  </div>
                  {f.intro && <span className="small clamp-2">{f.intro.replace(/<[^>]+>/g, ' ')}</span>}
                  <span className="muted small">
                    {f.questions} question{f.questions > 1 ? 's' : ''}
                    {f.fini ? ` · complété le ${shortDate(f.fini.slice(0, 10))}` : ' · à compléter sur EcoleDirecte'}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </Block>

      <Block title="Manuels numériques" icon="book" state={manuels} empty="Aucun manuel numérique.">
        {(list) => (
          <div className="list-card">
            {list.map((m) => (
              <a key={m.libelle + m.url} className="list-row link-row" href={m.url} target="_blank" rel="noopener noreferrer">
                {m.urlCouverture ? <img className="cover" src={m.urlCouverture} alt="" loading="lazy" /> : <span className="row-icon k-info"><Icon name="book" size={18} /></span>}
                <div className="row-body">
                  <strong>{m.libelle}</strong>
                  <span className="muted small">{[m.editeur, ...(m.disciplines ?? [])].filter(Boolean).join(' · ')}</span>
                </div>
                <Icon name="link" size={18} className="row-end" />
              </a>
            ))}
          </div>
        )}
      </Block>

      <Block title="Espaces de travail" icon="users" state={espaces} empty="Aucun espace de travail.">
        {(list) => (
          <div className="list-card">
            {list.map((w) => (
              <div key={w.id} className="list-row">
                <span className="row-icon k-info">
                  <Icon name="users" size={18} />
                </span>
                <div className="row-body">
                  <div className="row-top">
                    <strong>{w.titre}</strong>
                    {w.estMembre && <span className="pill pill-info">Membre</span>}
                  </div>
                  {w.resume && <span className="small clamp-2">{w.resume.replace(/<[^>]+>/g, ' ')}</span>}
                  <span className="muted small">{[w.creePar && `Créé par ${w.creePar}`, w.nbMembres ? `${w.nbMembres} membre${w.nbMembres > 1 ? 's' : ''}` : ''].filter(Boolean).join(' · ')}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </Block>

      {cloudOn && <Cloud client={client} eleve={eleve} />}
    </div>
  );
}

function Block<T>({ title, icon, state, empty, children }: { title: string; icon: IconName; state: { data?: T[]; loading: boolean; error?: string }; empty: string; children: (list: T[]) => ReactNode }) {
  if (state.error) return null; // non proposé par l'établissement
  return (
    <section className="card res-card">
      <h3 className="res-title">
        <Icon name={icon} size={18} /> {title}
      </h3>
      {state.loading ? <Skeleton rows={2} card={false} /> : !state.data?.length ? <p className="muted small">{empty}</p> : children(state.data)}
    </section>
  );
}

/** Cloud de l'élève, en lecture seule : navigation dans les dossiers et téléchargement. */
function Cloud({ client, eleve }: { client: EDClient; eleve: Student }) {
  // Dossier ouvert gardé dans l'historique : le bouton Retour remonte d'un dossier.
  const loc = useLocation();
  const path = (Array.isArray(loc.state?.cloud) ? loc.state!.cloud : []) as Pick<CloudNode, 'id' | 'libelle'>[];
  const setPath = (p: Pick<CloudNode, 'id' | 'libelle'>[]) =>
    navigate(pathOf('ressources'), { state: p.length ? { cloud: p.map(({ id, libelle }) => ({ id, libelle })) } : undefined, keepScroll: true });
  const folder = path[path.length - 1];
  const state = useLoad(() => client.cloud(eleve.id, folder?.id), [client, eleve.id, folder?.id]);
  if (state.error) return null;
  const items = [...(state.data?.children ?? [])].sort((a, b) => (a.type === b.type ? a.libelle.localeCompare(b.libelle) : a.type === 'folder' ? -1 : 1));

  return (
    <section className="card res-card res-wide">
      <h3 className="res-title">
        <Icon name="cloud" size={18} /> Cloud
      </h3>
      <nav className="crumbs" aria-label="Dossier">
        <button onClick={() => setPath([])} className={!path.length ? 'on' : ''}>
          Racine
        </button>
        {path.map((n, i) => (
          <span key={n.id}>
            <Icon name="right" size={14} />
            <button onClick={() => setPath(path.slice(0, i + 1))} className={i === path.length - 1 ? 'on' : ''}>
              {n.libelle}
            </button>
          </span>
        ))}
      </nav>
      {state.loading ? (
        <Skeleton rows={2} card={false} />
      ) : !items.length ? (
        <p className="muted small">Ce dossier est vide.</p>
      ) : (
        <div className="list-card">
          {items.map((n) =>
            n.type === 'folder' ? (
              <button key={n.id} className="list-row link-row" onClick={() => setPath([...path, n])}>
                <span className="row-icon k-info">
                  <Icon name="folder" size={18} />
                </span>
                <div className="row-body">
                  <strong>{n.libelle}</strong>
                  {n.date && <span className="muted small">Modifié le {shortDate(n.date.slice(0, 10))}</span>}
                </div>
                <Icon name="right" size={18} className="row-end" />
              </button>
            ) : (
              <FileRow key={n.id} client={client} file={{ id: n.id, kind: 'CLOUD', name: n.libelle }} meta={[n.date && shortDate(n.date.slice(0, 10)), fileSize(n.taille)].filter(Boolean).join(' · ')} />
            ),
          )}
        </div>
      )}
    </section>
  );
}
