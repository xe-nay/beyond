// Coach rules a plan can carry: "if the set was harder than planned, suggest 30 s more rest". Each rule
// is data (a metric, a comparison, an action with a bounded amount), never code. Rules only suggest:
// nothing changes until it is accepted on the workout screen, and every answer is kept with the session.
// A rule whose metric is missing (no RIR entered) does not fire; each fires once per exercise per session.

export type Metric = 'actualRir' | 'rirBelowTarget' | 'repsBelowMin' | 'repsAboveMax';
export type Op = '<' | '<=' | '>' | '>=' | '==';
export type Action = 'addRestSeconds' | 'changeLoadPercent' | 'skipOptionalExtensions';

export interface Rule {
  id: string;
  when: { metric: Metric; op: Op; value: number };
  then: { action: Action; amount?: number };
  /** Catalog exercise ids or the plan's exercise ids it applies to; every exercise when missing. */
  exercises?: string[];
}

export const METRICS: Record<Metric, string> = {
  actualRir: 'reps in reserve you logged',
  rirBelowTarget: 'how much harder than planned (planned RIR − logged RIR)',
  repsBelowMin: 'reps short of the range (lowest target − reps done)',
  repsAboveMax: 'reps above the range (reps done − highest target)',
};
const OPS: Op[] = ['<', '<=', '>', '>=', '=='];
/** The bounds an action's amount must stay within. */
const AMOUNT: Record<Action, [number, number] | null> = { addRestSeconds: [5, 180], changeLoadPercent: [-20, 10], skipOptionalExtensions: null };

type Report = (path: string, expected: string, got?: unknown, fix?: string) => void;
const ID = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/;

/** Reads rules from a file, reporting anything outside the allowed metrics, actions and bounds. */
export function readRules(v: unknown, path: string, report: Report): Rule[] {
  if (!Array.isArray(v) || v.length > 20) { report(path, 'a list of up to 20 rules', v); return []; }
  const out: Rule[] = [];
  const ids = new Set<string>();
  v.forEach((r: any, i: number) => {
    const at = `${path}[${i}]`;
    if (!r || typeof r !== 'object' || Array.isArray(r)) return report(at, 'a rule object', r);
    for (const k of Object.keys(r)) if (!['id', 'when', 'then', 'exercises'].includes(k)) report(`${at}.${k}`, 'one of id, when, then, exercises', k, 'Remove it.');
    let ok = true;
    if (typeof r.id !== 'string' || !ID.test(r.id) || ids.has(r.id)) { report(`${at}.id`, 'a unique id', r.id); ok = false; } else ids.add(r.id);
    const w = r.when ?? {};
    for (const k of Object.keys(w)) if (!['metric', 'op', 'value'].includes(k)) { report(`${at}.when.${k}`, 'one of metric, op, value', k); ok = false; }
    if (!(w.metric in METRICS)) { report(`${at}.when.metric`, `one of ${Object.keys(METRICS).map((x) => `"${x}"`).join(', ')}`, w.metric); ok = false; }
    if (!OPS.includes(w.op)) { report(`${at}.when.op`, `one of ${OPS.map((x) => `"${x}"`).join(', ')}`, w.op); ok = false; }
    if (typeof w.value !== 'number' || !Number.isFinite(w.value) || Math.abs(w.value) > 50) { report(`${at}.when.value`, 'a number from −50 to 50', w.value); ok = false; }
    const t = r.then ?? {};
    for (const k of Object.keys(t)) if (!['action', 'amount'].includes(k)) { report(`${at}.then.${k}`, 'one of action, amount', k); ok = false; }
    if (!(t.action in AMOUNT)) { report(`${at}.then.action`, `one of ${Object.keys(AMOUNT).map((x) => `"${x}"`).join(', ')}`, t.action); ok = false; }
    else {
      const b = AMOUNT[t.action as Action];
      if (b && (typeof t.amount !== 'number' || !Number.isFinite(t.amount) || t.amount < b[0] || t.amount > b[1] || t.amount === 0)) { report(`${at}.then.amount`, `a number from ${b[0]} to ${b[1]}, not 0`, t.amount); ok = false; }
      if (!b && t.amount !== undefined) { report(`${at}.then.amount`, 'nothing for this action', t.amount); ok = false; }
    }
    if (r.exercises !== undefined && (!Array.isArray(r.exercises) || r.exercises.length > 100 || r.exercises.some((x: unknown) => typeof x !== 'string'))) { report(`${at}.exercises`, 'a list of exercise ids', r.exercises); ok = false; }
    if (ok) out.push({ id: r.id, when: { metric: w.metric, op: w.op, value: w.value }, then: { action: t.action, ...(t.amount !== undefined ? { amount: t.amount } : {}) }, ...(r.exercises ? { exercises: r.exercises } : {}) });
  });
  return out;
}

/** What a logged working set shows, for the rules. Missing values stay null: no rule fires on them. */
export function metricsOf(set: { reps: number; rir: number | null }, target: { minReps: number; maxReps: number; rir: number }): Record<Metric, number | null> {
  return {
    actualRir: set.rir,
    rirBelowTarget: set.rir === null ? null : target.rir - set.rir,
    repsBelowMin: target.minReps - set.reps,
    repsAboveMax: set.reps - target.maxReps,
  };
}

export interface Suggestion { rule: string; action: Action; amount?: number; text: string; why: string }

const holds = (v: number, op: Op, x: number) => (op === '<' ? v < x : op === '<=' ? v <= x : op === '>' ? v > x : op === '>=' ? v >= x : v === x);

/** The suggestions due after a set: rules that apply to the exercise, whose metric is known, not fired yet. */
export function suggest(rules: Rule[], m: Record<Metric, number | null>, exercise: { exerciseId: string; occurrence?: string }, fired: Set<string>): Suggestion[] {
  const out: Suggestion[] = [];
  for (const r of rules) {
    if (r.exercises && !r.exercises.includes(exercise.exerciseId) && !(exercise.occurrence && r.exercises.includes(exercise.occurrence))) continue;
    if (fired.has(`${r.id}:${exercise.exerciseId}`)) continue;
    const v = m[r.when.metric];
    if (v === null || !holds(v, r.when.op, r.when.value)) continue;
    const a = r.then.amount ?? 0;
    const text = r.then.action === 'addRestSeconds' ? `Rest ${a > 0 ? `${a} s longer` : `${-a} s shorter`} before the next set`
      : r.then.action === 'changeLoadPercent' ? `${a > 0 ? 'Add' : 'Take off'} about ${Math.abs(a)}% on the next set`
      : 'Skip the optional drop and rest-pause steps today';
    out.push({ rule: r.id, action: r.then.action, ...(r.then.amount !== undefined ? { amount: r.then.amount } : {}), text, why: `${METRICS[r.when.metric]} was ${v} (rule: ${r.when.op} ${r.when.value})` });
  }
  return out;
}

/**
 * The app's own suggestion (not a plan rule), kept apart and labelled "App suggestion": only when a
 * deviation repeats. Two working sets of the same exercise in a row, each 2 or more reps harder than
 * planned, suggest about 5% less on the next set. One hard set alone changes nothing; unknown RIR never
 * counts; it fires once per exercise per workout.
 */
export function appSuggestion(
  before: { rir: number | null; target?: { rir: number } } | undefined,
  now: { rir: number | null },
  target: { rir: number } | null,
  exerciseId: string,
  fired: Set<string>,
): (Suggestion & { exerciseId: string; source: 'app' }) | null {
  if (!target || now.rir === null || target.rir - now.rir < 2 || fired.has(`app:repeated-effort:${exerciseId}`)) return null;
  if (!before || before.rir === null || !before.target || before.target.rir - before.rir < 2) return null;
  return {
    rule: 'app:repeated-effort', action: 'changeLoadPercent', amount: -5, exerciseId, source: 'app',
    text: 'Take about 5% off the next set',
    why: `two sets in a row were 2 or more reps harder than planned (RIR ${before.rir} and ${now.rir}, planned ${before.target.rir} and ${target.rir}); one hard set alone is not a reason to change anything`,
  };
}
