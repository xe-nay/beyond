// Readiness (final specification P4, R01–R03): what was reported, what the sessions show, what is not known,
// and a decision to make at the warm-up. Never a readiness percentage or a muscle recovery time. No
// check-in means unknown, not "fine". Soreness is not pain; new, sharp or worsening pain means stopping the
// movement that provokes it: no diagnosis, never "push through".
import { addDays } from './dates.ts';
import type { RecoveryCheck, Session } from './types.ts';

/**
 * Sleep from bedtime and wake time ("HH:MM"), woken on `wakeDate`: a bedtime later than the wake time was
 * the evening before. Minutes are real elapsed time (a clock change that night counts as it happened).
 * Null when it cannot be right (zero, or more than 16 hours).
 */
export function sleepSpan(bed: string, wake: string, wakeDate: string): { start: string; end: string; minutes: number } | null {
  const [bh, bm] = bed.split(':').map(Number), [wh, wm] = wake.split(':').map(Number);
  if ([bh, bm, wh, wm].some((v) => !Number.isFinite(v))) return null;
  const bedDate = bh * 60 + bm > wh * 60 + wm ? addDays(wakeDate, -1) : wakeDate;
  const [by, bmo, bd] = bedDate.split('-').map(Number), [wy, wmo, wd] = wakeDate.split('-').map(Number);
  const start = new Date(by, bmo - 1, bd, bh, bm), end = new Date(wy, wmo - 1, wd, wh, wm);
  const minutes = Math.round((end.getTime() - start.getTime()) / 60000);
  if (minutes <= 0 || minutes > 16 * 60) return null;
  return { start: start.toISOString(), end: end.toISOString(), minutes };
}

/** Sleep minutes of a check-in: from its times, else the hours entered, else null (never a default). */
export function sleepOf(c: RecoveryCheck | null | undefined): number | null {
  if (!c) return null;
  if (c.sleepStart && c.sleepEnd) {
    const m = Math.round((Date.parse(c.sleepEnd) - Date.parse(c.sleepStart)) / 60000);
    if (m > 0 && m <= 16 * 60) return m;
  }
  return c.sleepHours === null || c.sleepHours === undefined ? null : Math.round(c.sleepHours * 60);
}

export interface Readiness {
  reported: string[];
  observed: string[];
  unknown: string[];
  decision: 'warmup' | 'stop';
  /** A word for the card when the check-in changes the plan (pain), else null. */
  headline: string | null;
  text: string;
}

/** Today's readiness, from today's check-in (if any) and the finished workouts before today. */
export function readiness(checks: RecoveryCheck[], sessions: Session[], today: string): Readiness {
  const c = checks.find((x) => x.date === today);
  const reported: string[] = [], unknown: string[] = [], observed: string[] = [];
  if (!c) unknown.push('No check-in today: not assumed to be fine');
  else {
    const sleep = sleepOf(c);
    if (sleep !== null) reported.push(`Sleep ${Math.floor(sleep / 60)} h ${String(sleep % 60).padStart(2, '0')}`);
    else unknown.push('Sleep not entered');
    if (c.energy != null) reported.push(`Energy ${c.energy}/5`); else unknown.push('Energy not entered');
    if (c.stress != null) reported.push(`Stress ${c.stress}/5`);
    if (c.soreness != null) reported.push(`Soreness ${c.soreness}/5${c.sore?.length ? ` (${c.sore.length} area${c.sore.length === 1 ? '' : 's'})` : ''}`);
    if (c.painLevel && c.painLevel !== 'none') reported.push(`Pain: ${c.painLevel}${c.painNew ? ', new' : ''}${c.painWorse ? ', getting worse' : ''}`);
    else if (!c.painLevel && c.pain) { reported.push('Pain noted'); unknown.push('How bad the pain is was not given'); }
  }
  const last = sessions.filter((s) => s.finishedAt && s.date < today).sort((a, b) => b.date.localeCompare(a.date))[0];
  if (last) {
    const days = Math.round((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${last.date}T12:00:00Z`)) / 86400000);
    observed.push(`Last workout ${days === 1 ? 'yesterday' : `${days} days ago`} (${last.name})`);
    if (last.sessionRpe != null) observed.push(`It felt ${last.sessionRpe}/10`);
  } else unknown.push('No recent workout logged');

  if (c && (c.painLevel === 'sharp' || c.painNew || c.painWorse)) {
    return {
      reported, observed, unknown, decision: 'stop', headline: 'Pain reported',
      text: 'Stop any exercise that brings the pain on, and choose a pain-free alternative for it. If the pain is new, sharp or getting worse, have it checked by a clinician. This is not a diagnosis.',
    };
  }
  return {
    reported, observed, unknown, decision: 'warmup', headline: null,
    text: 'Decide at the warm-up: if your reps feel normal, train as planned; if they are clearly harder, go lighter on that exercise and skip its optional steps.',
  };
}
