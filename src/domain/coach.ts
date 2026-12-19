// The coach (final specification P5): the one place that turns evidence into suggestions for the person
// to review. Nothing here changes a plan; every suggestion is accepted or declined in a review.
// Plan rules carried by a plan stay in rules.ts (they act during a workout); this is the weekly view.
//
// More work is suggested only after repeated comparable stagnation (two four-week windows on the same
// exercises and equipment), with no pain reported and no missed workouts in the window. Exercises that
// disagree, a single flat window, or too few comparable sessions give no suggestion to add work.
import { addDays } from './dates.ts';
import { performance, type RegionEvidence } from './evidence.ts';
import { sleepOf } from './readiness.ts';
import { MUSCLES, type Muscle } from './taxonomy.ts';
import type { Exercise, ProfileUse, RecoveryCheck, Region, Session } from './types.ts';

export interface CoachInput { sessions: Session[]; checks: RecoveryCheck[]; byId: Record<string, Exercise>; profileUse?: Record<string, ProfileUse> }

/** What must be clear before suggesting more work, over a window. */
function blockers(x: CoachInput, from: string, to: string): string[] {
  const out: string[] = [];
  const inWin = x.checks.filter((c) => c.date >= from && c.date <= to);
  if (inWin.some((c) => (c.painLevel && c.painLevel !== 'none') || c.pain)) out.push('pain was reported');
  const missed = x.sessions.filter((s) => s.missed && s.date >= from && s.date <= to).length;
  if (missed) out.push(`${missed} workout${missed === 1 ? ' was' : 's were'} missed`);
  const slept = inWin.map(sleepOf).filter((m): m is number => m !== null);
  if (slept.length >= 3 && slept.filter((m) => m < 360).length * 2 >= slept.length) out.push('sleep was often under 6 hours');
  return out;
}

export type Advice = { action: 'hold' | 'review' | 'watch' | 'none'; text: string };

/** The dose advice for trained regions over the last four weeks, against the four before. */
function advise(x: CoachInput, trains: Region[], today: string): Advice {
  const from = addDays(today, -27), before = addDays(today, -55);
  const now = performance(x.sessions, x.byId, trains, from, today, x.profileUse);
  if (!now.exercises.length) return { action: 'none', text: 'Not enough comparable sessions (the same exercise on the same equipment) to advise anything.' };
  if (now.mixed) return { action: 'none', text: 'Your exercises disagree (some up, some down): no change suggested.' };
  if (now.direction === 'up') return { action: 'hold', text: 'Improving: keep the current dose, even if it is below your range.' };
  const prev = performance(x.sessions, x.byId, trains, before, addDays(from, -1), x.profileUse);
  const stuck = prev.exercises.length > 0 && !prev.mixed && prev.direction !== 'up';
  const block = blockers(x, from, today);
  if (block.length) return { action: 'watch', text: `Not improving, but ${block.join(', ')}: look at that first; no added work suggested.` };
  if (!stuck) return { action: 'watch', text: 'One four-week window without progress: keep the dose and look again after the next one.' };
  return { action: 'review', text: 'Two comparable four-week windows without progress, no pain and no missed workouts: check effort (RIR), rest and food, then consider 1–2 more direct sets a week for this one muscle.' };
}

/** The dose advice for one muscle, or a whole region (a suggestion for the person to review, never applied). */
export const doseAdvice = (x: CoachInput, target: Muscle | { region: Region }, today: string) => advise(x, [typeof target === 'string' ? MUSCLES[target].parent : target.region], today);

/**
 * A body region's suggestion for the review: the same gate as the dose advice, plus what would change it.
 * Without comparable evidence: collect more.
 */
export function regionSuggestion(e: RegionEvidence, x: CoachInput, trains: Region[], today: string): Advice & { changes: string[] } {
  const changes = ['Two more comparable checks without progress: review the dose (one muscle, +1–2 direct sets a week)', 'Pain or discomfort: swap the exercise', 'Missing readings: no conclusion'];
  if (!trains.length) return { action: 'none', text: 'Not a trained region: shown for context only.', changes };
  if (!e.performance.available && !e.size.available) return { action: 'none', text: 'Not enough comparable evidence yet: repeat the same exercises and another body check.', changes };
  return { ...advise(x, trains, today), changes };
}

export interface Completeness { key: 'training' | 'food' | 'body' | 'recovery'; label: string; done: number; of: number; detail: string }

/**
 * How much data the week stands on, with its denominators and window (Monday to Sunday). Missing data is
 * missing, never read as poor compliance. `plannedWorkouts` counts stored and program workouts of the week.
 */
export function completeness(x: { sessions: Session[]; checks: RecoveryCheck[]; body: { date: string }[]; foodDays: Record<string, boolean> }, week: { from: string; to: string }, plannedWorkouts: number, today: string): Completeness[] {
  const inWeek = (d: string) => d >= week.from && d <= week.to && d <= today;
  const days = Math.max(1, Math.min(7, Math.round((Date.parse(`${(today < week.to ? today : week.to)}T12:00:00Z`) - Date.parse(`${week.from}T12:00:00Z`)) / 86400000) + 1));
  const done = x.sessions.filter((s) => s.finishedAt && inWeek(s.date)).length;
  const food = Object.keys(x.foodDays).filter((d) => x.foodDays[d] && inWeek(d)).length;
  const checks = x.checks.filter((c) => inWeek(c.date)).length;
  const lastCheck = x.checks.map((c) => c.date).sort().pop();
  return [
    { key: 'training', label: 'Training', done, of: Math.max(plannedWorkouts, done), detail: `${done} of ${Math.max(plannedWorkouts, done)} planned workouts done` },
    { key: 'food', label: 'Food', done: food, of: days, detail: `${food} of ${days} days complete (past days with food logged)` },
    { key: 'body', label: 'Body', done: x.body.filter((b) => inWeek(b.date)).length, of: 1, detail: x.body.some((b) => inWeek(b.date)) ? 'A body check this week' : 'No body check this week' },
    { key: 'recovery', label: 'Recovery', done: checks, of: days, detail: lastCheck && lastCheck < addDays(today, -3) ? `Last check-in ${lastCheck}: stale` : `${checks} of ${days} days checked in` },
  ];
}
