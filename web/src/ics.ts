// Export au format iCalendar (.ics) : emploi du temps et contrôles, à importer dans
// Google Agenda, Apple Calendrier ou Outlook. Les heures d'EcoleDirecte sont celles de Paris.
import type { Cours, DevoirResume } from './api/ed';

const PARIS = [
  'BEGIN:VTIMEZONE',
  'TZID:Europe/Paris',
  'BEGIN:DAYLIGHT',
  'TZOFFSETFROM:+0100',
  'TZOFFSETTO:+0200',
  'TZNAME:CEST',
  'DTSTART:19700329T020000',
  'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU',
  'END:DAYLIGHT',
  'BEGIN:STANDARD',
  'TZOFFSETFROM:+0200',
  'TZOFFSETTO:+0100',
  'TZNAME:CET',
  'DTSTART:19701025T030000',
  'RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU',
  'END:STANDARD',
  'END:VTIMEZONE',
];

/** Échappement des textes (RFC 5545). */
const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

/** Lignes de 75 octets au plus, continuées par une espace. */
function fold(line: string): string {
  const bytes = new TextEncoder().encode(line);
  if (bytes.length <= 75) return line;
  const out: string[] = [];
  let cur = '';
  let size = 0;
  for (const ch of line) {
    const n = new TextEncoder().encode(ch).length;
    if (size + n > (out.length ? 74 : 75)) {
      out.push(cur);
      cur = '';
      size = 0;
    }
    cur += ch;
    size += n;
  }
  out.push(cur);
  return out.join('\r\n ');
}

/** "2026-12-10 08:00" → "20261210T080000" */
const local = (s: string) => `${s.slice(0, 10).replace(/-/g, '')}T${s.slice(11, 13)}${s.slice(14, 16)}00`;
const stamp = () => new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');

export function buildIcs(opts: { name: string; eleveId: number; cours: Cours[]; controles?: (DevoirResume & { date: string })[] }): string {
  const now = stamp();
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Mon Ecole//Emploi du temps//FR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', `X-WR-CALNAME:${esc(opts.name)}`, 'X-WR-TIMEZONE:Europe/Paris', ...PARIS];
  for (const c of opts.cours) {
    if (!c.start_date || !c.end_date) continue;
    const title = c.matiere || c.text || 'Cours';
    lines.push(
      'BEGIN:VEVENT',
      `UID:cours-${opts.eleveId}-${c.id}-${local(c.start_date)}@mon-ecole`,
      `DTSTAMP:${now}`,
      `DTSTART;TZID=Europe/Paris:${local(c.start_date)}`,
      `DTEND;TZID=Europe/Paris:${local(c.end_date)}`,
      `SUMMARY:${esc(c.isAnnule ? `Annulé — ${title}` : title)}`,
    );
    if (c.salle) lines.push(`LOCATION:${esc(c.salle)}`);
    const desc = [c.prof, c.isModifie ? 'Cours modifié' : ''].filter(Boolean).join(' · ');
    if (desc) lines.push(`DESCRIPTION:${esc(desc)}`);
    if (c.isAnnule) lines.push('STATUS:CANCELLED');
    lines.push('END:VEVENT');
  }
  for (const d of opts.controles ?? []) {
    const day = d.date.replace(/-/g, '');
    const next = new Date(`${d.date}T12:00:00`);
    next.setDate(next.getDate() + 1);
    const end = `${next.getFullYear()}${String(next.getMonth() + 1).padStart(2, '0')}${String(next.getDate()).padStart(2, '0')}`;
    lines.push('BEGIN:VEVENT', `UID:controle-${opts.eleveId}-${d.idDevoir}@mon-ecole`, `DTSTAMP:${now}`, `DTSTART;VALUE=DATE:${day}`, `DTEND;VALUE=DATE:${end}`, `SUMMARY:${esc(`Contrôle — ${d.matiere}`)}`, 'TRANSP:TRANSPARENT', 'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}
