// EcoleDirecte API client (unofficial, documented by the community:
// https://github.com/EduWireApps/ecoledirecte-api-docs). Formats may change.

import { isNetworkError, offline, rememberEnabled, sessionStore } from './offline';

/** App-specific header, required by the proxy (see server/guard.mjs). */
const APP_HEADER = 'X-Mon-Ecole';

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

export interface EDModule {
  code: string;
  enable?: boolean;
}

export interface Account {
  id: number;
  modules?: EDModule[];
  typeCompte: string; // "E" = student, "1" = parent/family
  prenom: string;
  nom: string;
  nomEtablissement?: string;
  profile?: {
    classe?: { libelle?: string };
    eleves?: { id: number; prenom: string; nom: string; classe?: { libelle?: string }; photo?: string; modules?: EDModule[] }[];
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

// ---------- utilities ----------

export function b64decode(s?: string | null): string {
  if (!s) return '';
  try {
    const bin = atob(s);
    return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
  } catch {
    return '';
  }
}

/** School year "2026-2027" (switches on August 1st). */
export function schoolYear(d = new Date()): string {
  const y = d.getFullYear();
  return d.getMonth() >= 7 ? `${y}-${y + 1}` : `${y - 1}-${y}`;
}

export function isoDate(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

// ---------- recognized device ----------
// After the security question, EcoleDirecte returns cn/cv: sending them back (with the same uuid)
// on later logins makes the device recognized, like the official app.
// Without this, every login is seen as a new device: security question and alert email
// every time. Kept only if "Stay signed in" is checked, and kept on logout
// (these are not credentials: they cannot be used to sign in on their own).

const DEVICE_KEY = 'ed-device';

interface DeviceTrust {
  uuid: string;
  fa: Record<string, DoubleAuthAnswer>;
}

function readDevice(): DeviceTrust | undefined {
  try {
    const d = JSON.parse(localStorage.getItem(DEVICE_KEY) ?? 'null');
    return d && typeof d.uuid === 'string' ? { uuid: d.uuid, fa: d.fa ?? {} } : undefined;
  } catch {
    return undefined;
  }
}

function writeDevice(d: DeviceTrust | undefined) {
  try {
    if (d) localStorage.setItem(DEVICE_KEY, JSON.stringify(d));
    else localStorage.removeItem(DEVICE_KEY);
  } catch {
    /* storage unavailable */
  }
}

const faKey = (identifiant: string) => identifiant.trim().toLowerCase();

// ---------- client ----------

export class EDClient {
  private token = '';
  // Second token returned by EcoleDirecte ("2FA-Token" header), sent back on every call.
  private twofaToken = '';
  private uuid = '';
  private gtk = '';
  // Cookies received at the GTK step, sent back as is on every call (like the official client).
  // They are NOT updated by later responses: EcoleDirecte clears them at login.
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
  // The token changes with every response: calls are serialized so the latest one is always sent.
  private queue: Promise<unknown> = Promise.resolve();
  account?: Account;

  // Cache of data requests: switching tabs is instant, without calling the API again.
  protected cache = new Map<string, Promise<unknown>>();
  private memo<T>(key: string, fn: () => Promise<T>): Promise<T> {
    let p = this.cache.get(key) as Promise<T> | undefined;
    if (!p) {
      // Offline: latest version kept on the device (if "Stay signed in").
      const stored = `${this.account?.id ?? 0}:${key}`;
      p = fn().then(
        (v) => {
          if (!this.isDemo) offline.put(stored, v);
          return v;
        },
        async (e) => {
          if (!this.isDemo && isNetworkError(e)) {
            const saved = await offline.get<T>(stored);
            if (saved) {
              this.onOffline?.(saved.t);
              return saved.v;
            }
          }
          throw e;
        },
      );
      this.cache.set(key, p);
      p.catch(() => this.cache.delete(key));
    }
    return p;
  }

  /** Data shown from the device for lack of network (`since`: date of the copy). */
  onOffline?: (since: number) => void;
  readonly isDemo: boolean = false;

  /** Called when EcoleDirecte reports an expired session (520/525). */
  onExpired?: () => void;

  // ----- session persistence (current tab only, never the password) -----

  static readonly STORAGE_KEY = 'ed-session';

  private persist() {
    if (!this.account) return;
    try {
      sessionStore()?.setItem(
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
      /* storage unavailable: the session won't survive a reload */
    }
  }

  /** Recreates a client from the tab's session, if there is one. */
  static restore(): EDClient | undefined {
    try {
      const raw = sessionStore()?.getItem(EDClient.STORAGE_KEY);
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
      localStorage.removeItem(EDClient.STORAGE_KEY);
    } catch {
      /* ignored */
    }
    offline.clear();
  }

  clearCache() {
    this.cache.clear();
  }

  private async ensureGtk() {
    if (this.gtk) return;
    const r = await fetch('/api/ed/gtk', { headers: { [APP_HEADER]: '1' } });
    if (!r.ok) throw new EDError(r.status, 'Impossible de contacter EcoleDirecte');
    const j = await r.json();
    this.gtk = j.gtk ?? '';
    this.mergeCookies(String(j.cookie ?? '').split('; '));
  }

  /**
   * `auth` = login step (login / two-factor authentication): only the tokens returned by the
   * previous response are used (none if it returned none), like the official client.
   */
  call<T = any>(path: string, query: string, body: object = {}, auth = false): Promise<EDResponse<T>> {
    const run = () => this.rawCall<T>(path, query, body, auth);
    const p = this.queue.then(run, run);
    this.queue = p.catch(() => undefined);
    return p;
  }

  private async rawCall<T>(path: string, query: string, body: object, auth: boolean): Promise<EDResponse<T>> {
    const headers: Record<string, string> = { 'Content-Type': 'application/x-www-form-urlencoded', [APP_HEADER]: '1' };
    if (this.token) headers['X-Token'] = this.token;
    if (this.gtk) headers['X-Gtk'] = this.gtk;
    if (this.cookie) headers['X-Ed-Cookie'] = this.cookie;
    if (this.twofaToken) headers['X-Ed-2fa-Token'] = this.twofaToken;

    const r = await fetch(`/api/ed/${path}${query ? `?${query}` : ''}`, {
      method: 'POST',
      headers,
      // The whole JSON is encoded once (values, password included, stay raw inside it).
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
    // Token in the body: always used outside login; during login, only as a fallback
    // when login succeeds without a token in the headers.
    if (json.token && (!auth || (json.code === 200 && !this.token))) this.token = json.token;
    // Tokens change with every response: save the up-to-date state (once signed in).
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

  // ----- authentication -----

  /** Returns "2fa" if EcoleDirecte asks the security question (code 250). */
  async login(identifiant: string, motdepasse: string, fa?: DoubleAuthAnswer): Promise<'ok' | '2fa'> {
    await this.ensureGtk();
    const keep = rememberEnabled();
    // "Stay signed in" unchecked: the device is no longer remembered.
    if (!keep) writeDevice(undefined);
    const device = keep ? readDevice() : undefined;
    if (!this.uuid) this.uuid = device?.uuid ?? crypto.randomUUID();
    const known = device?.uuid === this.uuid ? device.fa[faKey(identifiant)] : undefined;
    const body: Record<string, unknown> = {
      isReLogin: false,
      identifiant,
      motdepasse,
      sesouvenirdemoi: keep,
      uuid: this.uuid,
      fa: known ? [known] : [],
    };
    // After the security question, cn/cv are sent directly in the body.
    if (fa) Object.assign(body, { cn: fa.cn, cv: fa.cv });
    const json = await this.call<{ accounts: Account[] }>('login.awp', '', body, true);
    if (json.code === 250) {
      // Device no longer recognized (stale cn/cv): forget them, the question will be asked again.
      if (known && device) {
        delete device.fa[faKey(identifiant)];
        writeDevice(device);
      }
      return '2fa';
    }
    const data = this.check(json);
    if (keep) {
      const d = device?.uuid === this.uuid ? device : { uuid: this.uuid, fa: {} };
      const answer = fa ?? known;
      if (answer) d.fa[faKey(identifiant)] = answer;
      writeDevice(d);
    }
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

  /** `raw` = the answer option as received (base64). */
  async answerQCM(raw: string): Promise<DoubleAuthAnswer> {
    const d = this.check(await this.call<any>('connexion/doubleauth.awp', 'verbe=post', { choix: raw }, true));
    return { cn: d.cn, cv: d.cv };
  }

  // ----- account -----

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

  // ----- data -----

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

  /** Upcoming homework, indexed by "YYYY-MM-DD" date. */
  async devoirs(eleveId: number) {
    return this.memo(`devoirs:${eleveId}`, async () => this.check(await this.call<Record<string, DevoirResume[]>>(`Eleves/${eleveId}/cahierdetexte.awp`, 'verbe=get', {})));
  }

  async devoirsDuJour(eleveId: number, date: string) {
    return this.memo(`devoirs:${eleveId}:${date}`, async () => this.check(await this.call<DevoirsJour>(`Eleves/${eleveId}/cahierdetexte/${date}.awp`, 'verbe=get', {})));
  }

  // ----- homework: mark as done -----

  /** Checks / unchecks a homework item. Also updates cached data. */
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
        /* failed entry: ignored */
      }
    }
  }

  // ----- messages -----

  /**
   * Readable mailboxes.
   * Student account: their own. Parent account: the family's + each child's
   * (EcoleDirecte lets parents read their children's messages), which shows
   * who each message is addressed to.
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
          // The family (or student) mailbox is required; the children's are optional.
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
      // Opening a message marks it as read on EcoleDirecte: reflect that in the cached list.
      m.read = true;
      return {
        ...d,
        box: box.key,
        html: b64decode(d.content),
        files: (d.files ?? []).map((f: any) => ({ id: f.id, libelle: f.libelle ?? f.name ?? 'Pièce jointe', type: f.type })),
      } as MessageDetail;
    });
  }

  /**
   * Plain text of a message, for search. Only for messages already read:
   * fetching an unread message would mark it as read on EcoleDirecte.
   */
  async messageText(m: MessageResume): Promise<string | undefined> {
    if (!m.read) return undefined;
    const html = ((await this.message(m)).html ?? '').replace(/<\/(p|div|li|h\d)>|<br\s*\/?>/gi, '$& ');
    return new DOMParser().parseFromString(html, 'text/html').body.textContent ?? '';
  }

  // ----- modules enabled by the school -----

  /**
   * False only if EcoleDirecte explicitly says the module is disabled
   * (for the selected student, or for the account). Codes: VIE_SCOLAIRE, DOCUMENTS_ELEVE, CLOUD…
   */
  moduleEnabled(code: string, eleveId?: number): boolean {
    const a = this.account;
    const kid = a?.profile?.eleves?.find((e) => e.id === eleveId);
    const lists = [kid?.modules, a?.modules].filter(Boolean) as EDModule[][];
    for (const list of lists) {
      const m = list.find((x) => x.code === code);
      if (m) return m.enable !== false;
    }
    return true;
  }

  // ----- school life -----

  async vieScolaire(eleveId: number) {
    return this.memo(`vs:${eleveId}`, async () => {
      const d = this.check(await this.call<VieScolaireData>(`eleves/${eleveId}/viescolaire.awp`, 'verbe=get', {}));
      return { absencesRetards: d.absencesRetards ?? [], sanctionsEncouragements: d.sanctionsEncouragements ?? [], parametrage: d.parametrage ?? {} };
    });
  }

  /** Correspondence book: poorly documented structure, parsed defensively. */
  async carnet(eleveId: number) {
    return this.memo(`carnet:${eleveId}`, async () => {
      const d = this.check(await this.call<any>(`eleves/${eleveId}/eleveCarnetCorrespondance.awp`, 'verbe=get', {}));
      const items = [...(d?.correspondances ?? []), ...(d?.suivis ?? [])];
      return items
        .map((x: any): Correspondance => ({
          id: x.id ?? `${x.date}-${x.libelle ?? x.titre}`,
          date: x.date ?? x.dateCreation ?? '',
          titre: x.libelle ?? x.titre ?? x.type ?? 'Correspondance',
          auteur: x.auteur?.nom ? [x.auteur.civilite, x.auteur.prenom, x.auteur.nom].filter(Boolean).join(' ') : x.auteur ?? x.par,
          html: x.contenu ? b64decode(x.contenu) || x.contenu : x.commentaire ?? '',
        }))
        .sort((a: Correspondance, b: Correspondance) => b.date.localeCompare(a.date));
    });
  }

  // ----- documents -----

  /** `archive`: "" for the current year, "2024-2025" for a past year. */
  async documents(archive = ''): Promise<DocumentsData> {
    return this.memo(`docs:${archive}`, async () => {
      const q = `verbe=get&archive=${encodeURIComponent(archive)}`;
      let d: any;
      if (this.isParent) {
        // Family account: familledocuments; otherwise, the student route.
        try {
          d = this.check(await this.call<any>('familledocuments.awp', q, {}));
        } catch (e) {
          if (e instanceof EDError && (e.code === 520 || e.code === 525)) throw e;
          d = this.check(await this.call<any>('elevesDocuments.awp', q, {}));
        }
      } else d = this.check(await this.call<any>('elevesDocuments.awp', q, {}));
      return {
        notes: d?.notes ?? [],
        viescolaire: d?.viescolaire ?? [],
        administratifs: d?.administratifs ?? [],
        factures: d?.factures ?? [],
        inscriptions: d?.inscriptions ?? [],
      };
    });
  }

  // ----- file downloads -----

  /**
   * Downloads an EcoleDirecte file (document, attachment, homework book file, menu…).
   * Returns the binary content; EcoleDirecte answers with JSON on error.
   */
  download(f: FileRef): Promise<Blob> {
    const run = async () => {
      const q = new URLSearchParams({ verbe: 'get', fichierId: String(f.id) });
      if (f.kind) q.set('leTypeDeFichier', f.kind);
      if (f.archive) {
        q.set('archive', 'true');
        q.set('anneeArchive', f.archive);
      }
      if (f.anneeMessages) q.set('anneeMessages', f.anneeMessages);
      const headers: Record<string, string> = { 'Content-Type': 'application/x-www-form-urlencoded', [APP_HEADER]: '1' };
      if (this.token) headers['X-Token'] = this.token;
      if (this.gtk) headers['X-Gtk'] = this.gtk;
      if (this.cookie) headers['X-Ed-Cookie'] = this.cookie;
      if (this.twofaToken) headers['X-Ed-2fa-Token'] = this.twofaToken;
      const r = await fetch(`/api/ed/telechargement.awp?${q}`, {
        method: 'POST',
        headers,
        body: 'data=' + encodeURIComponent(JSON.stringify({ forceDownload: 0 })),
      });
      const t = r.headers.get('x-token');
      if (t) this.token = t;
      const blob = await r.blob();
      if (!r.ok) throw new EDError(r.status, 'Téléchargement impossible');
      if ((blob.type || '').includes('json')) {
        let j: any;
        try {
          j = JSON.parse(await blob.text());
        } catch {
          return blob;
        }
        if (j && typeof j.code === 'number' && j.code !== 200) this.check(j);
      }
      if (!blob.size) throw new EDError(0, 'Fichier vide ou indisponible');
      this.persist();
      return blob;
    };
    const p = this.queue.then(run, run);
    this.queue = p.catch(() => undefined);
    return p;
  }

  // ----- homework book: lesson content -----

  /** Lesson content (and homework) for a week, day by day. */
  async seances(eleveId: number, days: string[]) {
    const out: Record<string, DevoirsJour> = {};
    for (const d of days) {
      try {
        out[d] = await this.devoirsDuJour(eleveId, d);
      } catch (e) {
        if (e instanceof EDError && (e.code === 520 || e.code === 525)) throw e;
        out[d] = { date: d, matieres: [] };
      }
    }
    return out;
  }

  // ----- school announcements -----

  async infos(eleveId: number): Promise<PostIt[]> {
    return this.memo(`infos:${eleveId}`, async () => {
      const d = this.check(await this.call<any>(`E/${eleveId}/timelineAccueilCommun.awp`, 'verbe=get', {}));
      return (d?.postits ?? []).map((p: any) => ({
        id: p.id,
        type: p.type ?? 'info',
        html: b64decode(p.contenu),
        debut: p.dateDebut ?? p.dateCreation ?? '',
        fin: p.dateFin ?? '',
        auteur: p.auteur ? [p.auteur.civilite, p.auteur.prenom, p.auteur.particule, p.auteur.nom].filter(Boolean).join(' ') : '',
      }));
    });
  }

  // ----- resources -----

  async manuels(eleveId: number): Promise<Manuel[]> {
    return this.memo(`manuels:${eleveId}`, async () => this.check(await this.call<Manuel[]>(`Eleves/${eleveId}/manuelsNumeriques.awp`, 'verbe=get', {})) ?? []);
  }

  async formulaires(eleveId: number): Promise<Formulaire[]> {
    return this.memo(`forms:${eleveId}`, async () => {
      const d = this.check(await this.call<any[]>('edforms.awp', 'verbe=get', { anneeForms: schoolYear(), typeEntity: 'E', idEntity: eleveId }));
      return (d ?? []).map((x: any) => ({
        id: x.formulaire?.id,
        titre: x.formulaire?.titre ?? 'Formulaire',
        intro: b64decode(x.formulaire?.introduction),
        cree: x.formulaire?.created ?? '',
        fini: x.participant?.fini || '',
        questions: (x.questions ?? []).length,
      }));
    });
  }

  async menus(): Promise<MenuSemaine[]> {
    return this.memo('menus', async () => {
      const d = this.check(await this.call<any>('menusRestaurationScolaire.awp', 'verbe=get', {}));
      return (Array.isArray(d) ? d : []).map((w: any) => ({ semaine: w.semaine, docs: w.doc ?? [] }));
    });
  }

  async espacesTravail(eleveId: number): Promise<EspaceTravail[]> {
    return this.memo(`espaces:${eleveId}`, async () => {
      const d = this.check(await this.call<any[]>(`E/${eleveId}/espacestravail.awp`, 'verbe=get', {}));
      return (d ?? []).map((w: any) => ({
        id: w.id,
        titre: w.titre,
        resume: b64decode(w.resume),
        nbMembres: w.nbMembres,
        estMembre: !!w.estMembre,
        creePar: w.creePar,
      }));
    });
  }

  /** The student's cloud (read-only). `folder`: folder ID, root if missing. */
  async cloud(eleveId: number, folder?: string): Promise<CloudNode> {
    return this.memo(`cloud:${eleveId}:${folder ?? ''}`, async () => {
      const d = this.check(await this.call<any[]>(`cloud/E/${eleveId}.awp`, `verbe=get${folder ? `&idfolder=${encodeURIComponent(folder)}` : ''}`, {}));
      const root = Array.isArray(d) ? d[0] : d;
      return root ?? { type: 'folder', libelle: '/', id: '', children: [] };
    });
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
  /** Children's mailboxes EcoleDirecte didn't allow reading. */
  unavailable: string[];
}

// ---------- response types (fields used) ----------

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
    /** Class averages (if the school publishes them). */
    moyenneClasse?: string;
    moyenneMin?: string;
    moyenneMax?: string;
    disciplines?: {
      codeMatiere: string;
      discipline: string;
      moyenne?: string;
      moyenneClasse?: string;
      moyenneMin?: string;
      moyenneMax?: string;
      coef?: number;
      groupeMatiere?: boolean;
    }[];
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

export interface CdtDocument {
  id: number;
  libelle: string;
  taille?: number;
  type?: string;
}

export interface DevoirsJour {
  date: string;
  matieres: {
    id: number;
    matiere: string;
    codeMatiere: string;
    nomProf?: string;
    interrogation?: boolean;
    aFaire?: { idDevoir: number; contenu: string; effectue: boolean; donneLe: string; documents?: CdtDocument[]; contenuDeSeance?: { contenu?: string; documents?: CdtDocument[] } };
    contenuDeSeance?: { contenu?: string; documents?: CdtDocument[] };
  }[];
}

export interface MessageResume {
  id: number;
  /** Source mailbox (see Mailbox.key). */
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

export interface MessageFile {
  id: number;
  libelle: string;
  type?: string;
}

export interface MessageDetail extends MessageResume {
  html: string;
  files?: MessageFile[];
}

/** File downloadable via telechargement.awp. No `kind` = administrative document / report card. */
export interface FileRef {
  id: number | string;
  kind?: 'FICHIER_CDT' | 'PIECE_JOINTE' | 'CLOUD' | 'FICHIER_MENU_RESTAURATION';
  name: string;
  archive?: string;
  anneeMessages?: string;
}

export interface VieScolaireEvent {
  id: number;
  idEleve?: number;
  typeElement: string; // "Absence", "Retard", "Punition", "Sanction", "Encouragement"…
  date: string;
  displayDate?: string;
  libelle?: string;
  motif?: string;
  justifie?: boolean;
  justifieEd?: boolean;
  par?: string;
  commentaire?: string;
  typeJustification?: string;
  aFaire?: string;
  dateDeroulement?: string;
}

export interface VieScolaireData {
  absencesRetards: VieScolaireEvent[];
  sanctionsEncouragements: VieScolaireEvent[];
  parametrage: { sanctionsVisible?: boolean; encouragementsVisible?: boolean; justificationEnLigne?: boolean };
}

export interface Correspondance {
  id: number | string;
  date: string;
  titre: string;
  auteur?: string;
  html: string;
}

export interface EDDocument {
  id: number;
  libelle: string;
  idEleve?: number;
  date: string;
  type?: string;
  signatureDemandee?: boolean;
}

export interface DocumentsData {
  notes: EDDocument[];
  viescolaire: EDDocument[];
  administratifs: EDDocument[];
  factures: EDDocument[];
  inscriptions: EDDocument[];
}

export interface PostIt {
  id: number;
  type: string;
  html: string;
  debut: string;
  fin: string;
  auteur: string;
}

export interface Manuel {
  libelle: string;
  url?: string;
  urlCouverture?: string;
  editeur?: string;
  disciplines?: string[];
}

export interface Formulaire {
  id: number;
  titre: string;
  intro: string;
  cree: string;
  fini: string;
  questions: number;
}

export interface MenuSemaine {
  semaine: number;
  docs: { id: number; libelle: string }[];
}

export interface EspaceTravail {
  id: number;
  titre: string;
  resume: string;
  nbMembres?: number;
  estMembre: boolean;
  creePar?: string;
}

export interface CloudNode {
  type: 'folder' | 'file';
  libelle: string;
  id: string;
  date?: string;
  taille?: number;
  isLoaded?: boolean;
  children?: CloudNode[];
}
