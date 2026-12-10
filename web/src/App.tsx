import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { EDClient, type QCM, type Student } from './api/ed';
import { DemoClient } from './api/demo';
import { Avatar, Icon, ToastProvider, type IconName } from './ui';
import { kidColor } from './hooks';
import HomeView from './views/Home';
import NotesView from './views/Notes';
import EdtView from './views/EmploiDuTemps';
import DevoirsView from './views/Devoirs';
import MessagesView from './views/Messages';

export type Tab = 'home' | 'notes' | 'edt' | 'devoirs' | 'messages';
const TABS: { id: Tab; label: string; short: string; icon: IconName }[] = [
  { id: 'home', label: "Aujourd'hui", short: 'Accueil', icon: 'home' },
  { id: 'notes', label: 'Notes', short: 'Notes', icon: 'chart' },
  { id: 'edt', label: 'Emploi du temps', short: 'Agenda', icon: 'calendar' },
  { id: 'devoirs', label: 'Devoirs', short: 'Devoirs', icon: 'book' },
  { id: 'messages', label: 'Messagerie', short: 'Messages', icon: 'mail' },
];

/** Session de l'onglet : reprise après un rechargement de la page. */
function restoreClient(): EDClient | undefined {
  if (DemoClient.active()) return new DemoClient();
  return EDClient.restore();
}

export default function App() {
  const [restored] = useState(restoreClient);
  const [client, setClient] = useState<EDClient>(() => restored ?? new EDClient());
  const [loggedIn, setLoggedIn] = useState(!!restored);
  const [notice, setNotice] = useState('');

  const logout = (message = '') => {
    EDClient.forget();
    DemoClient.forget();
    try {
      sessionStorage.removeItem(UI_KEY);
    } catch {
      /* ignoré */
    }
    setClient(new EDClient());
    setLoggedIn(false);
    setNotice(message);
  };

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
function loadUi(): { tab?: Tab; student?: number } {
  try {
    return JSON.parse(sessionStorage.getItem(UI_KEY) ?? '{}');
  } catch {
    return {};
  }
}

// ---------------------------------------------------------------------------
// Connexion
// ---------------------------------------------------------------------------

function Login({ client, notice, onDone }: { client: EDClient; notice: string; onDone: (c?: EDClient) => void }) {
  const [id, setId] = useState('');
  const [pw, setPw] = useState('');
  const [showPw, setShowPw] = useState(false);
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
      const r = await client.login(id.trim(), pw);
      if (r === 'ok') onDone();
      else setQcm(await client.getQCM());
    });
  };

  const demo = () =>
    run('demo', async () => {
      const c = new DemoClient();
      await c.login();
      onDone(c);
    });

  const answer = (raw: string) =>
    run(raw, async () => {
      const fa = await client.answerQCM(raw);
      const r = await client.login(id.trim(), pw, fa);
      if (r === 'ok') onDone();
      else throw new Error('La vérification a échoué, réessaie.');
    });

  return (
    <div className="login-page">
      <div className="mesh" aria-hidden="true" />
      <main className="login-card glass">
        <div className="brand">
          <span className="brand-mark">
            <Icon name="sparkle" size={22} />
          </span>
          <span className="side-label">Mon École</span>
        </div>

        {!qcm ? (
          <>
            <h1>Connexion</h1>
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
            <h1>Question de sécurité</h1>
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
        <p className="fineprint">
          <Icon name="lock" size={14} /> Application non officielle. Les identifiants sont transmis directement à EcoleDirecte et ne
          sont jamais enregistrés.
        </p>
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
  const [tab, setTab] = useState<Tab>(() => (TABS.some((t) => t.id === ui.tab) ? ui.tab! : 'home'));

  // Onglet et enfant retenus pour le rechargement de la page.
  useEffect(() => {
    try {
      sessionStorage.setItem(UI_KEY, JSON.stringify({ tab, student: student?.id }));
    } catch {
      /* ignoré */
    }
  }, [tab, student]);

  // Session expirée côté EcoleDirecte : retour à l'écran de connexion avec un message.
  useEffect(() => {
    client.onExpired = () => onLogout('La session EcoleDirecte a expiré. Veuillez vous reconnecter.');
    return () => {
      client.onExpired = undefined;
    };
  }, [client, onLogout]);
  const [refreshKey, setRefreshKey] = useState(0);
  const a = client.account!;
  const current = TABS.find((t) => t.id === tab)!;

  const refresh = () => {
    client.clearCache();
    setRefreshKey((k) => k + 1);
  };

  const content = !student && tab !== 'messages' ? (
    <p className="muted">Aucun élève rattaché à ce compte.</p>
  ) : tab === 'home' ? (
    <HomeView client={client} eleve={student!} go={setTab} />
  ) : tab === 'notes' ? (
    <NotesView client={client} eleve={student!} />
  ) : tab === 'edt' ? (
    <EdtView client={client} eleve={student!} />
  ) : tab === 'devoirs' ? (
    <DevoirsView client={client} eleve={student!} />
  ) : (
    <MessagesView client={client} />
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
          {students.length > 0 && tab !== 'messages' && (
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
            <button className="icon-btn" onClick={refresh} aria-label="Actualiser" title="Actualiser">
              <Icon name="refresh" />
            </button>
            <button className="icon-btn only-mobile" onClick={() => onLogout()} aria-label="Déconnexion" title="Déconnexion">
              <Icon name="logout" />
            </button>
          </div>
        </header>

        <main className={`content ${tab === 'messages' ? 'content-mail' : ''}`} key={`${tab}-${student?.id}-${refreshKey}`}>
          {content}
        </main>
      </div>

      {/* Barre d'onglets (mobile) */}
      <nav className="tabbar glass" aria-label="Navigation principale">
        {TABS.map((t) => (
          <button key={t.id} className={tab === t.id ? 'active' : ''} onClick={() => setTab(t.id)} aria-current={tab === t.id ? 'page' : undefined}>
            <Icon name={t.icon} size={22} />
            <span>{t.short}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}
