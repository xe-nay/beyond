// Exercises counted in time, not in reps: a plank, a stretch, a carry, a bike. The catalog says which ones are, and the
// seconds to start from (scripts/exercise-loads.mjs). A plan that asks one of them for reps is read here, wherever it
// comes from: a program, a file, an AI, or a workout from before the app knew.
import { secondsSpan } from './intervals.ts';
import type { Exercise, Prescription, Program, Session, SetTarget } from './types.ts';

export type Hold = { minSeconds: number; maxSeconds: number };
/** The longest a plan can ask for, and the longest a set can last: ten minutes held, an hour on a machine. A timer forgotten on stops there. */
export const MOST_SECONDS = 600;
export const LONGEST = 3600;
export const mostHeld = (h?: Hold | null) => (h && h.maxSeconds >= 300 ? LONGEST : MOST_SECONDS);
/** The whole seconds a timer started at `from` has run, both in ms: what its clock shows and what is logged. */
export const ranFor = (from: number, now: number, most: number) => Math.min(most, Math.max(0, Math.floor((now - from) / 1000)));
/** Reps from here up on a timed exercise were meant as seconds ("Plank, 3 × 30–60"); fewer say nothing about time. */
const MEANT_SECONDS = 15;

/** The seconds a plan's reps stand for on a timed exercise. */
function secondsFrom(minReps: number, maxReps: number, timed: [number, number]): Hold {
  if (minReps < MEANT_SECONDS) return { minSeconds: timed[0], maxSeconds: timed[1] };
  return { minSeconds: Math.min(MOST_SECONDS, minReps), maxSeconds: Math.min(MOST_SECONDS, Math.max(minReps, maxReps)) };
}
/** A set of reps as a timed one: no reps, no tempo and no steps after it. */
function timedSet(t: SetTarget, timed: [number, number]): SetTarget {
  const { tempo: _, extensions: __, rom: ___, ...rest } = t;
  return { ...rest, minReps: 1, maxReps: 1, hold: secondsFrom(t.minReps, t.maxReps, timed) };
}

/**
 * An exercise of a plan, counted the way it is done. Unchanged (the same object) when it already is, when its exercise
 * is counted in reps, or when the person chose reps for it (`hold: null`).
 */
export function counted(p: Prescription, e: Pick<Exercise, 'timed'> | undefined): Prescription {
  if (!e?.timed || p.hold === null) return p;
  if (p.setPlan ? p.setPlan.every((t) => t.hold) : p.hold) return p;
  const { warmups: _, technique: __, ...rest } = p;
  if (!p.setPlan) return { ...rest, warmupSets: 0, hold: secondsFrom(p.minReps, p.maxReps, e.timed) };
  return { ...rest, warmupSets: 0, minReps: 1, maxReps: 1, setPlan: p.setPlan.map((t) => (t.hold ? t : timedSet(t, e.timed!))) };
}

/** The seconds a plan's exercise is held for, its first timed set's when each is written out; undefined in reps. */
export const heldFor = (p: Prescription): Hold | undefined => (p.setPlan ? p.setPlan.find((t) => t.hold)?.hold : p.hold) ?? undefined;
/** Whether it makes sense both ways, so the person can choose. */
export const eitherWay = (p: Prescription, e?: Pick<Exercise, 'timed' | 'category'>) => !!e?.timed || !!heldFor(p) || ['cardio', 'plyometrics', 'stretching'].includes(e?.category ?? '');
const inRepsAgain = ({ hold, ...t }: SetTarget): SetTarget => (hold ? { ...t, minReps: 8, maxReps: 12 } : t);
/** What changes in the plan when the person chooses time or reps for an exercise, set by set where each is written out. */
export function countAs(way: 'time' | 'reps', p: Prescription, e?: Pick<Exercise, 'timed'>): Partial<Prescription> {
  const usual = e?.timed ?? [30, 60] as [number, number];
  if (way === 'reps') return { hold: null, ...(p.setPlan ? { setPlan: p.setPlan.map(inRepsAgain), minReps: 8, maxReps: 12 } : {}) };
  const none = { warmupSets: 0, warmups: undefined, technique: undefined };
  return p.setPlan ? { ...none, hold: undefined, minReps: 1, maxReps: 1, setPlan: p.setPlan.map((t) => (t.hold ? t : { ...timedSet(t, usual), hold: { minSeconds: usual[0], maxSeconds: usual[1] } })) } : { ...none, hold: { minSeconds: usual[0], maxSeconds: usual[1] } };
}
/** Other seconds for it: for every timed set. */
export const askSeconds = (p: Prescription, hold: Hold): Partial<Prescription> => (p.setPlan ? { setPlan: p.setPlan.map((t) => (t.hold ? { ...t, hold } : t)) } : { hold });

/** The same place in a plan with another exercise in it: timed or counted as that one is, its weights from its own history. */
export function withExercise(p: Prescription, e: Pick<Exercise, 'id' | 'timed'>): Prescription {
  // Weights never carry over between exercises, and seconds say nothing about reps.
  const setPlan = p.setPlan?.map((t): SetTarget => {
    const own = e.timed ? t : inRepsAgain(t);
    return own.load.mode === 'fixedKg' ? { ...own, load: { mode: 'auto' } } : own;
  });
  const reps = setPlan && !e.timed ? { minReps: setPlan[0].minReps, maxReps: setPlan[0].maxReps } : {};
  return counted({ ...p, ...reps, exerciseId: e.id, loadKg: null, attachment: undefined, hold: undefined, ...(setPlan ? { setPlan } : {}) }, e);
}

/** What is still to do in the workouts: an exercise already begun in reps today stays in reps. Returns the same array when nothing changed. */
export function countInTime(sessions: Session[], byId: Record<string, Exercise>): Session[] {
  let changed = false;
  const next = sessions.map((s) => {
    if (s.finishedAt) return s;
    const plan = s.plan.map((p) => (s.sets.some((x) => x.exerciseId === p.exerciseId) ? p : counted(p, byId[p.exerciseId])));
    if (plan.every((p, i) => p === s.plan[i])) return s;
    changed = true;
    // The numbers set up for it were reps.
    const drafts = s.drafts && Object.fromEntries(Object.entries(s.drafts).filter(([k]) => !plan.some((p, i) => p !== s.plan[i] && (p.occurrence ?? p.exerciseId) === k)));
    return { ...s, plan, ...(drafts ? { drafts } : {}) };
  });
  return changed ? next : sessions;
}
/** The same for the days of the programs. */
export function programsInTime(programs: Program[], byId: Record<string, Exercise>): Program[] {
  const next = programs.map((x) => {
    const days = x.days.map((d) => { const exercises = d.exercises.map((p) => counted(p, byId[p.exerciseId])); return exercises.every((p, i) => p === d.exercises[i]) ? d : { ...d, exercises }; });
    return days.every((d, i) => d === x.days[i]) ? x : { ...x, days };
  });
  return next.every((x, i) => x === programs[i]) ? programs : next;
}

/** What to go for on a timed exercise, from last time's sets: a little longer, and past the range once every set reached its end. */
export function nextSeconds(last: number[], hold: Hold): { seconds: number; title: string; basis: string } | null {
  if (!last.length) return null;
  const least = Math.min(...last), more = (s: number) => s + (s >= 120 ? 30 : 5), all = last.map((s) => secondsSpan(s)).join(', ');
  const top = least >= hold.maxSeconds, seconds = Math.min(MOST_SECONDS, top ? more(least) : Math.min(hold.maxSeconds, more(least)));
  return { seconds, title: `Go for ${secondsSpan(seconds)}`, basis: `Last time ${all}. ${top ? `Every set reached ${secondsSpan(hold.maxSeconds)}: hold longer, or add weight.` : `A little longer than the shortest of them, up to ${secondsSpan(hold.maxSeconds)}.`}` };
}
