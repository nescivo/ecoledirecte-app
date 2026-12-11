import { Suspense, lazy, useEffect, useMemo, useState, type FormEvent } from 'react';
import { EDClient, type QCM, type Student } from './api/ed';
import { demoActive, forgetDemo, loadDemo } from './api/demoFlag';
import { rememberEnabled, setRemember } from './api/offline';
import { Avatar, Icon, ToastProvider, useToast, type IconName } from './ui';
import { disableNotify, enableNotify, notifyEnabled, useNotifications } from './notify';
import { kidColor } from './hooks';
import HomeView from './views/Home';
import { Skeleton } from './ui';
import { Palette, ShortcutsHelp } from './Palette';

// Rubriques chargées à la première ouverture : l'accueil s'affiche plus vite.
const NotesView = lazy(() => import('./views/Notes'));
const EdtView = lazy(() => import('./views/EmploiDuTemps'));
const DevoirsView = lazy(() => import('./views/Devoirs'));
const MessagesView = lazy(() => import('./views/Messages'));
const VieScolaireView = lazy(() => import('./views/VieScolaire'));
const DocumentsView = lazy(() => import('./views/Documents'));
const RessourcesView = lazy(() => import('./views/Ressources'));
import { PATHS, navigate, parsePath, useLocation, type Tab } from './router';

export type { Tab };
interface TabDef {
  id: Tab;
  label: string;
  short: string;
  icon: IconName;
  /** Code du module EcoleDirecte : l'onglet est masqué si l'établissement l'a désactivé. */
  module?: string;
  /** Sur mobile, rangé dans « Plus ». */
  more?: boolean;
}
const ALL_TABS: TabDef[] = [
  { id: 'home', label: "Aujourd'hui", short: 'Accueil', icon: 'home' },
  { id: 'notes', label: 'Notes', short: 'Notes', icon: 'chart', module: 'NOTES', more: true },
  { id: 'edt', label: 'Emploi du temps', short: 'Agenda', icon: 'calendar', module: 'EDT' },
  { id: 'devoirs', label: 'Devoirs', short: 'Devoirs', icon: 'book', module: 'CAHIER_DE_TEXTES' },
  { id: 'messages', label: 'Messagerie', short: 'Messages', icon: 'mail', module: 'MESSAGERIE' },
  { id: 'vie', label: 'Vie scolaire', short: 'Vie scolaire', icon: 'flag', module: 'VIE_SCOLAIRE', more: true },
  { id: 'documents', label: 'Documents', short: 'Documents', icon: 'file', more: true },
  { id: 'ressources', label: 'Ressources', short: 'Ressources', icon: 'grid', more: true },
];
const PLUS: TabDef = { id: 'plus', label: 'Plus', short: 'Plus', icon: 'more' };

export default function App() {
  // Session reprise après un rechargement de la page (la démo est chargée à part).
  const [restored] = useState(() => (demoActive() ? undefined : EDClient.restore()));
  const [client, setClient] = useState<EDClient>(() => restored ?? new EDClient());
  const [loggedIn, setLoggedIn] = useState(!!restored);
  const [notice, setNotice] = useState('');
  const [resuming, setResuming] = useState(demoActive);
  useEffect(() => {
    if (!resuming) return;
    loadDemo().then(
      (c) => {
        setClient(c);
        setLoggedIn(true);
        setResuming(false);
      },
      () => setResuming(false),
    );
  }, [resuming]);

  const logout = (message = '') => {
    // Déconnexion volontaire : plus rien n'est gardé sur l'appareil.
    if (!message) setRemember(false);
    EDClient.forget();
    forgetDemo();
    try {
      sessionStorage.removeItem(UI_KEY);
    } catch {
      /* ignoré */
    }
    setClient(new EDClient());
    setLoggedIn(false);
    setNotice(message);
  };

  if (resuming) return null;
  if (!loggedIn)
    return (
      <Login
        client={client}
        notice={notice}
        onDone={(c) => {
          if (c) setClient(c);
          setNotice('');
          setLoggedIn(true);
        }}
      />
    );
  return (
    <ToastProvider>
      <Shell client={client} onLogout={logout} />
    </ToastProvider>
  );
}

const UI_KEY = 'ed-ui';
function loadUi(): { student?: number } {
  try {
    return JSON.parse(sessionStorage.getItem(UI_KEY) ?? '{}');
  } catch {
    return {};
  }
}

// ---------------------------------------------------------------------------
// Connexion
// ---------------------------------------------------------------------------

const LANDING_FEATURES: { icon: IconName; title: string; text: string }[] = [
  { icon: 'award', title: 'Notes et moyennes', text: 'Moyennes par matière et de classe, simulateur de note.' },
  { icon: 'calendar', title: 'Devoirs et emploi du temps', text: 'La semaine d’un coup d’œil, export vers votre agenda.' },
  { icon: 'mail', title: 'Messagerie', text: 'Recherche, pièces jointes, tous les échanges au même endroit.' },
  { icon: 'users', title: 'Plusieurs enfants', text: 'Passez de l’un à l’autre en un geste.' },
  { icon: 'cloud', title: 'Installable, même hors ligne', text: 'S’ajoute à l’écran d’accueil comme une vraie application.' },
];

function Login({ client, notice, onDone }: { client: EDClient; notice: string; onDone: (c?: EDClient) => void }) {
  const [id, setId] = useState('');
  const [pw, setPw] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [remember, setRememberBox] = useState(rememberEnabled);
  const [qcm, setQcm] = useState<QCM>();
  const [busy, setBusy] = useState<string | false>(false);
  const [error, setError] = useState('');

  async function run(label: string, fn: () => Promise<void>) {
    setBusy(label);
    setError('');
    try {
      await fn();
    } catch (e: any) {
      setError(e?.message ?? String(e));
    } finally {
      setBusy(false);
    }
  }

  const submit = (e: FormEvent) => {
    e.preventDefault();
    run('login', async () => {
      setRemember(remember);
      const r = await client.login(id.trim(), pw);
      if (r === 'ok') onDone();
      else setQcm(await client.getQCM());
    });
  };

  const demo = () =>
    run('demo', async () => {
      const c = await loadDemo();
      await c.login();
      onDone(c);
    });

  const answer = (raw: string) =>
    run(raw, async () => {
      const fa = await client.answerQCM(raw);
      const r = await client.login(id.trim(), pw, fa);
      if (r === 'ok') onDone();
      else throw new Error('La vérification a échoué. Veuillez réessayer.');
    });

  return (
    <div className="login-page">
      <div className="mesh" aria-hidden="true" />
      <header className="landing-hero">
        <div className="brand">
          <span className="brand-mark">
            <Icon name="sparkle" size={22} />
          </span>
          <span className="side-label">Mon École</span>
        </div>
        <h1>
          EcoleDirecte, <span className="accent-text">en plus clair.</span>
        </h1>
        <p className="lede">
          Notes, devoirs, emploi du temps et messages réunis dans une interface simple et rapide, sur téléphone comme
          sur ordinateur. Avec vos identifiants EcoleDirecte habituels.
        </p>
      </header>

      <section className="landing-more" aria-label="Présentation">
        <ul className="features">
          {LANDING_FEATURES.map((f) => (
            <li key={f.title}>
              <span className="feature-icon">
                <Icon name={f.icon} size={18} />
              </span>
              <span>
                <b>{f.title}</b>
                <span className="muted">{f.text}</span>
              </span>
            </li>
          ))}
        </ul>
        <h2 className="landing-h2">Comment ça marche</h2>
        <ol className="steps">
          <li>Connectez-vous avec votre identifiant et votre mot de passe EcoleDirecte.</li>
          <li>La première fois, validez le mail envoyé par EcoleDirecte.</li>
          <li>
            Sur téléphone, ajoutez l'application à l'écran d'accueil (<i>Partager → Sur l'écran d'accueil</i>).
          </li>
        </ol>
      </section>

      <main className="login-card glass">
        {!qcm ? (
          <>
            <h2 className="login-title">Connexion</h2>
            <p className="muted">Identifiants EcoleDirecte, compte élève ou parent.</p>
            <form onSubmit={submit} className="form">
              <label className="field">
                <span>Identifiant</span>
                <input value={id} onChange={(e) => setId(e.target.value)} autoComplete="username" autoCapitalize="none" required />
              </label>
              <label className="field">
                <span>Mot de passe</span>
                <span className="input-wrap">
                  <input
                    type={showPw ? 'text' : 'password'}
                    value={pw}
                    onChange={(e) => setPw(e.target.value)}
                    autoComplete="current-password"
                    required
                  />
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => setShowPw((v) => !v)}
                    aria-label={showPw ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                  >
                    <Icon name={showPw ? 'eyeOff' : 'eye'} size={18} />
                  </button>
                </span>
              </label>
              <label className="remember">
                <input type="checkbox" checked={remember} onChange={(e) => setRememberBox(e.target.checked)} />
                <span>
                  Rester connecté sur cet appareil
                  <small className="muted">La session et les dernières données sont gardées pour un accès rapide, même hors ligne. À éviter sur un ordinateur partagé.</small>
                </span>
              </label>
              <button className="btn btn-primary btn-lg" disabled={!!busy}>
                {busy === 'login' ? <span className="spinner" /> : 'Se connecter'}
              </button>
            </form>
            <div className="divider">
              <span>ou</span>
            </div>
            <button type="button" className="btn btn-ghost btn-lg" onClick={demo} disabled={!!busy}>
              {busy === 'demo' ? <span className="spinner" /> : <><Icon name="sparkle" size={18} /> Essayer avec un compte démo</>}
            </button>
          </>
        ) : (
          <>
            <div className="step">
              <Icon name="shield" size={18} /> Vérification · étape 2/2
            </div>
            <h2 className="login-title">Question de sécurité</h2>
            <p className="muted">EcoleDirecte demande une vérification d'identité lors d'une première connexion depuis cet appareil.</p>
            <p className="qcm-question">{qcm.question}</p>
            <div className="qcm-grid">
              {qcm.propositions.map((p) => (
                <button key={p.raw} disabled={!!busy} onClick={() => answer(p.raw)} className={`chip ${busy === p.raw ? 'is-loading' : ''}`}>
                  {busy === p.raw ? <span className="spinner" /> : p.label}
                </button>
              ))}
            </div>
          </>
        )}

        {notice && !error && (
          <div className="notice-box" role="status">
            <Icon name="clock" />
            <span>{notice}</span>
          </div>
        )}
        {error && (
          <div className="error-box" role="alert">
            <Icon name="alert" />
            <span>{error}</span>
          </div>
        )}
        <ul className="trust" aria-label="À savoir">
          <li>
            <Icon name="mail" size={16} />
            <span>
              <b>Première connexion :</b> EcoleDirecte vous envoie un mail pour autoriser l'accès. Il est authentique,
              validez-le.
            </span>
          </li>
          <li>
            <Icon name="lock" size={16} />
            <span>
              <b>Aucune donnée gardée chez nous.</b> Tout est lu en direct sur les serveurs d'EcoleDirecte, puis affiché
              autrement. Votre mot de passe n'est jamais enregistré.
            </span>
          </li>
          <li>
            <Icon name="shield" size={16} />
            <span>
              <b>Application indépendante,</b> sans lien avec EcoleDirecte.
            </span>
          </li>
        </ul>
      </main>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Coque de l'application
// ---------------------------------------------------------------------------

function Shell({ client, onLogout }: { client: EDClient; onLogout: (message?: string) => void }) {
  const students = useMemo(() => client.students(), [client]);
  const [ui] = useState(loadUi);
  const [student, setStudent] = useState<Student | undefined>(() => students.find((s) => s.id === ui.student) ?? students[0]);
  // Onglets proposés par l'établissement pour l'élève affiché.
  const TABS = ALL_TABS.filter((t) => !t.module || client.moduleEnabled(t.module, student?.id));
  const mobileTabs = [...TABS.filter((t) => !t.more), PLUS];
  const moreTabs = TABS.filter((t) => t.more);

  // La page affichée vient de l'adresse (bouton Retour, liens partageables).
  const loc = useLocation();
  const route = parsePath(loc.path);
  const tab: Tab = route.tab === 'plus' || TABS.some((t) => t.id === route.tab) ? route.tab : 'home';
  const setTab = (t: Tab) => navigate(PATHS[t]);
  useEffect(() => {
    if (!route.known || tab !== route.tab) navigate(PATHS[tab], { replace: true });
  }, [route.known, route.tab, tab]);

  // Enfant retenu pour le rechargement de la page.
  useEffect(() => {
    try {
      sessionStorage.setItem(UI_KEY, JSON.stringify({ student: student?.id }));
    } catch {
      /* ignoré */
    }
  }, [student]);

  // Session expirée côté EcoleDirecte : retour à l'écran de connexion avec un message.
  useEffect(() => {
    client.onExpired = () => onLogout('La session EcoleDirecte a expiré. Veuillez vous reconnecter.');
    return () => {
      client.onExpired = undefined;
    };
  }, [client, onLogout]);
  const [refreshKey, setRefreshKey] = useState(0);
  // Bandeau « hors ligne » quand les données viennent de l'appareil.
  const [offlineSince, setOfflineSince] = useState<number>();
  useEffect(() => {
    client.onOffline = (t) => setOfflineSince((cur) => (cur ? Math.min(cur, t) : t));
    const back = () => {
      if (offlineSince === undefined) return;
      setOfflineSince(undefined);
      client.clearCache();
      setRefreshKey((k) => k + 1);
    };
    window.addEventListener('online', back);
    return () => {
      client.onOffline = undefined;
      window.removeEventListener('online', back);
    };
  }, [client, offlineSince]);
  const a = client.account!;
  const current = TABS.find((t) => t.id === tab) ?? (tab === 'plus' ? PLUS : TABS[0]);
  useEffect(() => {
    document.title = `${current.label} · Mon École`;
  }, [current.label]);

  const refresh = () => {
    client.clearCache();
    setRefreshKey((k) => k + 1);
  };

  // Recherche globale (⌘K / Ctrl+K), aide (?) et raccourcis « G puis lettre ».
  const [palette, setPalette] = useState(false);
  const [help, setHelp] = useState(false);
  useEffect(() => {
    let g = 0;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      const typing = ['INPUT', 'TEXTAREA', 'SELECT'].includes(el?.tagName) || el?.isContentEditable;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPalette((v) => !v);
        return;
      }
      if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === '?') {
        e.preventDefault();
        setHelp(true);
        return;
      }
      if (e.key.toLowerCase() === 'g') {
        g = Date.now();
        return;
      }
      if (Date.now() - g < 1200) {
        const target = ({ a: 'home', n: 'notes', e: 'edt', d: 'devoirs', m: 'messages', v: 'vie' } as Record<string, Tab>)[e.key.toLowerCase()];
        g = 0;
        if (target && TABS.some((t) => t.id === target)) {
          e.preventDefault();
          setTab(target);
        }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [TABS.length]);

  // Notifications (nouveaux messages, notes, devoirs), sans serveur.
  const toast = useToast();
  const [notify, setNotify] = useState(notifyEnabled);
  useNotifications(client, notify, (al) => toast({ text: `${al.title} · ${al.body}`, action: { label: 'Voir', run: () => navigate(al.url) } }));
  const toggleNotify = async () => {
    if (notify) {
      disableNotify();
      setNotify(false);
      toast({ text: 'Notifications désactivées' });
      return;
    }
    const problem = await enableNotify();
    if (problem) toast({ text: problem, tone: 'error' });
    else {
      setNotify(true);
      toast({ text: 'Notifications activées : nouveaux messages, notes et devoirs, tant que le site est ouvert.', tone: 'ok' });
    }
  };

  const content = !student && tab !== 'messages' && tab !== 'plus' ? (
    <p className="muted">Aucun élève rattaché à ce compte.</p>
  ) : tab === 'home' ? (
    <HomeView client={client} eleve={student!} go={setTab} />
  ) : tab === 'notes' ? (
    <NotesView client={client} eleve={student!} />
  ) : tab === 'edt' ? (
    <EdtView client={client} eleve={student!} />
  ) : tab === 'devoirs' ? (
    <DevoirsView client={client} eleve={student!} seances={route.rest[0] === 'seances'} />
  ) : tab === 'vie' ? (
    <VieScolaireView client={client} eleve={student!} />
  ) : tab === 'documents' ? (
    <DocumentsView client={client} eleve={student!} />
  ) : tab === 'ressources' ? (
    <RessourcesView client={client} eleve={student!} />
  ) : tab === 'plus' ? (
    <PlusView tabs={moreTabs} go={setTab} client={client} onLogout={() => onLogout()} notify={notify} onToggleNotify={toggleNotify} />
  ) : (
    <MessagesView client={client} open={route.rest.length >= 2 ? { box: route.rest[0], id: route.rest[1] } : undefined} />
  );

  return (
    <div className={`shell ${tab === 'messages' ? 'mail-mode' : ''}`}>
      {/* Barre latérale (ordinateur) */}
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark">
            <Icon name="sparkle" size={20} />
          </span>
          <span className="side-label">Mon École</span>
        </div>
        <nav className="side-nav" aria-label="Navigation principale">
          {TABS.map((t) => (
            <button key={t.id} className={`side-item ${tab === t.id ? 'active' : ''}`} onClick={() => setTab(t.id)} aria-current={tab === t.id ? 'page' : undefined} title={t.label}>
              <Icon name={t.icon} />
              <span className="side-label">{t.label}</span>
            </button>
          ))}
        </nav>
        <div className="side-footer">
          <div className="account">
            <Avatar name={`${a.prenom} ${a.nom}`} size={36} />
            <div className="side-label">
              <strong>
                {a.prenom} {a.nom}
              </strong>
              <div className="muted small">{client.isParent ? 'Compte parent' : 'Compte élève'}</div>
            </div>
          </div>
          <button className="side-item" onClick={() => onLogout()} title="Déconnexion">
            <Icon name="logout" />
            <span className="side-label">Déconnexion</span>
          </button>
        </div>
      </aside>

      <div className={`main-col ${tab === 'messages' ? 'full' : ''}`}>
        <header className={`topbar glass ${tab === 'messages' ? 'has-search' : ''}`}>
          <div className="topbar-title">
            <h1>
              {current.label}
              {client.isDemo && <span className="demo-badge">Démo</span>}
            </h1>
            {a.nomEtablissement && <span className="muted small">{a.nomEtablissement}</span>}
          </div>
          {students.length > 0 && tab !== 'messages' && tab !== 'plus' && (
            <div className={`seg kids ${students.length === 1 ? 'single' : ''}`} role="tablist" aria-label={students.length > 1 ? "Choisir l'enfant" : 'Élève'}>
              {students.map((s) => (
                <button
                  key={s.id}
                  role="tab"
                  aria-selected={s.id === student?.id}
                  className={s.id === student?.id ? 'on' : ''}
                  onClick={() => setStudent(s)}
                  style={{ ['--kid' as string]: kidColor(client, s.id) }}
                >
                  <Avatar name={`${s.prenom} ${s.nom}`} size={24} color={kidColor(client, s.id)} />
                  <span>{s.prenom}</span>
                  {s.classe && <span className="kid-class">{s.classe}</span>}
                </button>
              ))}
            </div>
          )}
          {tab === 'messages' && <div id="topbar-search" className="topbar-search" />}
          <div className="topbar-actions">
            <button className="icon-btn" onClick={() => setPalette(true)} aria-label="Recherche globale" title="Rechercher (⌘K)">
              <Icon name="search" />
            </button>
            {!client.isDemo && (
              <button className="icon-btn hide-sm" onClick={toggleNotify} aria-pressed={notify} aria-label={notify ? 'Désactiver les notifications' : 'Activer les notifications'} title={notify ? 'Notifications activées' : 'Activer les notifications'}>
                <Icon name={notify ? 'bell' : 'bellOff'} />
              </button>
            )}
            <button className="icon-btn" onClick={refresh} aria-label="Actualiser" title="Actualiser">
              <Icon name="refresh" />
            </button>
          </div>
        </header>

        {offlineSince !== undefined && (
          <div className="offline-bar" role="status">
            <Icon name="cloud" size={16} />
            <span>
              Hors ligne · données du{' '}
              {new Date(offlineSince).toLocaleString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}
            </span>
            <button className="btn btn-ghost btn-sm" onClick={() => { setOfflineSince(undefined); refresh(); }}>
              Réessayer
            </button>
          </div>
        )}
        <main className={`content ${tab === 'messages' ? 'content-mail' : ''}`} key={`${tab}-${student?.id}-${refreshKey}`}>
          <Suspense
            fallback={
              <div className="stack">
                <Skeleton rows={3} />
              </div>
            }
          >
            {content}
          </Suspense>
        </main>
      </div>

      {palette && <Palette client={client} student={student} tabs={TABS} onClose={() => setPalette(false)} />}
      {help && <ShortcutsHelp onClose={() => setHelp(false)} />}

      {/* Barre d'onglets (mobile) */}
      <nav className="tabbar glass" aria-label="Navigation principale">
        {mobileTabs.map((t) => {
          const on = tab === t.id || (t.id === 'plus' && moreTabs.some((m) => m.id === tab));
          return (
          <button key={t.id} className={on ? 'active' : ''} onClick={() => setTab(t.id)} aria-current={on ? 'page' : undefined}>
            <Icon name={t.icon} size={22} />
            <span>{t.short}</span>
          </button>
          );
        })}
      </nav>
    </div>
  );
}

/** « Plus » (mobile) : les rubriques qui ne tiennent pas dans la barre d'onglets. */
function PlusView({
  tabs,
  go,
  client,
  onLogout,
  notify,
  onToggleNotify,
}: {
  tabs: TabDef[];
  go: (t: Tab) => void;
  client: EDClient;
  onLogout: () => void;
  notify: boolean;
  onToggleNotify: () => void;
}) {
  const a = client.account!;
  return (
    <div className="stack">
      <div className="card list-card">
        {tabs.map((t) => (
          <button key={t.id} className="list-row link-row" onClick={() => go(t.id)}>
            <span className="row-icon k-info">
              <Icon name={t.icon} size={18} />
            </span>
            <div className="row-body">
              <strong>{t.label}</strong>
            </div>
            <Icon name="right" size={18} className="row-end" />
          </button>
        ))}
      </div>
      <div className="card list-card">
        <div className="list-row">
          <Avatar name={`${a.prenom} ${a.nom}`} size={36} />
          <div className="row-body">
            <strong>
              {a.prenom} {a.nom}
            </strong>
            <span className="muted small">{client.isParent ? 'Compte parent' : 'Compte élève'}{a.nomEtablissement ? ` · ${a.nomEtablissement}` : ''}</span>
          </div>
        </div>
        {!client.isDemo && (
          <button className="list-row link-row" onClick={onToggleNotify} role="switch" aria-checked={notify}>
            <span className="row-icon k-info">
              <Icon name={notify ? 'bell' : 'bellOff'} size={18} />
            </span>
            <div className="row-body">
              <strong>Notifications</strong>
              <span className="muted small">{notify ? 'Activées : nouveaux messages, notes et devoirs' : 'Désactivées'}</span>
            </div>
          </button>
        )}
        <button className="list-row link-row danger" onClick={onLogout}>
          <span className="row-icon">
            <Icon name="logout" size={18} />
          </span>
          <div className="row-body">
            <strong>Déconnexion</strong>
          </div>
        </button>
      </div>
    </div>
  );
}
