// Client de l'API EcoleDirecte (non officielle, documentée par la communauté :
// https://github.com/EduWireApps/ecoledirecte-api-docs). Les formats peuvent changer.
// Ce fichier sert aussi de référence pour le portage Swift de l'app iOS.

import { isNetworkError, offline, rememberEnabled, sessionStore } from './offline';

/** En-tête propre à l'application, exigé par le proxy (voir server/guard.mjs). */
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
  typeCompte: string; // "E" = élève, "1" = parent/famille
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

// ---------- appareil reconnu ----------
// Après la question de sécurité, EcoleDirecte renvoie cn/cv : les renvoyer (avec le même uuid)
// aux connexions suivantes fait reconnaître l'appareil, comme l'application officielle.
// Sans cela, chaque connexion est vue comme un nouvel appareil : question de sécurité et mail
// d'alerte à chaque fois. Gardé seulement si « Rester connecté » est coché, et conservé à la
// déconnexion (ce ne sont pas des identifiants : ils ne permettent pas de se connecter seuls).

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
    /* stockage indisponible */
  }
}

const faKey = (identifiant: string) => identifiant.trim().toLowerCase();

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
      // Hors ligne : dernière version gardée sur l'appareil (si « Rester connecté »).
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

  /** Données affichées depuis l'appareil faute de réseau (`since` : date de la copie). */
  onOffline?: (since: number) => void;
  readonly isDemo: boolean = false;

  /** Appelé quand EcoleDirecte signale une session expirée (520/525). */
  onExpired?: () => void;

  // ----- persistance de session (onglet courant uniquement, jamais le mot de passe) -----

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
      /* stockage indisponible : la session ne survivra pas au rechargement */
    }
  }

  /** Recrée un client à partir de la session de l'onglet, s'il y en a une. */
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
      /* ignoré */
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
    const headers: Record<string, string> = { 'Content-Type': 'application/x-www-form-urlencoded', [APP_HEADER]: '1' };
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
    const keep = rememberEnabled();
    // « Rester connecté » décoché : l'appareil n'est plus mémorisé.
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
    // Après la question de sécurité, cn/cv sont envoyés directement dans le corps.
    if (fa) Object.assign(body, { cn: fa.cn, cv: fa.cv });
    const json = await this.call<{ accounts: Account[] }>('login.awp', '', body, true);
    if (json.code === 250) {
      // Appareil plus reconnu (cn/cv périmés) : on les oublie, la question sera reposée.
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
      return {
        ...d,
        box: box.key,
        html: b64decode(d.content),
        files: (d.files ?? []).map((f: any) => ({ id: f.id, libelle: f.libelle ?? f.name ?? 'Pièce jointe', type: f.type })),
      } as MessageDetail;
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

  // ----- modules activés par l'établissement -----

  /**
   * Faux uniquement si EcoleDirecte indique explicitement que le module est désactivé
   * (pour l'élève choisi, ou pour le compte). Codes : VIE_SCOLAIRE, DOCUMENTS_ELEVE, CLOUD…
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

  // ----- vie scolaire -----

  async vieScolaire(eleveId: number) {
    return this.memo(`vs:${eleveId}`, async () => {
      const d = this.check(await this.call<VieScolaireData>(`eleves/${eleveId}/viescolaire.awp`, 'verbe=get', {}));
      return { absencesRetards: d.absencesRetards ?? [], sanctionsEncouragements: d.sanctionsEncouragements ?? [], parametrage: d.parametrage ?? {} };
    });
  }

  /** Carnet de correspondance : structure peu documentée, lue avec prudence. */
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

  /** `archive` : "" pour l'année en cours, "2024-2025" pour une année passée. */
  async documents(archive = ''): Promise<DocumentsData> {
    return this.memo(`docs:${archive}`, async () => {
      const q = `verbe=get&archive=${encodeURIComponent(archive)}`;
      let d: any;
      if (this.isParent) {
        // Compte famille : familledocuments ; à défaut, la route des élèves.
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

  // ----- téléchargement de fichiers -----

  /**
   * Télécharge un fichier EcoleDirecte (document, pièce jointe, fichier du cahier de textes, menu…).
   * Renvoie le contenu binaire ; EcoleDirecte répond en JSON en cas d'erreur.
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

  // ----- cahier de textes : contenu des séances -----

  /** Contenu des séances (et devoirs) d'une semaine, jour par jour. */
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

  // ----- informations de l'établissement -----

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

  // ----- ressources -----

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

  /** Cloud de l'élève (lecture seule). `folder` : identifiant du dossier, racine si absent. */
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
    /** Moyennes de la classe (si l'établissement les publie). */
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

export interface MessageFile {
  id: number;
  libelle: string;
  type?: string;
}

export interface MessageDetail extends MessageResume {
  html: string;
  files?: MessageFile[];
}

/** Fichier téléchargeable via telechargement.awp. `kind` absent = document administratif / bulletin. */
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
