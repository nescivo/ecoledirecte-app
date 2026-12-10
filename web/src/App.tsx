import { useMemo, useState, type FormEvent } from 'react';
import { EDClient, type QCM, type Student } from './api/ed';
import NotesView from './views/Notes';
import EdtView from './views/EmploiDuTemps';
import DevoirsView from './views/Devoirs';
import MessagesView from './views/Messages';

type Tab = 'notes' | 'edt' | 'devoirs' | 'messages';
const TABS: { id: Tab; label: string }[] = [
  { id: 'notes', label: 'Notes' },
  { id: 'edt', label: 'Emploi du temps' },
  { id: 'devoirs', label: 'Devoirs' },
  { id: 'messages', label: 'Messagerie' },
];

export default function App() {
  const [client, setClient] = useState(() => new EDClient());
  const [loggedIn, setLoggedIn] = useState(false);

  if (!loggedIn) return <Login client={client} onDone={() => setLoggedIn(true)} />;
  return (
    <Shell
      client={client}
      onLogout={() => {
        setClient(new EDClient());
        setLoggedIn(false);
      }}
    />
  );
}

function Login({ client, onDone }: { client: EDClient; onDone: () => void }) {
  const [id, setId] = useState('');
  const [pw, setPw] = useState('');
  const [qcm, setQcm] = useState<QCM>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function run(fn: () => Promise<void>) {
    setBusy(true);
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
    run(async () => {
      const r = await client.login(id.trim(), pw);
      if (r === 'ok') onDone();
      else setQcm(await client.getQCM());
    });
  };

  const answer = (raw: string) =>
    run(async () => {
      const fa = await client.answerQCM(raw);
      const r = await client.login(id.trim(), pw, fa);
      if (r === 'ok') onDone();
      else throw new Error('La vérification a échoué, réessaie.');
    });

  return (
    <main className="login">
      <h1>Mon École</h1>
      <p className="muted">Connexion avec ton compte EcoleDirecte (élève ou parent).</p>
      {!qcm ? (
        <form onSubmit={submit} className="card">
          <label>
            Identifiant
            <input value={id} onChange={(e) => setId(e.target.value)} autoComplete="username" required />
          </label>
          <label>
            Mot de passe
            <input type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="current-password" required />
          </label>
          <button disabled={busy}>{busy ? 'Connexion…' : 'Se connecter'}</button>
        </form>
      ) : (
        <div className="card">
          <p>
            <strong>Question de sécurité</strong>
          </p>
          <p>{qcm.question}</p>
          <div className="choices">
            {qcm.propositions.map((p) => (
              <button key={p.raw} disabled={busy} onClick={() => answer(p.raw)} className="secondary">
                {p.label}
              </button>
            ))}
          </div>
        </div>
      )}
      {error && <p className="error">{error}</p>}
      <p className="muted small">
        Application non officielle. Tes identifiants sont envoyés uniquement à EcoleDirecte et ne sont jamais enregistrés.
      </p>
    </main>
  );
}

function Shell({ client, onLogout }: { client: EDClient; onLogout: () => void }) {
  const students = useMemo(() => client.students(), [client]);
  const [student, setStudent] = useState<Student | undefined>(students[0]);
  const [tab, setTab] = useState<Tab>('notes');
  const a = client.account!;

  return (
    <div className="app">
      <header>
        <div>
          <strong>
            {a.prenom} {a.nom}
          </strong>
          <span className="muted small"> · {client.isParent ? 'Parent' : 'Élève'}</span>
          {a.nomEtablissement && <div className="muted small">{a.nomEtablissement}</div>}
        </div>
        <div className="row">
          {client.isParent && students.length > 0 && (
            <select value={student?.id} onChange={(e) => setStudent(students.find((s) => s.id === Number(e.target.value)))}>
              {students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.prenom} {s.classe ? `(${s.classe})` : ''}
                </option>
              ))}
            </select>
          )}
          <button className="secondary" onClick={onLogout}>
            Déconnexion
          </button>
        </div>
      </header>
      <nav>
        {TABS.map((t) => (
          <button key={t.id} className={tab === t.id ? 'active' : ''} onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </nav>
      <main>
        {!student && tab !== 'messages' ? (
          <p className="muted">Aucun élève rattaché à ce compte.</p>
        ) : tab === 'notes' ? (
          <NotesView client={client} eleve={student!} />
        ) : tab === 'edt' ? (
          <EdtView client={client} eleve={student!} />
        ) : tab === 'devoirs' ? (
          <DevoirsView client={client} eleve={student!} />
        ) : (
          <MessagesView client={client} />
        )}
      </main>
    </div>
  );
}
