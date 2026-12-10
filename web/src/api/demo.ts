import { DEMO_FLAG } from './demoFlag';
// Mode démo : un compte parent fictif avec deux enfants et une année complète de données.
// Tout est généré dans le navigateur (aucun appel réseau), de façon déterministe
// et relative à la date du jour, pour que l'app paraisse « vivante » toute l'année.

import {
  EDClient,
  isoDate,
  schoolYear,
  type Account,
  type CloudNode,
  type Correspondance,
  type Cours,
  type DevoirResume,
  type DocumentsData,
  type EDDocument,
  type EspaceTravail,
  type FileRef,
  type Formulaire,
  type Manuel,
  type MenuSemaine,
  type PostIt,
  type VieScolaireData,
  type DevoirsJour,
  type Inbox,
  type MessageDetail,
  type MessageResume,
  type NotesData,
  type Note,
  type Periode,
} from './ed';

// ---------- utilitaires ----------

/** Générateur pseudo-aléatoire déterministe (mulberry32). */
function rng(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const hash = (s: string) => [...s].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) | 0, 7);
const pick = <T,>(r: () => number, arr: T[]) => arr[Math.floor(r() * arr.length)];
const fr = (n: number) => String(Math.round(n * 100) / 100).replace('.', ',');
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const wait = (ms = 180 + Math.random() * 220) => new Promise((r) => setTimeout(r, ms));

function b64encode(s: string) {
  const bytes = new TextEncoder().encode(s);
  let bin = '';
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin);
}

// ---------- référentiel ----------

interface Subject {
  code: string;
  libelle: string;
  color: string;
  prof: string;
  coef: number;
  devoirs: string[];
  evals: string[];
}

const SUBJECTS: Subject[] = [
  { code: 'FRANC', libelle: 'Français', color: '#6366f1', prof: 'Mme Lefèvre', coef: 4, devoirs: ['Lire le chapitre {n} du roman et noter trois citations.', 'Rédiger un paragraphe argumenté (15 lignes) sur le thème vu en classe.', 'Apprendre la leçon sur les propositions subordonnées.', 'Exercices {n} et {m} page {p} (conjugaison).'], evals: ['Dictée', 'Rédaction', 'Lecture analytique', 'Contrôle de grammaire', 'Récitation'] },
  { code: 'MATHS', libelle: 'Mathématiques', color: '#0ea5e9', prof: 'M. Martin', coef: 4, devoirs: ['Exercices {n}, {m} et {q} page {p}.', 'Apprendre les propriétés du chapitre sur les fonctions.', 'Terminer la fiche d’exercices sur les équations.', 'Revoir le théorème de Pythagore et sa réciproque.'], evals: ['Contrôle — fractions', 'Interrogation — calcul littéral', 'Devoir maison', 'Contrôle — géométrie', 'Évaluation — équations'] },
  { code: 'HG', libelle: 'Histoire-Géographie', color: '#f59e0b', prof: 'Mme Roy', coef: 3, devoirs: ['Apprendre les repères chronologiques du chapitre.', 'Compléter le croquis de la page {p}.', 'Réviser la leçon pour l’interrogation.', 'Préparer l’exposé en groupe (5 minutes).'], evals: ['Contrôle — la Révolution', 'Croquis', 'Interrogation — repères', 'Étude de document'] },
  { code: 'ANG', libelle: 'Anglais LV1', color: '#ec4899', prof: 'Mrs Clarke', coef: 3, devoirs: ['Learn the vocabulary list (p. {p}).', 'Write a short email to a pen friend (80 words).', 'Revise the past simple: irregular verbs.', 'Workbook exercises {n} and {m}.'], evals: ['Vocabulary test', 'Oral presentation', 'Listening test', 'Written test'] },
  { code: 'ESP', libelle: 'Espagnol LV2', color: '#ef4444', prof: 'Sra. García', coef: 2, devoirs: ['Aprender el vocabulario de la unidad {n}.', 'Conjuguer les verbes au présent (fiche).', 'Préparer une courte présentation orale.'], evals: ['Control de vocabulario', 'Expression orale', 'Compréhension écrite'] },
  { code: 'SVT', libelle: 'SVT', color: '#22c55e', prof: 'M. Petit', coef: 2, devoirs: ['Terminer le schéma légendé de la cellule.', 'Apprendre le bilan du chapitre {n}.', 'Exercice {n} page {p}.'], evals: ['Contrôle — la cellule', 'TP noté', 'Interrogation'] },
  { code: 'PC', libelle: 'Physique-Chimie', color: '#14b8a6', prof: 'Mme Dubois', coef: 2, devoirs: ['Revoir la loi d’Ohm et les unités.', 'Compte rendu du TP à rendre.', 'Exercices {n} et {m} page {p}.'], evals: ['Contrôle — circuits électriques', 'Compte rendu de TP', 'Interrogation — atomes'] },
  { code: 'TECH', libelle: 'Technologie', color: '#a855f7', prof: 'M. Bernard', coef: 1, devoirs: ['Finir le diaporama du projet.', 'Répondre au questionnaire en ligne.'], evals: ['Projet', 'Évaluation — algorithmique'] },
  { code: 'EPS', libelle: 'EPS', color: '#84cc16', prof: 'M. Garnier', coef: 2, devoirs: ['Prévoir une tenue de sport et une bouteille d’eau.'], evals: ['Course de demi-fond', 'Badminton', 'Gymnastique'] },
  { code: 'ARTS', libelle: 'Arts plastiques', color: '#f97316', prof: 'Mme Moreau', coef: 1, devoirs: ['Apporter le matériel de peinture.', 'Terminer la production commencée en classe.'], evals: ['Production plastique', 'Carnet de croquis'] },
  { code: 'MUS', libelle: 'Éducation musicale', color: '#d946ef', prof: 'M. Lambert', coef: 1, devoirs: ['Apprendre le chant (couplets 1 et 2).'], evals: ['Chant', 'Écoute commentée'] },
];
const SUB = Object.fromEntries(SUBJECTS.map((s) => [s.code, s]));

interface Child {
  id: number;
  prenom: string;
  nom: string;
  classe: string;
  /** niveau moyen par matière (sur 20) */
  level: Record<string, number>;
  /** emploi du temps type : jour (1=lundi) -> liste [début, fin, code, salle] */
  week: Record<number, [string, string, string, string][]>;
}

const CHILDREN: Child[] = [
  {
    id: 1001,
    prenom: 'Léo',
    nom: 'Martin',
    classe: '4e B',
    level: { FRANC: 13.2, MATHS: 16.4, HG: 12.1, ANG: 15.6, ESP: 10.4, SVT: 14, PC: 11.2, TECH: 15.5, EPS: 15, ARTS: 16.8, MUS: 14 },
    week: {
      1: [['08:00', '09:00', 'TECH', 'C07'], ['09:00', '10:00', 'MATHS', 'B12'], ['10:15', '11:15', 'FRANC', 'B04'], ['11:15', '12:15', 'ANG', 'B10'], ['13:45', '14:45', 'HG', 'A03'], ['14:45', '15:45', 'SVT', 'Labo 1']],
      2: [['08:00', '10:00', 'EPS', 'Gymnase'], ['10:15', '11:15', 'MATHS', 'B12'], ['11:15', '12:15', 'ESP', 'B08'], ['13:45', '14:45', 'FRANC', 'B04'], ['14:45', '15:45', 'PC', 'Labo 2'], ['16:00', '17:00', 'MUS', 'Salle de musique']],
      3: [['08:00', '09:00', 'ANG', 'B10'], ['09:00', '10:00', 'HG', 'A03'], ['10:15', '11:15', 'MATHS', 'B12'], ['11:15', '12:15', 'FRANC', 'B04']],
      4: [['08:00', '09:00', 'PC', 'Labo 2'], ['09:00', '10:00', 'ESP', 'B08'], ['10:15', '11:15', 'SVT', 'Labo 1'], ['11:15', '12:15', 'MATHS', 'B12'], ['13:45', '15:45', 'ARTS', 'Arts'], ['16:00', '17:00', 'HG', 'A03']],
      5: [['08:00', '09:00', 'FRANC', 'B04'], ['09:00', '10:00', 'ANG', 'B10'], ['10:15', '11:15', 'TECH', 'C07'], ['11:15', '12:15', 'ESP', 'B08'], ['13:45', '15:45', 'EPS', 'Stade'], ['16:00', '17:00', 'HG', 'A03']],
    },
  },
  {
    id: 1002,
    prenom: 'Zoé',
    nom: 'Martin',
    classe: '6e A',
    level: { FRANC: 16.3, MATHS: 12.6, HG: 15.4, ANG: 17.1, SVT: 15.2, PC: 13.3, TECH: 13, EPS: 13.5, ARTS: 17.5, MUS: 16.2 },
    week: {
      1: [['08:00', '09:00', 'FRANC', 'A01'], ['09:00', '10:00', 'ANG', 'B10'], ['10:15', '11:15', 'MATHS', 'B11'], ['11:15', '12:15', 'SVT', 'Labo 1'], ['13:45', '15:45', 'EPS', 'Gymnase']],
      2: [['08:00', '09:00', 'MATHS', 'B11'], ['09:00', '10:00', 'HG', 'A02'], ['10:15', '11:15', 'FRANC', 'A01'], ['11:15', '12:15', 'MUS', 'Salle de musique'], ['13:45', '14:45', 'TECH', 'C07'], ['14:45', '15:45', 'ANG', 'B10']],
      3: [['08:00', '09:00', 'HG', 'A02'], ['09:00', '10:00', 'MATHS', 'B11'], ['10:15', '12:15', 'ARTS', 'Arts']],
      4: [['08:00', '09:00', 'ANG', 'B10'], ['09:00', '10:00', 'FRANC', 'A01'], ['10:15', '11:15', 'PC', 'Labo 2'], ['11:15', '12:15', 'MATHS', 'B11'], ['13:45', '14:45', 'HG', 'A02'], ['14:45', '15:45', 'SVT', 'Labo 1']],
      5: [['08:00', '09:00', 'MATHS', 'B11'], ['09:00', '10:00', 'FRANC', 'A01'], ['10:15', '11:15', 'ANG', 'B10'], ['11:15', '12:15', 'TECH', 'C07'], ['13:45', '15:45', 'EPS', 'Stade']],
    },
  },
];

// ---------- périodes ----------

function periodesFor(today: Date) {
  const [y1, y2] = schoolYear(today).split('-').map(Number);
  return [
    { id: 'A001', label: '1er trimestre', start: new Date(y1, 8, 1), end: new Date(y1, 11, 18) },
    { id: 'A002', label: '2e trimestre', start: new Date(y2, 0, 5), end: new Date(y2, 2, 20) },
    { id: 'A003', label: '3e trimestre', start: new Date(y2, 2, 23), end: new Date(y2, 6, 3) },
  ];
}

// ---------- génération ----------

function genNotes(child: Child, today: Date): NotesData {
  const r = rng(child.id);
  const periods = periodesFor(today);
  const notes: Note[] = [];
  let id = child.id * 1000;
  for (const s of SUBJECTS) {
    const level = child.level[s.code];
    if (level === undefined) continue;
    for (const p of periods) {
      const count = 3 + Math.floor(r() * 3) + (s.coef >= 3 ? 1 : 0);
      for (let i = 0; i < count; i++) {
        const span = +p.end - +p.start;
        let date = new Date(+p.start + span * ((i + 0.5 + (r() - 0.5) * 0.6) / count));
        while (date.getDay() === 0 || date.getDay() === 6) date = addDays(date, 1);
        if (date > today) continue;
        const sur = r() < 0.18 ? 10 : 20;
        const trend = (i / count - 0.5) * (r() * 2 - 0.6); // légère progression
        const raw = Math.max(2, Math.min(20, level + trend + (r() - 0.5) * 6.5));
        const v = Math.round((raw * sur) / 20 * 2) / 2;
        const abs = r() < 0.03;
        notes.push({
          id: id++,
          devoir: pick(r, s.evals),
          codePeriode: p.id,
          codeMatiere: s.code,
          libelleMatiere: s.libelle,
          valeur: abs ? 'Abs' : fr(v),
          noteSur: String(sur),
          coef: r() < 0.3 ? '2' : '1',
          date: isoDate(date),
          dateSaisie: isoDate(addDays(date, 2)),
          nonSignificatif: !abs && r() < 0.04,
          moyenneClasse: fr(Math.round((12.2 + (r() - 0.5) * 3) * (sur / 20) * 10) / 10),
        });
      }
    }
  }

  const avgOf = (list: Note[]) => {
    let t = 0;
    let c = 0;
    for (const n of list) {
      const v = parseFloat(n.valeur.replace(',', '.'));
      if (isNaN(v) || n.nonSignificatif) continue;
      const k = parseFloat(n.coef);
      t += (v / parseFloat(n.noteSur)) * 20 * k;
      c += k;
    }
    return c ? t / c : NaN;
  };

  const periodes: Periode[] = periods.map((p) => {
    const inP = notes.filter((n) => n.codePeriode === p.id);
    const disciplines = SUBJECTS.filter((s) => child.level[s.code] !== undefined)
      .map((s) => ({ codeMatiere: s.code, discipline: s.libelle, coef: s.coef, moyenne: avgOf(inP.filter((n) => n.codeMatiere === s.code)) }))
      .filter((d) => !isNaN(d.moyenne));
    const gen = disciplines.reduce((a, d) => a + d.moyenne * d.coef, 0) / (disciplines.reduce((a, d) => a + d.coef, 0) || 1);
    // Moyennes de classe fictives, stables d'un affichage à l'autre.
    const cls = (code: string) => {
      const x = rng(hash(`${child.id}:${p.id}:${code}`));
      const avg = 11.4 + x() * 2.6;
      return { moyenneClasse: fr(Math.round(avg * 100) / 100), moyenneMin: fr(Math.round((avg - 5 - x() * 2) * 100) / 100), moyenneMax: fr(Math.round(Math.min(19.5, avg + 5 + x() * 2) * 100) / 100) };
    };
    return {
      idPeriode: p.id,
      periode: p.label,
      cloture: today > p.end,
      ensembleMatieres: disciplines.length
        ? {
            moyenneGenerale: fr(gen),
            ...cls('GEN'),
            disciplines: disciplines.map((d) => ({ ...d, moyenne: fr(d.moyenne), ...cls(d.codeMatiere) })),
          }
        : undefined,
    };
  });
  return { notes, periodes };
}

function genEdt(child: Child, debut: Date, fin: Date): Cours[] {
  const out: Cours[] = [];
  let id = 1;
  for (let d = new Date(debut); d <= fin; d = addDays(d, 1)) {
    const slots = child.week[d.getDay()];
    if (!slots) continue;
    const day = isoDate(d);
    const r = rng(hash(day) ^ child.id);
    slots.forEach(([s, e, code, salle]) => {
      const sub = SUB[code];
      const roll = r();
      out.push({
        id: id++,
        text: sub.libelle,
        matiere: sub.libelle,
        codeMatiere: code,
        typeCours: 'COURS',
        start_date: `${day} ${s}`,
        end_date: `${day} ${e}`,
        color: sub.color,
        prof: sub.prof,
        salle: roll > 0.9 && roll < 0.95 ? 'CDI' : salle,
        isAnnule: roll >= 0.95,
        isModifie: roll > 0.9 && roll < 0.95,
      });
    });
  }
  return out;
}

function fill(t: string, r: () => number) {
  return t
    .replace('{n}', String(1 + Math.floor(r() * 12)))
    .replace('{m}', String(13 + Math.floor(r() * 10)))
    .replace('{q}', String(24 + Math.floor(r() * 8)))
    .replace('{p}', String(40 + Math.floor(r() * 180)));
}

interface DemoHomework extends DevoirResume {
  contenu: string;
}

function genDevoirs(child: Child, today: Date): Record<string, DemoHomework[]> {
  const out: Record<string, DemoHomework[]> = {};
  let id = child.id * 100;
  for (let i = 0; i <= 15; i++) {
    const d = addDays(today, i);
    const slots = child.week[d.getDay()];
    if (!slots) continue;
    const day = isoDate(d);
    const r = rng(hash(day) ^ (child.id * 7));
    const codes = [...new Set(slots.map((s) => s[2]))].filter((c) => r() < 0.45).slice(0, 3);
    if (!codes.length) continue;
    out[day] = codes.map((code) => {
      const sub = SUB[code];
      const interro = r() < 0.18 && code !== 'EPS';
      const texte = interro ? `Contrôle : ${pick(r, sub.evals).toLowerCase()}. Réviser la leçon et les exercices faits en classe.` : fill(pick(r, sub.devoirs), r);
      return {
        idDevoir: id++,
        matiere: sub.libelle,
        codeMatiere: code,
        aFaire: true,
        donneLe: isoDate(addDays(d, -(2 + Math.floor(r() * 6)))),
        effectue: i <= 2 ? r() < 0.5 : r() < 0.15,
        interrogation: interro,
        contenu: `<p>${texte}</p>`,
      };
    });
  }
  return out;
}

const MESSAGES: { box: 'F' | 'E1001' | 'E1002'; from: string; subject: string; daysAgo: number; hour: string; read: boolean; body: string; files?: { id: number; libelle: string }[] }[] = [
  { box: 'E1001', from: 'Mme Lefèvre', subject: 'Sortie au musée jeudi prochain', daysAgo: 0, hour: '08:12', read: false, body: '<p>Bonjour Léo,</p><p>La classe de 4e B se rendra au musée des Beaux-Arts <strong>jeudi prochain</strong>. Départ à 8 h 30 devant le collège, retour vers 16 h.</p><p>Pense à rapporter l’autorisation signée avant lundi et à prévoir un pique-nique.</p><p>Mme Lefèvre</p>', files: [{ id: 9101, libelle: 'Autorisation de sortie — musée.pdf' }] },
  { box: 'F', from: 'Vie scolaire', subject: 'Réunion parents-professeurs', daysAgo: 1, hour: '17:02', read: false, body: '<p>Madame, Monsieur,</p><p>Les rencontres parents-professeurs auront lieu <strong>mardi et jeudi prochains</strong>, de 16 h 30 à 19 h 30. Les créneaux sont à réserver dans l’espace « Rendez-vous ».</p><p>La Vie scolaire</p>' },
  { box: 'E1002', from: 'Mme Moreau', subject: 'Matériel pour l’atelier peinture', daysAgo: 1, hour: '12:40', read: false, body: '<p>Bonjour Zoé,</p><p>Pour l’atelier de mercredi, apporte une blouse ou un vieux tee-shirt, ainsi que tes pinceaux.</p><p>Mme Moreau</p>' },
  { box: 'E1001', from: 'M. Martin', subject: 'Calculatrice obligatoire demain', daysAgo: 2, hour: '19:45', read: true, body: '<p>Bonsoir,</p><p>La calculatrice sera indispensable pour le contrôle de demain. Pensez à vérifier les piles !</p><p>M. Martin</p>' },
  { box: 'F', from: 'Administration', subject: 'Photos de classe', daysAgo: 4, hour: '10:40', read: true, body: '<p>Bonjour,</p><p>Les photos de classe seront prises la semaine prochaine. Les bons de commande seront remis aux élèves.</p><p>L’administration</p>' },
  { box: 'E1002', from: 'Mrs Clarke', subject: 'Well done on your presentation!', daysAgo: 5, hour: '16:15', read: true, body: '<p>Dear Zoé,</p><p>Your presentation about your favourite animal was excellent. Keep up the good work!</p><p>Mrs Clarke</p>' },
  { box: 'F', from: 'M. Garnier', subject: 'Résultats du cross du collège', daysAgo: 7, hour: '15:21', read: true, body: '<p>Bravo à tous les participants du cross !</p><p>Le classement complet est affiché dans le hall. Les trois premiers de chaque catégorie sont qualifiés pour l’épreuve départementale.</p><p>M. Garnier</p>' },
  { box: 'F', from: 'Intendance', subject: 'Menus de la cantine du mois', daysAgo: 9, hour: '09:00', read: true, body: '<p>Bonjour,</p><p>Les menus du mois sont disponibles. Un repas à thème « saveurs d’Italie » est prévu en fin de mois.</p><p>Le service de restauration</p>', files: [{ id: 9102, libelle: 'Menus du mois.pdf' }] },
  { box: 'E1001', from: 'Mme Roy', subject: 'Groupes pour les exposés', daysAgo: 11, hour: '18:20', read: true, body: '<p>Bonjour,</p><p>Tu es dans le groupe 3 avec Inès et Hugo. Sujet : <em>la révolution industrielle en France</em>. Passage dans trois semaines.</p><p>Mme Roy</p>' },
  { box: 'F', from: 'Mrs Clarke', subject: 'Échange linguistique : réunion d’information', daysAgo: 12, hour: '12:30', read: true, body: '<p>Dear parents,</p><p>Une réunion d’information sur l’échange avec notre collège partenaire en Angleterre aura lieu vendredi à 18 h en salle polyvalente.</p><p>Best regards,<br>Mrs Clarke</p>' },
  { box: 'E1002', from: 'Vie scolaire', subject: 'Carnet de liaison oublié', daysAgo: 14, hour: '08:35', read: true, body: '<p>Bonjour Zoé,</p><p>Ton carnet de liaison a été retrouvé au CDI. Tu peux venir le chercher au bureau de la Vie scolaire.</p>' },
  { box: 'F', from: 'Infirmerie', subject: 'Campagne de vaccination', daysAgo: 15, hour: '11:05', read: true, body: '<p>Madame, Monsieur,</p><p>Une campagne de vaccination facultative est organisée au collège. Le formulaire de consentement est à rapporter avant la fin du mois.</p><p>L’infirmière scolaire</p>', files: [{ id: 9103, libelle: 'Formulaire de consentement.pdf' }] },
  { box: 'F', from: 'Principal', subject: 'Bienvenue à tous', daysAgo: 30, hour: '08:00', read: true, body: '<p>Madame, Monsieur,</p><p>Toute l’équipe du collège vous souhaite une excellente année scolaire. Consultez régulièrement cet espace pour suivre la scolarité de votre enfant.</p><p>Le principal</p>' },
];

// ---------- contenu des séances ----------

const SEANCES: Record<string, string[]> = {
  FRANC: ['Lecture analytique de l’extrait {n} du roman : relevé des procédés d’écriture.', 'Leçon : les propositions subordonnées relatives, exercices d’application.', 'Correction de la rédaction et méthode du paragraphe argumenté.'],
  MATHS: ['Chapitre {n} — calcul littéral : développer et factoriser. Exercices {m} et {q} faits en classe.', 'Activité d’introduction aux fonctions, puis trace écrite.', 'Correction du devoir maison et rappels sur le théorème de Pythagore.'],
  HG: ['La Révolution française : les grandes étapes (1789-1799). Frise chronologique.', 'Croquis : les espaces productifs en France, légende à compléter.', 'Étude de document : la Déclaration des droits de l’homme et du citoyen.'],
  ANG: ['Unit {n}: past simple vs present perfect. Oral practice in pairs.', 'Listening: a trip to London. Vocabulary of transport.', 'Reading comprehension and new vocabulary list.'],
  ESP: ['Unidad {n}: la rutina diaria. Verbos reflexivos.', 'Compréhension orale : une vidéo sur Madrid.', 'Expression orale : se présenter et présenter sa famille.'],
  SVT: ['La cellule : observation au microscope et schéma légendé.', 'Bilan du chapitre {n} : la nutrition des organes.', 'TP : mise en évidence de la respiration des levures.'],
  PC: ['Circuits électriques : montage en série et en dérivation (TP).', 'La loi d’Ohm : mesures et tracé de la caractéristique.', 'Les atomes et les molécules : modèles moléculaires.'],
  TECH: ['Projet : conception du prototype, répartition des tâches.', 'Algorithmique : boucles et conditions sur Scratch.'],
  EPS: ['Demi-fond : travail d’allure, 3 × 6 minutes.', 'Badminton : service et déplacements.'],
  ARTS: ['Production plastique : la couleur et la lumière.', 'Analyse d’œuvre : les impressionnistes.'],
  MUS: ['Apprentissage du chant (couplet 1).', 'Écoute commentée : la musique baroque.'],
};

function genSeances(child: Child, date: Date): DevoirsJour['matieres'] {
  const slots = child.week[date.getDay()];
  if (!slots) return [];
  const day = isoDate(date);
  const r = rng(hash(`seance-${day}`) ^ child.id);
  const seen = new Set<string>();
  return slots
    .filter(([, , code]) => (seen.has(code) ? false : (seen.add(code), true)))
    .filter(() => r() < 0.8)
    .map(([, , code], i) => {
      const sub = SUB[code];
      const withDoc = r() < 0.3;
      return {
        id: child.id * 10000 + Number(day.replace(/-/g, '').slice(4)) * 10 + i,
        matiere: sub.libelle,
        codeMatiere: code,
        nomProf: sub.prof,
        contenuDeSeance: {
          contenu: b64encode(`<p>${fill(pick(r, SEANCES[code] ?? ['Cours et exercices.']), r)}</p>`),
          documents: withDoc ? [{ id: 70000 + Math.floor(r() * 9999), libelle: `${sub.libelle} — trace écrite.pdf`, taille: 90_000 + Math.floor(r() * 400_000) }] : [],
        },
      };
    });
}

// ---------- vie scolaire ----------

function genVieScolaire(child: Child, today: Date): VieScolaireData {
  const d = (n: number) => isoDate(addDays(today, -n));
  const disp = (n: number) => addDays(today, -n).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
  if (child.id === 1001)
    return {
      absencesRetards: [
        { id: 1, typeElement: 'Absence', date: d(3), displayDate: `le ${disp(3)} de 08:00 à 12:15`, libelle: '1 demi-journée', motif: '', justifie: false, justifieEd: true },
        { id: 2, typeElement: 'Retard', date: d(8), displayDate: `le ${disp(8)} à 08:12`, libelle: '12 minutes', motif: 'Transport', justifie: true },
        { id: 3, typeElement: 'Absence', date: d(24), displayDate: `du ${disp(25)} au ${disp(24)}`, libelle: '4 demi-journées', motif: 'Maladie', justifie: true },
        { id: 4, typeElement: 'Retard', date: d(40), displayDate: `le ${disp(40)} à 13:52`, libelle: '7 minutes', motif: '', justifie: false },
        { id: 5, typeElement: 'Retard', date: d(55), displayDate: `le ${disp(55)} à 08:05`, libelle: '5 minutes', motif: 'Rendez-vous médical', justifie: true },
      ],
      sanctionsEncouragements: [
        { id: 11, typeElement: 'Punition', date: d(12), libelle: 'Retenue', motif: 'Travail non fait à plusieurs reprises', par: 'M. Martin', aFaire: 'Exercices de calcul littéral', dateDeroulement: `${disp(9)} de 15:45 à 16:45` },
        { id: 12, typeElement: 'Encouragement', date: d(30), libelle: 'Félicitations', motif: 'Excellent projet en technologie', par: 'M. Bernard' },
      ],
      parametrage: { sanctionsVisible: true, encouragementsVisible: true, justificationEnLigne: true },
    };
  return {
    absencesRetards: [
      { id: 21, typeElement: 'Absence', date: d(16), displayDate: `le ${disp(16)} de 13:45 à 15:45`, libelle: '1 demi-journée', motif: 'Rendez-vous médical', justifie: true },
      { id: 22, typeElement: 'Retard', date: d(35), displayDate: `le ${disp(35)} à 08:09`, libelle: '9 minutes', motif: '', justifie: true },
    ],
    sanctionsEncouragements: [
      { id: 31, typeElement: 'Encouragement', date: d(6), libelle: 'Encouragements', motif: 'Très bonne participation à l’oral', par: 'Mrs Clarke' },
      { id: 32, typeElement: 'Encouragement', date: d(45), libelle: 'Tableau d’honneur', motif: 'Travail sérieux et régulier', par: 'Conseil de classe' },
    ],
    parametrage: { sanctionsVisible: true, encouragementsVisible: true, justificationEnLigne: true },
  };
}

// ---------- documents ----------

function genDocuments(archive: string, today: Date): DocumentsData {
  const year = archive || schoolYear(today);
  const [y1, y2] = year.split('-').map(Number);
  const iso = (y: number, m: number, day: number) => isoDate(new Date(y, m, day));
  let id = 3000 + y1 * 10 - 20000;
  const doc = (libelle: string, date: string, idEleve?: number, extra: Partial<EDDocument> = {}): EDDocument => ({ id: id++, libelle, date, idEleve, type: 'Doc', ...extra });
  const out: DocumentsData = { notes: [], viescolaire: [], administratifs: [], factures: [], inscriptions: [] };
  for (const c of CHILDREN) {
    out.viescolaire.push(doc(`Certificat de scolarité ${year} — ${c.prenom}`, iso(y1, 8, 5), c.id));
    if (archive) {
      out.notes.push(doc(`Bulletin du 1er trimestre — ${c.prenom}`, iso(y1, 11, 20), c.id, { type: 'Note' }));
      out.notes.push(doc(`Bulletin du 2e trimestre — ${c.prenom}`, iso(y2, 2, 28), c.id, { type: 'Note' }));
      out.notes.push(doc(`Bulletin du 3e trimestre — ${c.prenom}`, iso(y2, 5, 30), c.id, { type: 'Note' }));
    } else {
      out.notes.push(doc(`Relevé de notes intermédiaire — ${c.prenom}`, isoDate(addDays(today, -20)), c.id, { type: 'Note' }));
    }
  }
  out.administratifs.push(doc('Règlement intérieur', iso(y1, 8, 2)), doc('Calendrier des conseils de classe', iso(y1, 9, 1)));
  if (!archive) out.administratifs.push(doc('Autorisation de sortie — musée des Beaux-Arts', isoDate(addDays(today, -1)), 1001, { signatureDemandee: true }));
  const months = archive ? [8, 9, 10, 11, 0, 1, 2, 3, 4, 5] : [8, 9, 10].filter((m) => new Date(y1, m + 1, 5) <= today);
  for (const m of months) {
    const y = m >= 8 ? y1 : y2;
    out.factures.push(doc(`Facture restauration — ${new Date(y, m, 1).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })}`, iso(m === 11 ? y + 1 : y, (m + 1) % 12, 5)));
  }
  return out;
}

// ---------- fichiers PDF de démonstration ----------

/** Petit PDF valide (une page de texte), pour que les téléchargements de la démo fonctionnent. */
function demoPdf(title: string, lines: string[]): Blob {
  const ascii = (t: string) =>
    t
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[’‘]/g, "'")
      .replace(/[—–]/g, '-')
      .replace(/[^\x20-\x7e]/g, '')
      .replace(/([\\()])/g, '\\$1');
  const text = [`BT /F1 20 Tf 60 770 Td (${ascii(title)}) Tj ET`, ...lines.map((l, i) => `BT /F1 12 Tf 60 ${730 - i * 20} Td (${ascii(l)}) Tj ET`)].join('\n');
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
    `<< /Length ${text.length} >>\nstream\n${text}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [];
  objs.forEach((o, i) => {
    offsets.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  pdf += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return new Blob([pdf], { type: 'application/pdf' });
}

// ---------- cloud ----------

const CLOUD: Record<number, CloudNode> = {
  1001: {
    type: 'folder',
    libelle: '/',
    id: '\\DEMO\\E\\1001',
    children: [
      { type: 'folder', libelle: 'Projet technologie', id: '\\DEMO\\E\\1001\\Projet technologie', date: '2026-11-28 17:40:00', children: [
        { type: 'file', libelle: 'Cahier des charges.pdf', id: '\\DEMO\\E\\1001\\Projet technologie\\Cahier des charges.pdf', date: '2026-11-20 18:02:00', taille: 245_760 },
        { type: 'file', libelle: 'Planning du projet.pdf', id: '\\DEMO\\E\\1001\\Projet technologie\\Planning du projet.pdf', date: '2026-11-28 17:40:00', taille: 98_304 },
      ] },
      { type: 'folder', libelle: 'Exposé histoire', id: '\\DEMO\\E\\1001\\Exposé histoire', date: '2026-12-02 19:15:00', children: [
        { type: 'file', libelle: 'Plan de l’exposé.pdf', id: '\\DEMO\\E\\1001\\Exposé histoire\\Plan.pdf', date: '2026-12-02 19:15:00', taille: 61_440 },
      ] },
      { type: 'file', libelle: 'Fiche de révision — fractions.pdf', id: '\\DEMO\\E\\1001\\Fiche fractions.pdf', date: '2026-10-14 20:11:00', taille: 143_360 },
    ],
  },
  1002: {
    type: 'folder',
    libelle: '/',
    id: '\\DEMO\\E\\1002',
    children: [{ type: 'file', libelle: 'Poème — Liberté.pdf', id: '\\DEMO\\E\\1002\\Poeme.pdf', date: '2026-11-18 18:30:00', taille: 52_224 }],
  },
};

function findNode(n: CloudNode, id: string): CloudNode | undefined {
  if (n.id === id) return n;
  for (const c of n.children ?? []) {
    const f = findNode(c, id);
    if (f) return f;
  }
  return undefined;
}

// ---------- client démo ----------

export class DemoClient extends EDClient {
  readonly isDemo: boolean = true;
  private today = new Date();

  static readonly FLAG = DEMO_FLAG;

  constructor() {
    super();
    this.account = {
      id: 9000,
      typeCompte: '1',
      prenom: 'Claire',
      nom: 'Martin',
      nomEtablissement: 'Collège Les Oliviers (démo)',
      profile: { eleves: CHILDREN.map((c) => ({ id: c.id, prenom: c.prenom, nom: c.nom, classe: { libelle: c.classe } })) },
    } satisfies Account;
  }

  async login(): Promise<'ok' | '2fa'> {
    await wait(500);
    try {
      sessionStorage.setItem(DemoClient.FLAG, '1');
    } catch {
      /* ignoré */
    }
    return 'ok';
  }


  private child(id: number) {
    return CHILDREN.find((c) => c.id === id) ?? CHILDREN[0];
  }

  async notes(eleveId: number) {
    await wait();
    return genNotes(this.child(eleveId), this.today);
  }

  async emploiDuTemps(eleveId: number, debut: Date, fin: Date) {
    await wait();
    return genEdt(this.child(eleveId), debut, fin);
  }

  private withOverrides(all: Record<string, DemoHomework[]>) {
    const o = this.doneOverrides();
    for (const list of Object.values(all)) for (const d of list) if (d.idDevoir in o) d.effectue = o[d.idDevoir];
    return all;
  }

  async devoirs(eleveId: number) {
    await wait();
    const all = this.withOverrides(genDevoirs(this.child(eleveId), new Date(this.today.getFullYear(), this.today.getMonth(), this.today.getDate())));
    return Object.fromEntries(Object.entries(all).map(([d, list]) => [d, list.map(({ contenu: _c, ...rest }) => rest)]));
  }

  async devoirsDuJour(eleveId: number, date: string): Promise<DevoirsJour> {
    await wait();
    return this.dayData(eleveId, date);
  }

  async seances(eleveId: number, days: string[]) {
    await wait(300);
    return Object.fromEntries(days.map((d) => [d, this.dayData(eleveId, d)]));
  }

  private dayData(eleveId: number, date: string): DevoirsJour {
    const all = this.withOverrides(genDevoirs(this.child(eleveId), new Date(this.today.getFullYear(), this.today.getMonth(), this.today.getDate())));
    const day = new Date(`${date}T12:00:00`);
    const seances = day <= this.today ? genSeances(this.child(eleveId), day) : [];
    const devoirs = (all[date] ?? []).map((d) => ({
      id: d.idDevoir,
      matiere: d.matiere,
      codeMatiere: d.codeMatiere,
      nomProf: SUB[d.codeMatiere].prof,
      interrogation: d.interrogation,
      aFaire: {
        idDevoir: d.idDevoir,
        contenu: b64encode(d.contenu),
        effectue: d.effectue,
        donneLe: d.donneLe,
        // Une fiche jointe pour certains devoirs
        documents: d.idDevoir % 3 === 0 ? [{ id: 80000 + d.idDevoir, libelle: `Fiche — ${d.matiere}.pdf`, taille: 120_000 + (d.idDevoir % 7) * 31_000 }] : [],
      },
    }));
    return { date, matieres: [...devoirs, ...seances] };
  }

  // Devoirs cochés/décochés pendant la démo (conservés dans l'onglet).
  private static DONE_KEY = 'ed-demo-done';
  private doneOverrides(): Record<string, boolean> {
    try {
      return JSON.parse(sessionStorage.getItem(DemoClient.DONE_KEY) ?? '{}');
    } catch {
      return {};
    }
  }

  async setDevoirFait(eleveId: number, idDevoir: number, fait: boolean) {
    await wait(250);
    const o = this.doneOverrides();
    o[idDevoir] = fait;
    try {
      sessionStorage.setItem(DemoClient.DONE_KEY, JSON.stringify(o));
    } catch {
      /* ignoré */
    }
    await this.patchDevoirCache(eleveId, idDevoir, fait);
  }

  private readIds = new Set<number>();

  private messageList() {
    return MESSAGES.map((m, i) => {
      const d = addDays(this.today, -m.daysAgo);
      const id = 500 + i;
      return { id, box: m.box, subject: m.subject, date: `${isoDate(d)} ${m.hour}`, read: m.read || this.readIds.has(id), from: { name: m.from }, body: m.body, files: m.files ?? [] };
    });
  }

  async messages(): Promise<Inbox> {
    await wait();
    return {
      items: this.messageList().map(({ body: _b, ...m }) => m as MessageResume),
      boxes: this.mailboxes(),
      unavailable: [],
    };
  }

  async message(m: MessageResume): Promise<MessageDetail> {
    await wait();
    const x = this.messageList().find((y) => y.id === m.id)!;
    this.readIds.add(m.id);
    m.read = true;
    const { body, ...rest } = x;
    return { ...rest, read: true, html: body };
  }

  // ----- nouvelles rubriques -----

  moduleEnabled() {
    return true;
  }

  async vieScolaire(eleveId: number) {
    await wait();
    return genVieScolaire(this.child(eleveId), this.today);
  }

  async carnet(eleveId: number): Promise<Correspondance[]> {
    await wait();
    if (eleveId !== 1001) return [];
    return [
      { id: 1, date: isoDate(addDays(this.today, -6)), titre: 'Oubli de matériel', auteur: 'Mme Moreau', html: '<p>Léo a oublié son matériel d’arts plastiques pour la deuxième fois ce mois-ci.</p>' },
    ];
  }

  async documents(archive = '') {
    await wait();
    return genDocuments(archive, this.today);
  }

  async download(f: FileRef): Promise<Blob> {
    await wait(400);
    return demoPdf(f.name.replace(/\.pdf$/i, ''), [
      'Document de demonstration - Mon Ecole',
      'Compte fictif : aucune donnee reelle.',
      `Genere le ${this.today.toLocaleDateString('fr-FR')}.`,
    ]);
  }

  async infos(): Promise<PostIt[]> {
    await wait();
    const fmt = (n: number) => addDays(this.today, n).toLocaleDateString('fr-FR');
    return [
      { id: 1, type: 'info', html: '<p><strong>Rencontres parents-professeurs</strong> : mardi et jeudi prochains, de 16 h 30 à 19 h 30. Les créneaux sont à réserver dans l’espace Rendez-vous d’EcoleDirecte.</p>', debut: fmt(-1), fin: fmt(8), auteur: 'Vie scolaire' },
      { id: 2, type: 'info', html: '<p>Les cours se terminent le vendredi précédant les vacances à 16 h 30. Bonnes fêtes de fin d’année à toutes les familles.</p>', debut: fmt(-3), fin: fmt(10), auteur: 'Direction' },
    ];
  }

  async manuels(eleveId: number): Promise<Manuel[]> {
    await wait();
    const c = this.child(eleveId);
    const niveau = c.classe.split(' ')[0];
    return [
      { libelle: `Mathématiques ${niveau}`, editeur: 'Éditions Démo', disciplines: ['Mathématiques'] },
      { libelle: `Français ${niveau} — Livre unique`, editeur: 'Éditions Démo', disciplines: ['Français'] },
      { libelle: `Physique-Chimie cycle 4`, editeur: 'Éditions Démo', disciplines: ['Physique-Chimie'] },
    ];
  }

  async formulaires(eleveId: number): Promise<Formulaire[]> {
    await wait();
    return [
      { id: 1, titre: 'Sondage — sortie de fin d’année', intro: 'Merci d’indiquer la destination préférée pour la sortie de fin d’année.', cree: isoDate(addDays(this.today, -4)), fini: '', questions: 3 },
      { id: 2, titre: `Fiche d’urgence ${schoolYear(this.today)}`, intro: 'Coordonnées des personnes à prévenir en cas d’urgence.', cree: isoDate(addDays(this.today, -90)), fini: `${isoDate(addDays(this.today, -85))} 20:14:00`, questions: eleveId === 1001 ? 8 : 8 },
    ];
  }

  async menus(): Promise<MenuSemaine[]> {
    await wait();
    const monday = addDays(this.today, -((this.today.getDay() + 6) % 7));
    const label = (d: Date) => `Menus du ${d.getDate()} au ${addDays(d, 4).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}`;
    const week = (d: Date) => Math.ceil(((+d - +new Date(d.getFullYear(), 0, 1)) / 86_400_000 + 1) / 7);
    return [
      { semaine: week(monday), docs: [{ id: 501, libelle: label(monday) }] },
      { semaine: week(addDays(monday, 7)), docs: [{ id: 502, libelle: label(addDays(monday, 7)) }] },
    ];
  }

  async espacesTravail(eleveId: number): Promise<EspaceTravail[]> {
    await wait();
    return eleveId === 1001
      ? [
          { id: 1, titre: 'Club robotique', resume: 'Construction et programmation de robots, le mardi midi.', nbMembres: 18, estMembre: true, creePar: 'M. Bernard' },
          { id: 2, titre: 'Atelier théâtre', resume: 'Préparation du spectacle de fin d’année.', nbMembres: 24, estMembre: false, creePar: 'Mme Lefèvre' },
        ]
      : [{ id: 3, titre: 'Chorale du collège', resume: 'Répétitions le jeudi de 12 h 30 à 13 h 30.', nbMembres: 31, estMembre: true, creePar: 'M. Lambert' }];
  }

  async cloud(eleveId: number, folder?: string): Promise<CloudNode> {
    await wait();
    const root = CLOUD[eleveId] ?? CLOUD[1001];
    return (folder && findNode(root, folder)) || root;
  }
}
