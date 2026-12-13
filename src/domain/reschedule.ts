// A missed workout (final specification P3, T01–T03): options with their trade-offs, a before/after
// preview, applied only when confirmed. Pure: the store applies the chosen option atomically.
//   skip   the calendar stays; the missed workout is marked missed (its history is kept, not deleted)
//   move   the whole workout to the first free day this week that fits (time cap, rest days, recovery)
//   merge  only its priority-muscle exercises, added to the next workouts this week while they fit
// Workouts already started or finished are never changed. A missed workout is not a debt: nothing tries
// to cram every lost set back in, and there is no automatic seven-day strength schedule.
import { sessionLeft } from './calc.ts';
import { addDays, dayOfWeek } from './dates.ts';
import { coverage, MUSCLES, muscleMap, weekOf, type Muscle } from './taxonomy.ts';
import type { Exercise, Prescription, Region, Session } from './types.ts';

/** Minutes between exercises (moving, setting up): a product default, not a measurement. */
const TRANSITION_SECONDS = 90;

/**
 * When workouts can go: weekdays (0 = Monday), the longest workout, rest days; `busy` the dates that already
 * hold something (stored or program workouts, cardio, days cleared by hand: schedule.busyDates); `cardio`
 * the dates with planned cardio (used only when nothing else fits, and said).
 */
export interface Availability { weekdays: number[]; maxMinutes: number; restDays: string[]; busy?: Set<string>; cardio?: Set<string> }

/** Planned minutes of a workout: sets, rests, warm-ups and chained steps (calc.sessionLeft), plus transitions. */
export const plannedMinutes = (plan: Prescription[]) => Math.round((sessionLeft(plan, []) + TRANSITION_SECONDS * plan.length) / 60);

const weekdayOf = (date: string) => (dayOfWeek(date) + 6) % 7; // 0 = Monday

/** Planned workouts whose day has passed without being started (and not already marked), from the last week. */
export function missedSessions(sessions: Session[], today: string): Session[] {
  return sessions.filter((s) => s.plan.length && !s.startedAt && !s.finishedAt && !s.missed && s.date < today && s.date >= addDays(today, -7)).sort((a, b) => a.date.localeCompare(b.date));
}

/** Regions a workout loads directly (for the recovery spacing between two days): from its sets when done, else its plan. */
const directRegions = (s: Pick<Session, 'plan' | 'sets'>, byId: Record<string, Exercise>) => {
  const out = new Set<Region>();
  const items = s.sets.length ? s.sets.filter((x) => !x.warmup) : s.plan;
  for (const p of items) for (const r of muscleMap(byId[p.exerciseId], p.attachment)?.roles ?? []) if (r.role === 'primary') out.add(MUSCLES[r.muscle].parent);
  return out;
};

type Change =
  | { kind: 'missed'; sessionId: string }
  | { kind: 'move'; sessionId: string; from: string; to: string }
  | { kind: 'add'; sessionId: string; date: string; exercises: Prescription[]; fromSessionId: string };

export interface Option {
  kind: 'skip' | 'move' | 'merge';
  title: string;
  changes: Change[];
  /** What is given up, in plain words. */
  tradeoffs: string[];
  feasible: boolean;
  why?: string;
}

/**
 * The options for one missed workout, ranked: the first feasible of move / merge is suggested, skip is
 * always offered. `priorities` are the owner's priority muscles (merge brings only their exercises).
 */
export function options(missed: Session, sessions: Session[], today: string, byId: Record<string, Exercise>, a: Availability, priorities: Muscle[]): Option[] {
  const week = weekOf(missed.date);
  const end = week.to >= today ? week.to : addDays(today, 6);
  const future = sessions.filter((s) => s.id !== missed.id && !s.startedAt && !s.finishedAt && !s.missed && s.date >= today && s.date <= end && s.plan.length);
  const busy = new Set([...(a.busy ?? []), ...sessions.filter((s) => s.id !== missed.id && s.date >= today && s.date <= end && (s.plan.length || s.sets.length)).map((s) => s.date)]);
  busy.delete(missed.date);
  const mine = directRegions(missed, byId);
  const minutes = plannedMinutes(missed.plan);
  const lost = missed.plan.reduce((n, p) => n + p.sets, 0);

  const skip: Option = { kind: 'skip', title: 'Keep the calendar', changes: [{ kind: 'missed', sessionId: missed.id }], tradeoffs: [`${lost} sets of ${missed.name} are not made up this week`], feasible: true };

  // Move: the first free day that fits the time cap, is not a rest day, and does not load the same
  // regions the day before or after (recovery). A day next to the same regions is used only as a last resort.
  let move: Option = { kind: 'move', title: `Move ${missed.name}`, changes: [], tradeoffs: [], feasible: false, why: 'No free day left this week' };
  if (minutes > a.maxMinutes) move = { ...move, why: `It takes about ${minutes} min, over your ${a.maxMinutes} min limit` };
  else {
    const near = (d: string) => sessions.some((s) => (s.date === addDays(d, -1) || s.date === addDays(d, 1)) && s.id !== missed.id && [...directRegions(s, byId)].some((r) => mine.has(r)));
    const cardio = a.cardio ?? new Set<string>();
    const free: string[] = [];
    for (let d = today; d <= end; d = addDays(d, 1)) if (!busy.has(d) && !a.restDays.includes(d) && a.weekdays.includes(weekdayOf(d))) free.push(d);
    // Best: no neighbour on the same muscles and no cardio; then no neighbour; then anything free.
    const best = free.find((d) => !near(d) && !cardio.has(d)) ?? free.find((d) => !near(d)) ?? free[0];
    if (best) move = {
      kind: 'move', title: `Move ${missed.name} to ${best}`, changes: [{ kind: 'move', sessionId: missed.id, from: missed.date, to: best }], feasible: true,
      tradeoffs: [
        ...(near(best) ? ['The day next to it works the same muscles: less recovery in between'] : []),
        ...(cardio.has(best) ? ['Cardio is planned that day too'] : []),
      ],
    };
  }

  // Merge: only the exercises that work a priority muscle directly, into the next workouts while each stays
  // within the time cap; one or two exercises a workout, never the whole missed session.
  const pri = new Set(priorities);
  const wanted = missed.plan.filter((p) => (muscleMap(byId[p.exerciseId], p.attachment)?.roles ?? []).some((r) => r.role === 'primary' && pri.has(r.muscle)));
  const changes: Change[] = [{ kind: 'missed', sessionId: missed.id }];
  const left = [...wanted];
  for (const s of future.sort((x, y) => x.date.localeCompare(y.date))) {
    const add: Prescription[] = [];
    while (left.length && add.length < 2 && plannedMinutes([...s.plan, ...add, left[0]]) <= a.maxMinutes) add.push(left.shift()!);
    if (add.length) changes.push({ kind: 'add', sessionId: s.id, date: s.date, exercises: add, fromSessionId: missed.id });
  }
  const placed = wanted.length - left.length;
  const merge: Option = placed
    ? { kind: 'merge', title: 'Merge the priority work', changes, feasible: true, tradeoffs: [
      ...(missed.plan.length > placed ? [`${missed.plan.length - placed} of ${missed.plan.length} exercises are left out`] : []),
      ...(left.length ? [`${left.length} priority exercise${left.length === 1 ? '' : 's'} did not fit within ${a.maxMinutes} min`] : []),
      'The workouts they join get longer',
    ] }
    : { kind: 'merge', title: 'Merge the priority work', changes: [], feasible: false, tradeoffs: [], why: wanted.length ? `No later workout this week has room within ${a.maxMinutes} min` : 'No exercise in it works a priority muscle' };

  const ranked = [move, merge].sort((x, y) => Number(y.feasible) - Number(x.feasible));
  return [...ranked, skip];
}

/** The sessions after an option: missed marked (date kept), moved dates, added exercises. Started or finished sessions are returned unchanged. */
export function applyOption(sessions: Session[], o: Option, at: string): Session[] {
  return sessions.map((s) => {
    if (s.startedAt || s.finishedAt) return s;
    let x = s;
    for (const c of o.changes) {
      if (c.sessionId !== s.id) continue;
      if (c.kind === 'missed') x = { ...x, missed: at };
      if (c.kind === 'move') x = { ...x, date: c.to };
      // Its own occurrence id, so its history stays with the missed workout's exercise and never merges with one already there.
      if (c.kind === 'add') x = { ...x, plan: [...x.plan, ...c.exercises.map((p) => ({ ...p, occurrence: `${p.occurrence ?? p.exerciseId}~from-${c.fromSessionId}` }))] };
    }
    return x;
  });
}

/** Whether a change can still be undone: every workout it changed is exactly as it left them (none started or edited). */
export function undoable(u: { after: Session[] }, sessions: Session[]) {
  const now = sessions.filter((x) => u.after.some((a) => a.id === x.id));
  return now.length === u.after.length && now.every((x) => !x.startedAt && JSON.stringify(x) === JSON.stringify(u.after.find((a) => a.id === x.id)));
}

/** The weeks a change touches: from the missed workout's week to the week of the latest day it moves to. */
export function spanOf(missed: Session, o: Option | null) {
  const last = (o?.changes ?? []).flatMap((c) => (c.kind === 'move' ? [c.to] : c.kind === 'add' ? [c.date] : [])).sort().pop() ?? missed.date;
  return { from: weekOf(missed.date).from, to: weekOf(last > missed.date ? last : missed.date).to };
}

/**
 * Direct sets per region over the span: done (logged), still planned before and after the change, and the
 * projected total after (done + planned). Missed workouts no longer count as planned (taxonomy.coverage).
 */
export function preview(before: Session[], after: Session[], span: { from: string; to: string }, byId: Record<string, Exercise>) {
  const done = coverage(after, [], span.from, span.to, byId, 'actual').byRegion;
  const b = coverage(before, [], span.from, span.to, byId, 'remaining').byRegion;
  const a = coverage(after, [], span.from, span.to, byId, 'remaining').byRegion;
  const regions = [...new Set([...Object.keys(done), ...Object.keys(b), ...Object.keys(a)])] as Region[];
  return regions
    .map((r) => ({ region: r, done: done[r]?.direct ?? 0, before: b[r]?.direct ?? 0, after: a[r]?.direct ?? 0, projected: (done[r]?.direct ?? 0) + (a[r]?.direct ?? 0) }))
    .filter((x) => x.done || x.before || x.after)
    .sort((x, y) => y.projected + y.before - (x.projected + x.before));
}

/** Planned minutes per day over the span after a change (finished workouts as done), for the daily timeline. */
export function timeline(after: Session[], span: { from: string; to: string }) {
  const out: { date: string; minutes: number; done: boolean; missed: boolean }[] = [];
  for (let d = span.from; d <= span.to; d = addDays(d, 1)) {
    const own = after.filter((s) => s.date === d);
    out.push({
      date: d,
      minutes: own.filter((s) => !s.finishedAt && !s.missed).reduce((n, s) => n + plannedMinutes(s.plan), 0),
      done: own.some((s) => s.finishedAt),
      missed: own.some((s) => s.missed),
    });
  }
  return out;
}
