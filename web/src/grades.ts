// Grade calculations, shared by the home screen, the Grades page and the simulator.
import type { Note, Periode } from './api/ed';
import { num } from './ui';

/** Difference from the class average, scaled to 20. */
export function vsClass(n: Note) {
  const v = noteOn20(n);
  const c = num(n.moyenneClasse);
  const sur = num(n.noteSur) || 20;
  if (isNaN(v) || isNaN(c) || n.nonSignificatif) return undefined;
  return v - (c / sur) * 20;
}

export function noteOn20(n: Note) {
  const v = num(n.valeur);
  const sur = num(n.noteSur) || 20;
  return isNaN(v) ? NaN : (v / sur) * 20;
}

/** Weighted average out of 20, excluding non-significant or non-numeric grades. */
export function moyenne(notes: Note[]): number {
  let total = 0;
  let coefs = 0;
  for (const n of notes) {
    const v = noteOn20(n);
    const c = num(n.coef) || 1;
    if (n.nonSignificatif || isNaN(v)) continue;
    total += v * c;
    coefs += c;
  }
  return coefs ? total / coefs : NaN;
}

export function currentPeriode(periodes: Periode[]) {
  const list = periodes.filter((p) => !p.annuel);
  return list.find((p) => !p.cloture) ?? list[list.length - 1];
}


/** Class average for a subject, from the grades (an approximation if the school doesn't publish it). */
export function classAverage(notes: Note[]): number {
  let total = 0;
  let coefs = 0;
  for (const n of notes) {
    const c = num(n.moyenneClasse);
    const sur = num(n.noteSur) || 20;
    const k = num(n.coef) || 1;
    if (n.nonSignificatif || isNaN(c)) continue;
    total += (c / sur) * 20 * k;
    coefs += k;
  }
  return coefs ? total / coefs : NaN;
}

export interface SimNote {
  id: number;
  codeMatiere: string;
  libelleMatiere: string;
  valeur: number;
  sur: number;
  coef: number;
}

/** Simulated grade in EcoleDirecte format, for calculations. */
export function simToNote(s: SimNote, codePeriode: string): Note {
  return {
    id: -s.id,
    devoir: 'Note simulée',
    codePeriode,
    codeMatiere: s.codeMatiere,
    libelleMatiere: s.libelleMatiere,
    valeur: String(s.valeur).replace('.', ','),
    noteSur: String(s.sur),
    coef: String(s.coef),
    date: '',
    nonSignificatif: false,
  };
}

/**
 * Effect of simulated grades. We compute the difference between the average recalculated with and
 * without the simulated grades, then apply it to the displayed average (the official one if any): the
 * result stays consistent with EcoleDirecte's figures even when its calculation differs slightly.
 */
export function simulate(notes: Note[], sims: Note[], coefs: Map<string, number>) {
  const bySubject = (list: Note[]) => {
    const m = new Map<string, Note[]>();
    for (const n of list) m.set(n.codeMatiere, [...(m.get(n.codeMatiere) ?? []), n]);
    return m;
  };
  const before = bySubject(notes);
  const after = bySubject([...notes, ...sims]);
  const subjectDelta = new Map<string, number>();
  for (const code of new Set(sims.map((s) => s.codeMatiere))) {
    const b = moyenne(before.get(code) ?? []);
    const a = moyenne(after.get(code) ?? []);
    subjectDelta.set(code, isNaN(b) ? a : a - b);
  }
  // Overall average: weighted by subject coefficients when they are known.
  const general = (m: Map<string, Note[]>) => {
    if (!coefs.size) return moyenne([...m.values()].flat());
    let t = 0;
    let c = 0;
    for (const [code, list] of m) {
      const v = moyenne(list);
      const k = coefs.get(code) ?? 1;
      if (isNaN(v)) continue;
      t += v * k;
      c += k;
    }
    return c ? t / c : NaN;
  };
  return { subjectDelta, generalDelta: general(after) - general(before), newSubjects: [...subjectDelta.keys()].filter((c) => !before.has(c)) };
}
