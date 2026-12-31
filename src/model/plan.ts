// Calcul pur des alertes à venir (sans dépendance native), testable à part.
import { addDays, blockStartDate, fmtRange, fromISO, today, weekdayIndex } from './time';
import { AlertKind, Block, Routine, Settings } from './types';

const HORIZON_DAYS = 7;
const MAX_SCHEDULED = 60; // limite raisonnable d'alertes programmées à la fois

export interface PlannedAlert {
  id: string;
  at: Date;
  kind: Exclude<AlertKind, 'none'>;
  title: string;
  body: string;
}

export function alertKindFor(b: Block, routines: Routine[], settings: Settings): AlertKind {
  if (b.kind === 'off' || b.skipped) return 'none';
  if (b.alert) return b.alert;
  if (b.kind === 'event') return settings.eventAlert;
  return routines.find((r) => r.id === b.routineId)?.alert ?? 'notification';
}

export function computeAlerts(blocks: Block[], routines: Routine[], settings: Settings, from = new Date()): PlannedAlert[] {
  const first = today();
  const last = addDays(first, HORIZON_DAYS);
  const out: PlannedAlert[] = [];
  for (const b of blocks) {
    if (b.date < first || b.date > last) continue;
    const kind = alertKindFor(b, routines, settings);
    if (kind === 'none') continue;
    const r = routines.find((x) => x.id === b.routineId);
    const lead = b.kind === 'event' ? settings.eventLeadMin : r?.leadMin ?? 60;
    const at = new Date(blockStartDate(b.date, b.start).getTime() - lead * 60000);
    if (at <= from) continue;
    const name = b.kind === 'event' ? b.title || 'Événement' : r?.name || 'Séance';
    const tasks = r?.tasks.filter((t) => !t.done).slice(0, 3).map((t) => `☐ ${t.text}`).join('\n');
    out.push({
      id: `b-${b.id}`,
      at,
      kind,
      title: name,
      body: `${fmtRange(b.start, b.end)}${lead ? ` · dans ${lead >= 60 ? `${lead / 60} h` : `${lead} min`}` : ''}${tasks ? `\n${tasks}` : ''}`,
    });
  }
  if (settings.wakeup.enabled) {
    for (let i = 0; i <= HORIZON_DAYS; i++) {
      const iso = addDays(first, i);
      const min = weekdayIndex(iso) >= 5 ? settings.wakeup.weekend : settings.wakeup.weekday;
      const at = fromISO(iso);
      at.setMinutes(min);
      if (at <= from) continue;
      const day = blocks.filter((b) => b.date === iso && b.kind !== 'off').sort((a, b) => a.start - b.start);
      out.push({
        id: `wake-${iso}`,
        at,
        kind: 'alarm',
        title: 'Réveil',
        body: day.length ? `Aujourd'hui : ${day.length} temps prévu${day.length > 1 ? 's' : ''}` : 'Journée libre',
      });
    }
  }
  return out.sort((a, b) => a.at.getTime() - b.at.getTime()).slice(0, MAX_SCHEDULED);
}

