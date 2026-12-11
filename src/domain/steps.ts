// Exercise instances and the steps chained to a working set.
//
// Instances: the same catalog exercise can be in one workout more than once (a heavy bench press first,
// a lighter one later). Each place in the plan is an instance with its own key (the plan's occurrence id,
// else the exercise id); logged sets carry that key, so each instance keeps its own sets, drafts and
// history. Sets logged before instances existed have no key: they belong to the first instance of their
// exercise, which is where they were logged.
//
// Steps: drops, rest-pause, myo-reps, cluster bouts, mechanical drops and partials all run the same way:
// straight after the working set (or after a short pause), each logged as its own record marked with its
// kind, never compared for progression and counted apart from working sets.
import type { Extension, Prescription, Session, StepKind, WorkoutSet } from './types.ts';

/** The key of a plan entry: its occurrence id from the plan, else the exercise id. */
export const keyOf = (p: Pick<Prescription, 'occurrence' | 'exerciseId'>) => p.occurrence ?? p.exerciseId;

/** Whether a logged set belongs to entry `i` of the plan. */
export function belongs(x: Pick<WorkoutSet, 'exerciseId' | 'instanceId'>, plan: Prescription[], i: number) {
  const p = plan[i];
  if (!p || x.exerciseId !== p.exerciseId) return false;
  const own = x.instanceId;
  if (own && plan.some((q) => q.exerciseId === x.exerciseId && keyOf(q) === own)) return own === keyOf(p);
  // No key, or a key no longer in the plan: the first entry of that exercise.
  return plan.findIndex((q) => q.exerciseId === x.exerciseId) === i;
}

/** The sets logged on entry `i` of a session's plan, in order. */
export const setsOf = (s: Pick<Session, 'plan' | 'sets'>, i: number) => s.sets.filter((x) => belongs(x, s.plan, i));

/** Which of its exercise's entries `i` is: 0 for the first bench press, 1 for the second. */
export const ordinal = (plan: Prescription[], i: number) => plan.slice(0, i).filter((q) => q.exerciseId === plan[i].exerciseId).length;

/**
 * The sets of the same instance in another session: the entry with the same key, else the one at the
 * same place among that exercise's entries; none when that session did not have it (an instance never
 * borrows another instance's history).
 */
export function sameInstance(other: Pick<Session, 'plan' | 'sets'>, p: Prescription, place: number): WorkoutSet[] {
  const key = keyOf(p);
  let j = other.plan.findIndex((q) => q.exerciseId === p.exerciseId && keyOf(q) === key);
  if (j < 0) {
    const mine = other.plan.map((q, k) => ({ q, k })).filter(({ q }) => q.exerciseId === p.exerciseId);
    j = mine[place]?.k ?? -1;
    // A session logged without that exercise in its plan (added on the fly): its sets count as the first.
    if (j < 0 && place === 0 && !mine.length) return other.sets.filter((x) => x.exerciseId === p.exerciseId);
  }
  return j < 0 ? [] : setsOf(other, j);
}

/** A new occurrence key for one more entry of an exercise already in the plan. */
export function newKey(plan: Prescription[], exerciseId: string) {
  const used = new Set(plan.map(keyOf));
  if (!used.has(exerciseId)) return undefined;
  let n = 2;
  while (used.has(`${exerciseId}#${n}`)) n++;
  return `${exerciseId}#${n}`;
}

// ---------------------------------------------------------------------------------------------------
// Steps

export const STEP_NAMES: Record<StepKind, string> = {
  drop: 'Drop', restPause: 'Mini-set', myoRep: 'Myo-rep', cluster: 'Cluster', mechanicalDrop: 'Easier variation', partials: 'Partials',
};

/** Steps that keep the weight unless the plan says otherwise. */
const SAME_WEIGHT: StepKind[] = ['restPause', 'myoRep', 'cluster', 'partials', 'mechanicalDrop'];

/**
 * A step's weight from the step before: a drop is a share of it, rounded to what the equipment allows
 * (the next lighter weight when rounding lands on the same, null when there is nothing lighter); the
 * others keep it unless the plan gives a share.
 */
export function stepWeight(prevKg: number, e: Pick<Extension, 'kind' | 'loadPercent'>, snap: (kg: number) => number, stepKg: number): number | null {
  if (SAME_WEIGHT.includes(e.kind) && (e.loadPercent === undefined || e.loadPercent >= 100)) return prevKg;
  let kg = snap((prevKg * (e.loadPercent ?? 80)) / 100);
  if (kg >= prevKg) kg = snap(prevKg - stepKg);
  return kg > 0 && kg < prevKg ? kg : null;
}

/** Whether a series stops after a mini-set: myo-reps end when reps fall under the plan's floor. */
export const stopsAfter = (e: Extension | undefined, reps: number) => !!e && e.kind === 'myoRep' && e.stopBelowReps !== undefined && reps < e.stopBelowReps;

/** The steps of a chain, in words, a written series once: "drop −25% (75% of the step before), myo-reps 4 × ≤5 after 5 s". */
export function chainText(steps: Extension[]) {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const e of steps) {
    if (e.series) {
      if (seen.has(e.series.id)) continue;
      seen.add(e.series.id);
    }
    const n = e.series?.of ?? 1;
    switch (e.kind) {
      case 'drop': out.push(`drop −${100 - (e.loadPercent ?? 80)}% (${e.loadPercent ?? 80}% of the step before)`); break;
      case 'restPause': out.push(`rest-pause ${e.restBeforeSeconds}s`); break;
      case 'myoRep': out.push(`myo-reps ${n} × ≤${e.maxReps} after ${e.restBeforeSeconds}s${e.stopBelowReps ? `, stop under ${e.stopBelowReps}` : ''}`); break;
      case 'cluster': out.push(`${n} more cluster${n === 1 ? '' : 's'} of ${e.maxReps} after ${e.restBeforeSeconds}s`); break;
      case 'mechanicalDrop': out.push(`then ${e.variant ?? 'an easier variation'}${e.loadPercent && e.loadPercent < 100 ? ` at ${e.loadPercent}%` : ''}`); break;
      case 'partials': out.push(`lengthened partials to ≤${e.maxReps}`); break;
    }
  }
  return out.join(', ');
}

/** One step as the workout screen names it: "Myo-rep 2 of 4 · 5s pause". */
export function stepTitle(e: Extension | undefined, kind: StepKind, step: number, count: number, pct?: number, pause?: number) {
  const name = STEP_NAMES[kind];
  const n = e?.series ? `${e.series.n} of ${e.series.of}` : `${step} of ${count}`;
  switch (kind) {
    case 'drop': return `${name} ${n} · −${pct ?? 20}%, no rest`;
    case 'mechanicalDrop': return `${e?.variant ? `${e.variant[0].toUpperCase()}${e.variant.slice(1)}` : name} · no rest`;
    case 'partials': return `${name} · stretched half, no rest`;
    default: return `${name} ${n} · ${pause ?? e?.restBeforeSeconds ?? 15}s pause`;
  }
}

/** A logged step's row label under its working set. */
export const stepRowName = (kind: StepKind | undefined, k: number) => (kind === 'restPause' ? `Mini-set ${k}` : kind === 'mechanicalDrop' ? 'Variation' : `${STEP_NAMES[kind ?? 'drop']} ${k}`);

/** One planned step in words, for a plan preview: "Drop −25% (75% of the weight before) · no rest · up to 15 reps · RIR 1". A written series once. */
export function stepLines(steps: Extension[]): { id: string; kind: StepKind; text: string; optional: boolean }[] {
  const out: { id: string; kind: StepKind; text: string; optional: boolean }[] = [];
  const seen = new Set<string>();
  for (const e of steps) {
    if (e.series) {
      if (seen.has(e.series.id)) continue;
      seen.add(e.series.id);
    }
    const n = e.series?.of ?? 1;
    const cap = `up to ${e.maxReps} reps · RIR ${e.rir}`;
    const text = e.kind === 'drop' ? `Drop −${100 - (e.loadPercent ?? 80)}% (${e.loadPercent ?? 80}% of the weight before) · no rest · ${cap}`
      : e.kind === 'restPause' ? `Rest-pause · ${e.restBeforeSeconds} s pause · same weight · ${cap}`
      : e.kind === 'myoRep' ? `Myo-reps × ${n} · ${e.restBeforeSeconds} s between · same weight · up to ${e.maxReps} each${e.stopBelowReps ? `, stop under ${e.stopBelowReps}` : ''} · RIR ${e.rir}`
      : e.kind === 'cluster' ? `${n} more bout${n === 1 ? '' : 's'} of ${e.maxReps} · ${e.restBeforeSeconds} s between · same weight (one set)`
      : e.kind === 'mechanicalDrop' ? `Then ${e.variant ?? 'an easier variation'} · ${e.loadPercent && e.loadPercent < 100 ? `${e.loadPercent}%` : 'same weight'} · ${e.restBeforeSeconds ? `${e.restBeforeSeconds} s` : 'no rest'} · ${cap}`
      : `Lengthened partials · no rest · same weight · ${cap}`;
    out.push({ id: e.series?.id ?? e.id, kind: e.kind, text, optional: e.optional });
  }
  return out;
}
