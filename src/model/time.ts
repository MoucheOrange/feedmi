// Outils de dates en heure locale. Aucune dépendance externe.

export const DAY_MIN = 24 * 60;
export const STEP = 15;

const pad = (n: number) => String(n).padStart(2, '0');

export function toISO(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function fromISO(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function today(): string {
  return toISO(new Date());
}

export function nowMinutes(): number {
  const d = new Date();
  return d.getHours() * 60 + d.getMinutes();
}

export function addDays(iso: string, n: number): string {
  const d = fromISO(iso);
  d.setDate(d.getDate() + n);
  return toISO(d);
}

/** Lundi de la semaine qui contient ce jour. */
export function mondayOf(iso: string): string {
  const d = fromISO(iso);
  const wd = (d.getDay() + 6) % 7; // 0 = lundi
  d.setDate(d.getDate() - wd);
  return toISO(d);
}

/** Index du jour dans la semaine : 0 = lundi, 6 = dimanche. */
export function weekdayIndex(iso: string): number {
  return (fromISO(iso).getDay() + 6) % 7;
}

/** Numéro de semaine ISO 8601. */
export function isoWeek(iso: string): number {
  const d = fromISO(iso);
  const thursday = new Date(d);
  thursday.setDate(d.getDate() - ((d.getDay() + 6) % 7) + 3);
  const firstThursday = new Date(thursday.getFullYear(), 0, 4);
  firstThursday.setDate(firstThursday.getDate() - ((firstThursday.getDay() + 6) % 7) + 3);
  return 1 + Math.round((thursday.getTime() - firstThursday.getTime()) / (7 * 864e5));
}

export function weekDays(monday: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}

export function daysBetween(a: string, b: string): number {
  return Math.round((fromISO(b).getTime() - fromISO(a).getTime()) / 864e5);
}

const DAYS_SHORT = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];
const DAYS_LONG = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];
const MONTHS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];

export const dayShort = (iso: string) => DAYS_SHORT[weekdayIndex(iso)];
export const dayLong = (iso: string) => DAYS_LONG[weekdayIndex(iso)];
export const dayNum = (iso: string) => fromISO(iso).getDate();

/** « mercredi 16 » */
export const dayLabel = (iso: string) => `${dayLong(iso)} ${dayNum(iso)}`;

/** « 14 – 20 déc. » ou « 29 déc. – 4 janv. » */
export function rangeLabel(first: string, last: string): string {
  const a = fromISO(first);
  const b = fromISO(last);
  if (first === last) return `${a.getDate()} ${MONTHS[a.getMonth()]}`;
  if (a.getMonth() === b.getMonth()) return `${a.getDate()} – ${b.getDate()} ${MONTHS[b.getMonth()]}`;
  return `${a.getDate()} ${MONTHS[a.getMonth()]} – ${b.getDate()} ${MONTHS[b.getMonth()]}`;
}

/** 1110 → « 18h30 », 1080 → « 18h » */
export function fmtHM(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h}h${pad(m)}` : `${h}h`;
}

export const fmtRange = (start: number, end: number) => `${fmtHM(start)} – ${fmtHM(end)}`;

/** Durée lisible : 90 → « 1 h 30 », 120 → « 2 h », 15 → « 15 min » */
export function fmtDuration(min: number): string {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} h ${pad(m)}` : `${h} h`;
}

/** Heures avec virgule : 4.5 → « 4,5 » */
export const fmtHours = (h: number) => String(Math.round(h * 100) / 100).replace('.', ',');

export const snap = (min: number) => Math.round(min / STEP) * STEP;
export const clampDay = (min: number) => Math.max(0, Math.min(DAY_MIN, min));

/** Fin d'un bloc, en Date locale. */
export function blockEndDate(date: string, end: number): Date {
  const d = fromISO(date);
  d.setMinutes(end);
  return d;
}

export function blockStartDate(date: string, start: number): Date {
  const d = fromISO(date);
  d.setMinutes(start);
  return d;
}

export const isPast = (date: string, end: number) => blockEndDate(date, end).getTime() <= Date.now();
