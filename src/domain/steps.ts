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
import { scaled } from './plates.ts';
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

/**
 * Moves plan entry `from` to place `to` in a running workout. Each set keeps the instance it was logged
 * on: when an exercise is in the plan more than once, each of its entries gets its key written as its
 * occurrence (the key itself does not change), and a set without a key gets its entry's key. Otherwise
 * sets without a key, logged before or after the move, would follow whichever entry comes first.
 */
export function movePlan(s: Pick<Session, 'plan' | 'sets'>, from: number, to: number): Pick<Session, 'plan' | 'sets'> {
  const n = s.plan.length;
  if (from < 0 || from >= n || to < 0 || to >= n || from === to) return { plan: s.plan, sets: s.sets };
  const twice = (id: string) => s.plan.filter((q) => q.exerciseId === id).length > 1;
  const sets = s.sets.map((x) => {
    if (x.instanceId || !twice(x.exerciseId)) return x;
    const i = s.plan.findIndex((_, k) => belongs(x, s.plan, k));
    return i >= 0 ? { ...x, instanceId: keyOf(s.plan[i]) } : x;
  });
  const plan = s.plan.map((q) => (twice(q.exerciseId) && !q.occurrence ? { ...q, occurrence: keyOf(q) } : q));
  const [moved] = plan.splice(from, 1);
  plan.splice(to, 0, moved);
  return { plan, sets };
}

/**
 * Removes plan entry `i` from a running workout with the sets logged on it and what it was being set up
 * with. A superset, giant set or circuit loses the member; one left with a single member is no longer a group.
 */
export function dropFromPlan(s: Pick<Session, 'plan' | 'sets' | 'drafts' | 'groups' | 'current'>, i: number): Pick<Session, 'plan' | 'sets' | 'drafts' | 'groups' | 'current'> {
  const p = s.plan[i];
  if (!p) return { plan: s.plan, sets: s.sets, drafts: s.drafts, groups: s.groups, current: s.current };
  const key = keyOf(p);
  const sets = s.sets.filter((x) => !belongs(x, s.plan, i));
  let plan = s.plan.filter((_, k) => k !== i);
  // Group members are entry keys (or exercise ids); the exercise id goes only when no other entry has it.
  const gone = (m: string) => m === key || (m === p.exerciseId && !plan.some((q) => q.exerciseId === p.exerciseId));
  const groups = s.groups?.map((g) => ({ ...g, members: g.members.filter((m) => !gone(m)) }));
  const left = new Set(plan.map((q) => q.superset).filter((g): g is string => !!g).filter((g) => plan.filter((q) => q.superset === g).length >= 2));
  plan = plan.map((q) => (q.superset && !left.has(q.superset) ? { ...q, superset: undefined } : q));
  const kept = groups?.filter((g) => left.has(g.id));
  const drafts = s.drafts && key in s.drafts ? Object.fromEntries(Object.entries(s.drafts).filter(([k]) => k !== key)) : s.drafts;
  return { plan, sets, drafts, groups: kept?.length ? kept : undefined, current: s.current === key ? undefined : s.current };
}

// ---------------------------------------------------------------------------------------------------
// Steps

/** How each step is named everywhere: its short label (D1, RP1), its name, and the word for one of it ("Log mini-set"). */
export const STEP_LABEL: Record<StepKind, { short: string; name: string; one: string }> = {
  drop: { short: 'D', name: 'Drop set', one: 'drop' },
  restPause: { short: 'RP', name: 'Rest-pause', one: 'mini-set' },
  myoRep: { short: 'M', name: 'Myo-reps', one: 'myo-rep' },
  cluster: { short: 'C', name: 'Cluster', one: 'cluster' },
  mechanicalDrop: { short: 'V', name: 'Easier variation', one: 'easier variation' },
  partials: { short: 'P', name: 'Partials', one: 'partials' },
};

/** The small set to do now after a set, from what is set up on the workout screen: "C1" and "Cluster 1 of 3"; null for a set. */
export function stepNow(p: Pick<Prescription, 'technique'>, d: { technique?: StepKind; step?: number; count?: number } | undefined) {
  if (!d?.technique) return null;
  const { short, name } = STEP_LABEL[d.technique], step = d.step ?? 1;
  return { step, tag: `${short}${step}`, words: `${name} ${step} of ${d.count ?? p.technique?.count ?? 1}` };
}

/** Steps that keep the weight unless the plan says otherwise. */
const SAME_WEIGHT: StepKind[] = ['restPause', 'myoRep', 'cluster', 'partials', 'mechanicalDrop'];

/**
 * A step's weight from the step before: a drop is a share of it, rounded to what the equipment allows
 * (the next lighter weight when rounding lands on the same, null when there is nothing lighter); the
 * others keep it unless the plan gives a share.
 */
export function stepWeight(prevKg: number, e: Pick<Extension, 'kind' | 'loadPercent'>, snap: (kg: number) => number, stepKg: number): number | null {
  if (SAME_WEIGHT.includes(e.kind) && (e.loadPercent === undefined || e.loadPercent >= 100)) return prevKg;
  let kg = snap(scaled(prevKg, (e.loadPercent ?? 80) / 100));
  if (kg >= prevKg) kg = snap(prevKg - stepKg);
  return (kg > 0 || prevKg < 0) && kg < prevKg ? kg : null;
}

/** The steps logged under each working set (by its id), in the order they were done: drops, mini-sets, partials. */
export function chainsOf(sets: WorkoutSet[]): Record<string, WorkoutSet[]> {
  const out: Record<string, WorkoutSet[]> = {};
  let owner: string | null = null;
  for (const x of sets) {
    if (x.warmup) continue;
    if (!x.technique) owner = x.id;
    else if (owner) (out[owner] ??= []).push(x);
  }
  return out;
}

/** Whether a series stops after a mini-set: myo-reps end when reps fall under the plan's floor. */
export const stopsAfter = (e: Extension | undefined, reps: number) => !!e && e.kind === 'myoRep' && e.stopBelowReps !== undefined && reps < e.stopBelowReps;

/** One planned step in words, for a plan preview: "Drop set −25% (75% of the weight before) · no rest · up to 15 reps · RIR 1". A written series once. */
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
    const text = e.kind === 'drop' ? `${STEP_LABEL.drop.name} −${100 - (e.loadPercent ?? 80)}% (${e.loadPercent ?? 80}% of the weight before) · no rest · ${cap}`
      : e.kind === 'restPause' ? `${STEP_LABEL.restPause.name} · ${e.restBeforeSeconds} s pause · same weight · ${cap}`
      : e.kind === 'myoRep' ? `${STEP_LABEL.myoRep.name} × ${n} · ${e.restBeforeSeconds} s between · same weight · up to ${e.maxReps} each${e.stopBelowReps ? `, stop under ${e.stopBelowReps}` : ''} · RIR ${e.rir}`
      : e.kind === 'cluster' ? `${n} more bout${n === 1 ? '' : 's'} of ${e.maxReps} · ${e.restBeforeSeconds} s between · same weight (one set)`
      : e.kind === 'mechanicalDrop' ? `Then ${e.variant ?? 'an easier variation'} · ${e.loadPercent && e.loadPercent < 100 ? `${e.loadPercent}%` : 'same weight'} · ${e.restBeforeSeconds ? `${e.restBeforeSeconds} s` : 'no rest'} · ${cap}`
      : `Lengthened ${STEP_LABEL.partials.name.toLowerCase()} · no rest · same weight · ${cap}`;
    out.push({ id: e.series?.id ?? e.id, kind: e.kind, text, optional: e.optional });
  }
  return out;
}
