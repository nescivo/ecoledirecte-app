// Client de l'API EcoleDirecte (non officielle, documentée par la communauté :
// https://github.com/EduWireApps/ecoledirecte-api-docs). Les formats peuvent changer.
// Ce fichier sert aussi de référence pour le portage Swift de l'app iOS.

export class EDError extends Error {
  constructor(public code: number, message: string) {
    super(message);
  }
}

export interface EDResponse<T = any> {
  code: number;
  token?: string;
  message?: string;
  data: T;
}

export interface Student {
  id: number;
  prenom: string;
  nom: string;
  classe?: string;
  photo?: string;
}

export interface Account {
  id: number;
  typeCompte: string; // "E" = élève, "1" = parent/famille
  prenom: string;
  nom: string;
  nomEtablissement?: string;
  profile?: {
    classe?: { libelle?: string };
    eleves?: { id: number; prenom: string; nom: string; classe?: { libelle?: string }; photo?: string }[];
    photo?: string;
  };
}

export interface QCM {
  question: string;
  propositions: { raw: string; label: string }[];
}

export interface DoubleAuthAnswer {
  cn: string;
  cv: string;
}

// ---------- utilitaires ----------

export function b64decode(s?: string | null): string {
  if (!s) return '';
  try {
    const bin = atob(s);
    return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
  } catch {
    return '';
  }
}

/** Année scolaire "2026-2027" (bascule au 1er août). */
export function schoolYear(d = new Date()): string {
  const y = d.getFullYear();
  return d.getMonth() >= 7 ? `${y}-${y + 1}` : `${y - 1}-${y}`;
}

export function isoDate(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

// ---------- client ----------

export class EDClient {
  private token = '';
  // Second jeton renvoyé par EcoleDirecte (en-tête "2FA-Token"), à renvoyer à chaque appel.
  private twofaToken = '';
  private uuid = '';
  private gtk = '';
  // Cookies reçus à l'étape GTK, renvoyés tels quels à chaque appel (comme le client officiel).
  // Ils ne sont PAS mis à jour par les réponses suivantes : EcoleDirecte les efface au login.
  private cookies = new Map<string, string>();

  private mergeCookies(pairs: string[]) {
    for (const pair of pairs) {
      const i = pair.indexOf('=');
      if (i <= 0) continue;
      const name = pair.slice(0, i).trim();
      const value = pair.slice(i + 1).trim();
      if (!value || value === 'deleted') this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
  }

  private get cookie() {
    return [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ');
  }
  // Le token change à chaque réponse : on sérialise les appels pour toujours envoyer le dernier.
  private queue: Promise<unknown> = Promise.resolve();
  account?: Account;

  // Cache des requêtes de données : changer d'onglet est instantané, sans rappeler l'API.
  protected cache = new Map<string, Promise<unknown>>();
  private memo<T>(key: string, fn: () => Promise<T>): Promise<T> {
    let p = this.cache.get(key) as Promise<T> | undefined;
    if (!p) {
      p = fn();
      this.cache.set(key, p);
      p.catch(() => this.cache.delete(key));
    }
    return p;
  }
  readonly isDemo: boolean = false;

  /** Appelé quand EcoleDirecte signale une session expirée (520/525). */
  onExpired?: () => void;

  // ----- persistance de session (onglet courant uniquement, jamais le mot de passe) -----

  static readonly STORAGE_KEY = 'ed-session';

  private persist() {
    if (!this.account) return;
    try {
      sessionStorage.setItem(
        EDClient.STORAGE_KEY,
        JSON.stringify({
          token: this.token,
          twofaToken: this.twofaToken,
          uuid: this.uuid,
          gtk: this.gtk,
          cookies: [...this.cookies],
          account: this.account,
        }),
      );
    } catch {
      /* stockage indisponible : la session ne survivra pas au rechargement */
    }
  }

  /** Recrée un client à partir de la session de l'onglet, s'il y en a une. */
  static restore(): EDClient | undefined {
    try {
      const raw = sessionStorage.getItem(EDClient.STORAGE_KEY);
      if (!raw) return undefined;
      const s = JSON.parse(raw);
      const c = new EDClient();
      c.token = s.token ?? '';
      c.twofaToken = s.twofaToken ?? '';
      c.uuid = s.uuid ?? '';
      c.gtk = s.gtk ?? '';
      c.cookies = new Map(s.cookies ?? []);
      c.account = s.account;
      return c.account ? c : undefined;
    } catch {
      return undefined;
    }
  }

  static forget() {
    try {
      sessionStorage.removeItem(EDClient.STORAGE_KEY);
    } catch {
      /* ignoré */
    }
  }

  clearCache() {
    this.cache.clear();
  }

  private async ensureGtk() {
    if (this.gtk) return;
    const r = await fetch('/api/ed/gtk');
    if (!r.ok) throw new EDError(r.status, 'Impossible de contacter EcoleDirecte');
    const j = await r.json();
    this.gtk = j.gtk ?? '';
    this.mergeCookies(String(j.cookie ?? '').split('; '));
  }

  /**
   * `auth` = étape de connexion (login / double authentification) : on n'utilise alors que les jetons
   * renvoyés par la réponse précédente (aucun si elle n'en a pas renvoyé), comme le client officiel.
   */
  call<T = any>(path: string, query: string, body: object = {}, auth = false): Promise<EDResponse<T>> {
    const run = () => this.rawCall<T>(path, query, body, auth);
    const p = this.queue.then(run, run);
    this.queue = p.catch(() => undefined);
    return p;
  }

  private async rawCall<T>(path: string, query: string, body: object, auth: boolean): Promise<EDResponse<T>> {
    const headers: Record<string, string> = { 'Content-Type': 'application/x-www-form-urlencoded' };
    if (this.token) headers['X-Token'] = this.token;
    if (this.gtk) headers['X-Gtk'] = this.gtk;
    if (this.cookie) headers['X-Ed-Cookie'] = this.cookie;
    if (this.twofaToken) headers['X-Ed-2fa-Token'] = this.twofaToken;

    const r = await fetch(`/api/ed/${path}${query ? `?${query}` : ''}`, {
      method: 'POST',
      headers,
      // Le JSON entier est encodé une seule fois (les valeurs, mot de passe compris, restent brutes dedans).
      body: 'data=' + encodeURIComponent(JSON.stringify(body)),
    });
    const headerTwofa = r.headers.get('x-ed-2fa-token');
    const headerToken = r.headers.get('x-token');
    if (auth) {
      this.twofaToken = headerTwofa ?? '';
      this.token = headerToken ?? '';
    } else {
      if (headerTwofa) this.twofaToken = headerTwofa;
      if (headerToken) this.token = headerToken;
    }
    let json: EDResponse<T>;
    try {
      json = await r.json();
    } catch {
      throw new EDError(r.status, `Réponse invalide d'EcoleDirecte (HTTP ${r.status})`);
    }
    // Jeton dans le corps : toujours pris hors connexion ; pendant la connexion, seulement en secours
    // quand le login réussit sans jeton dans les en-têtes.
    if (json.token && (!auth || (json.code === 200 && !this.token))) this.token = json.token;
    // Les jetons changent à chaque réponse : on sauvegarde l'état à jour (une fois connecté).
    if (!auth) this.persist();
    return json;
  }

  private check<T>(json: EDResponse<T>): T {
    if (json.code !== 200) {
      const msg =
        json.code === 520 || json.code === 525
          ? 'Session expirée. Veuillez vous reconnecter.'
          : json.message || `Erreur EcoleDirecte ${json.code}`;
      if (json.code === 520 || json.code === 525) {
        EDClient.forget();
        this.onExpired?.();
      }
      throw new EDError(json.code, msg);
    }
    return json.data;
  }

  // ----- authentification -----

  /** Renvoie "2fa" si EcoleDirecte demande la question de sécurité (code 250). */
  async login(identifiant: string, motdepasse: string, fa?: DoubleAuthAnswer): Promise<'ok' | '2fa'> {
    await this.ensureGtk();
    if (!this.uuid) this.uuid = crypto.randomUUID();
    const body: Record<string, unknown> = {
      isReLogin: false,
      identifiant,
      motdepasse,
      sesouvenirdemoi: false,
      uuid: this.uuid,
      fa: [],
    };
    // Après la question de sécurité, cn/cv sont envoyés directement dans le corps.
    if (fa) Object.assign(body, { cn: fa.cn, cv: fa.cv });
    const json = await this.call<{ accounts: Account[] }>('login.awp', '', body, true);
    if (json.code === 250) return '2fa';
    const data = this.check(json);
    this.account = data.accounts?.[0];
    if (!this.account) throw new EDError(0, 'Aucun compte trouvé');
    this.persist();
    return 'ok';
  }

  async getQCM(): Promise<QCM> {
    const d = this.check(await this.call<any>('connexion/doubleauth.awp', 'verbe=get', {}, true));
    return {
      question: b64decode(d.question),
      propositions: (d.propositions ?? []).map((raw: string) => ({ raw, label: b64decode(raw) })),
    };
  }

  /** `raw` = la proposition telle que reçue (base64). */
  async answerQCM(raw: string): Promise<DoubleAuthAnswer> {
    const d = this.check(await this.call<any>('connexion/doubleauth.awp', 'verbe=post', { choix: raw }, true));
    return { cn: d.cn, cv: d.cv };
  }

  // ----- compte -----

  get isParent() {
    return this.account?.typeCompte !== 'E';
  }

  students(): Student[] {
    const a = this.account;
    if (!a) return [];
    if (a.typeCompte === 'E') {
      return [{ id: a.id, prenom: a.prenom, nom: a.nom, classe: a.profile?.classe?.libelle, photo: a.profile?.photo }];
    }
    return (a.profile?.eleves ?? []).map((e) => ({
      id: e.id,
      prenom: e.prenom,
      nom: e.nom,
      classe: e.classe?.libelle,
      photo: e.photo,
    }));
  }

  // ----- données -----

  async notes(eleveId: number) {
    return this.memo(`notes:${eleveId}`, async () => this.check(await this.call<NotesData>(`eleves/${eleveId}/notes.awp`, 'verbe=get', { anneeScolaire: '' })));
  }

  async emploiDuTemps(eleveId: number, debut: Date, fin: Date) {
    return this.memo(`edt:${eleveId}:${isoDate(debut)}:${isoDate(fin)}`, async () => this.check(
      await this.call<Cours[]>(`E/${eleveId}/emploidutemps.awp`, 'verbe=get', {
        dateDebut: isoDate(debut),
        dateFin: isoDate(fin),
        avecTrous: false,
      }),
    ));
  }

  /** Devoirs à venir, indexés par date "YYYY-MM-DD". */
  async devoirs(eleveId: number) {
    return this.memo(`devoirs:${eleveId}`, async () => this.check(await this.call<Record<string, DevoirResume[]>>(`Eleves/${eleveId}/cahierdetexte.awp`, 'verbe=get', {})));
  }

  async devoirsDuJour(eleveId: number, date: string) {
    return this.memo(`devoirs:${eleveId}:${date}`, async () => this.check(await this.call<DevoirsJour>(`Eleves/${eleveId}/cahierdetexte/${date}.awp`, 'verbe=get', {})));
  }

  // ----- devoirs : marquer comme fait -----

  /** Coche / décoche un devoir. Met aussi à jour les données en cache. */
  async setDevoirFait(eleveId: number, idDevoir: number, fait: boolean) {
    this.check(
      await this.call(`Eleves/${eleveId}/cahierdetexte.awp`, 'verbe=put', {
        idDevoirsEffectues: fait ? [idDevoir] : [],
        idDevoirsNonEffectues: fait ? [] : [idDevoir],
      }),
    );
    await this.patchDevoirCache(eleveId, idDevoir, fait);
  }

  protected async patchDevoirCache(eleveId: number, idDevoir: number, fait: boolean) {
    for (const [key, p] of this.cache) {
      if (!key.startsWith(`devoirs:${eleveId}`)) continue;
      try {
        const data: any = await p;
        if (data?.matieres) {
          for (const m of data.matieres) if (m.aFaire?.idDevoir === idDevoir) m.aFaire.effectue = fait;
        } else if (data) {
          for (const list of Object.values(data) as DevoirResume[][]) for (const d of list) if (d.idDevoir === idDevoir) d.effectue = fait;
        }
      } catch {
        /* entrée en erreur : ignorée */
      }
    }
  }

  // ----- messagerie -----

  /**
   * Boîtes de réception consultables.
   * Compte élève : la sienne. Compte parent : celle de la famille + celle de chaque enfant
   * (EcoleDirecte permet aux parents de lire les messages de leurs enfants), ce qui permet
   * de savoir à qui chaque message est adressé.
   */
  mailboxes(): Mailbox[] {
    const a = this.account!;
    if (a.typeCompte === 'E') return [{ key: `E${a.id}`, base: `eleves/${a.id}`, label: a.prenom, kind: 'eleve', eleveId: a.id }];
    return [
      { key: 'F', base: `familles/${a.id}`, label: 'Famille', kind: 'famille' },
      ...this.students().map((s) => ({ key: `E${s.id}`, base: `eleves/${s.id}`, label: s.prenom, kind: 'eleve' as const, eleveId: s.id })),
    ];
  }

  async messages(): Promise<Inbox> {
    return this.memo('messages', async () => {
      const boxes = this.mailboxes();
      const items: MessageResume[] = [];
      const unavailable: string[] = [];
      for (const box of boxes) {
        try {
          const data = await this.fetchBox(box);
          for (const m of data.messages?.received ?? []) items.push({ ...m, box: box.key });
        } catch (e) {
          // La boîte de la famille (ou de l'élève) est indispensable ; celles des enfants sont facultatives.
          if (box.kind === 'famille' || boxes.length === 1) throw e;
          unavailable.push(box.label);
        }
      }
      items.sort((x, y) => y.date.localeCompare(x.date));
      return { items, boxes, unavailable };
    });
  }

  protected async fetchBox(box: Mailbox): Promise<MessagesData> {
    const q = new URLSearchParams({
      verbe: 'get',
      typeRecuperation: 'received',
      orderBy: 'date',
      order: 'desc',
      page: '0',
      itemsPerPage: '50',
      onlyRead: '',
      query: '',
      idClasseur: '0',
    });
    return this.check(await this.call<MessagesData>(`${box.base}/messages.awp`, q.toString(), { anneeMessages: schoolYear() }));
  }

  async message(m: MessageResume): Promise<MessageDetail> {
    const box = this.mailboxes().find((b) => b.key === m.box) ?? this.mailboxes()[0];
    return this.memo(`message:${box.key}:${m.id}`, async () => {
      const d = this.check(
        await this.call<any>(`${box.base}/messages/${m.id}.awp`, 'verbe=get&mode=destinataire', { anneeMessages: schoolYear() }),
      );
      // Ouvrir un message le marque comme lu côté EcoleDirecte : on reflète ça dans la liste en cache.
      m.read = true;
      return { ...d, box: box.key, html: b64decode(d.content) } as MessageDetail;
    });
  }

  /**
   * Texte brut d'un message, pour la recherche. Uniquement pour les messages déjà lus :
   * récupérer un message non lu le marquerait comme lu chez EcoleDirecte.
   */
  async messageText(m: MessageResume): Promise<string | undefined> {
    if (!m.read) return undefined;
    const html = ((await this.message(m)).html ?? '').replace(/<\/(p|div|li|h\d)>|<br\s*\/?>/gi, '$& ');
    return new DOMParser().parseFromString(html, 'text/html').body.textContent ?? '';
  }
}

export interface Mailbox {
  key: string;
  base: string;
  label: string;
  kind: 'famille' | 'eleve';
  eleveId?: number;
}

export interface Inbox {
  items: MessageResume[];
  boxes: Mailbox[];
  /** Boîtes des enfants que EcoleDirecte n'a pas laissé lire. */
  unavailable: string[];
}

// ---------- types des réponses (champs utilisés) ----------

export interface Note {
  id: number;
  devoir: string;
  codePeriode: string;
  codeMatiere: string;
  libelleMatiere: string;
  valeur: string; // "15,5", "Abs", "Disp"…
  noteSur: string;
  coef: string;
  date: string;
  dateSaisie?: string;
  nonSignificatif: boolean;
  moyenneClasse?: string;
}

export interface Periode {
  idPeriode: string;
  periode: string;
  annuel?: boolean;
  cloture?: boolean;
  ensembleMatieres?: {
    moyenneGenerale?: string;
    disciplines?: { codeMatiere: string; discipline: string; moyenne?: string; coef?: number; groupeMatiere?: boolean }[];
  };
}

export interface NotesData {
  notes: Note[];
  periodes: Periode[];
}

export interface Cours {
  id: number;
  text: string;
  matiere: string;
  codeMatiere: string;
  typeCours: string;
  start_date: string; // "2026-12-10 08:00"
  end_date: string;
  color: string;
  prof: string;
  salle: string;
  isAnnule: boolean;
  isModifie: boolean;
}

export interface DevoirResume {
  idDevoir: number;
  matiere: string;
  codeMatiere: string;
  aFaire: boolean;
  donneLe: string;
  effectue: boolean;
  interrogation: boolean;
}

export interface DevoirsJour {
  date: string;
  matieres: {
    id: number;
    matiere: string;
    codeMatiere: string;
    nomProf?: string;
    interrogation?: boolean;
    aFaire?: { idDevoir: number; contenu: string; effectue: boolean; donneLe: string };
  }[];
}

export interface MessageResume {
  id: number;
  /** Boîte de réception d'origine (voir Mailbox.key). */
  box?: string;
  subject: string;
  date: string;
  read: boolean;
  from?: { name?: string; prenom?: string; nom?: string };
  files?: unknown[];
}

export interface MessagesData {
  messages: { received: MessageResume[] };
}

export interface MessageDetail extends MessageResume {
  html: string;
}
