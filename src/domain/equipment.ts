// Equipment and machine profiles: the weights a machine, rack or stack can actually be set to, and the
// rules that keep progression honest about them.
//
// A weight suggestion is only useful if it can be loaded. Each profile lists what is available (a step
// from a start to an end with optional add-on weights, or every weight one by one for irregular stacks
// and dumbbell racks); suggestions snap to it and steps are taken from it. Sets keep the profile they
// were done on, and only sets on the same profile are compared, so a different machine never reads as
// getting stronger or weaker.
import { BARS, dumbbellStep, roundTo, toDisplay, toKg } from './plates.ts';
import type { BarSetup, EquipmentProfile, Exercise, ProfileUse, Session, Unit, WorkoutSet } from './types.ts';

/**
 * The one rule for which weights an exercise can be set to, used by the workout screen, Today, the exercise
 * page and the weight control (calc.startFor wraps it for start weights). A machine profile's own weights
 * when the exercise has one; otherwise:
 * - step(kg) / snap(kg), what suggestions use: plates and stacks 2.5 kg / 5 lb; dumbbells and kettlebells
 *   the dumbbell rack (dumbbellStep: odd bells such as 14 kg stay reachable)
 * - displayStep(kg), the weight control's + / − in the unit shown: as above, kettlebells 4 kg / 5 lb a press
 * - unitSwitch(kg), switching kg ↔ lb: plates and dumbbells snap as above; stacks, kettlebells and bodyweight
 *   to 0.5 kg / 1 lb so the weight barely moves
 * - bar (kg), plates on a bar of another weight: the plates move by the step, the bar stays (a 9 kg Smith bar
 *   goes 9, 19, 29, never 20). Under the bar's weight the usual steps are kept.
 * All weights in kg except displayStep. Behaviour is pinned by governance.test.ts.
 */
export function loadRounding(kind: 'barbell' | 'dumbbell' | 'kettlebell' | 'stack' | 'bodyweight', unit: Unit, profile?: Weights, bar?: number) {
  const unitStep = (kg: number) => {
    const v = toDisplay(kg, unit);
    return kind === 'dumbbell' || kind === 'kettlebell' ? dumbbellStep(unit, v) : unit === 'kg' ? 2.5 : 5;
  };
  const step = (kg: number) => {
    if (profile) { const st = stepFrom(profile, kg); if (st > 0) return st; }
    return toKg(unitStep(kg), unit);
  };
  const from = kind === 'barbell' && bar ? toDisplay(bar, unit) : 0;
  const snap = (kg: number) => {
    if (profile) return snapTo(profile, kg);
    const v = toDisplay(kg, unit), base = v >= from - 0.01 ? from : 0;
    return toKg(r3(base + roundTo(v - base, unitStep(kg))), unit);
  };
  return {
    step,
    snap,
    displayStep: (kg: number) => (profile ? toDisplay(step(kg), unit) : kind === 'kettlebell' ? (unit === 'kg' ? 4 : 5) : unitStep(kg)),
    unitSwitch: (kg: number) => (profile ? snapTo(profile, kg) : kind === 'barbell' || kind === 'dumbbell' ? snap(kg) : toKg(roundTo(toDisplay(kg, unit), unit === 'kg' ? 0.5 : 1), unit)),
  };
}

// How far a weight wheel goes when the equipment does not say, in kg.
const TOP = { barbell: 300, dumbbell: 60, kettlebell: 48, stack: 150, bodyweight: 100 } as const;

/**
 * Every weight a wheel offers for an exercise, in kg, lightest first: the machine's own weights when it has
 * them; else from the empty bar (or the lightest bell, or no added load) up by loadRounding's own steps.
 * `now` is always on it, whatever it is, and there are weights above it. On a machine that helps (`help`) they are
 * under zero, from the most help to none.
 */
export function weightChoices(kind: keyof typeof TOP, unit: Unit, o: { profile?: Weights; bar?: BarSetup; now: number; help?: boolean }): number[] {
  const plates = o.bar && !o.bar.fixed ? o.bar.kg : undefined;
  const { displayStep } = loadRounding(kind, unit, undefined, plates);
  let all: number[] = [];
  if (o.profile) all = weightsOf(o.profile);
  else if (o.help) {
    for (let v = 0; v <= toDisplay(TOP.bodyweight, unit) + EPS; v += displayStep(0)) all.unshift(v ? -toKg(v, unit) : 0);
  } else {
    const top = Math.max(kind === 'barbell' && o.bar?.fixed ? 60 : TOP[kind], o.now * 1.2 + 10);
    const first = kind === 'bodyweight' ? 0 : kind === 'barbell' && plates !== undefined ? plates : toKg(displayStep(0), unit);
    for (let v = toDisplay(first, unit); toKg(v, unit) <= top + EPS && all.length < 400; v = r3(v + displayStep(toKg(v, unit)))) all.push(toKg(v, unit));
  }
  return all.some((x) => Math.abs(x - o.now) < 0.02) ? all : [...all, o.now].sort((a, b) => a - b);
}

// The heaviest weight that can be typed, in kg: over any real load, so a missed decimal point (1000 for 100.0)
// cannot be saved as it is.
const MOST = 600;

/** A weight typed by hand (in the unit shown), in kg: to the quarter kilo or half pound, from 0 to 600 kg. */
export const typedWeight = (v: number, unit: Unit) => Math.min(MOST, Math.max(0, toKg(roundTo(v, unit === 'kg' ? 0.25 : 0.5), unit)));

/** Bars are remembered per exercise; every Smith exercise shares the one Smith machine. */
export const barKey = (e: Pick<Exercise, 'id' | 'equipment'>) => (e.equipment === 'smith' ? 'smith' : e.id);

/**
 * The bar an exercise is done with: as set by hand, else a 9 kg Smith bar; a fixed barbell off the rack for curls,
 * extensions, raises and other small barbell work; an EZ bar of 10 kg; and the 20 kg (45 lb) bar for the rest.
 * Undefined for anything not done with a bar.
 */
export function barOf(e: Pick<Exercise, 'id' | 'name' | 'equipment'> | undefined, saved: Record<string, BarSetup> | undefined, unit: Unit): BarSetup | undefined {
  if (!e || !['barbell', 'ez-bar', 'smith', 'trap-bar'].includes(e.equipment)) return undefined;
  const mine = saved?.[barKey(e)];
  if (mine) return mine;
  if (e.equipment === 'smith') return { fixed: false, kg: 9 };
  const small = /curl|skull|extension|upright|pullover|wrist|(front|shoulder|straight) raise|triceps press/i.test(e.name) && !/calf|bench press/i.test(e.name);
  const kg = e.equipment === 'ez-bar' ? 10 : toKg(BARS[unit], unit);
  return { fixed: small && e.equipment !== 'trap-bar', kg };
}

/** Dumbbells/kettlebells held at once by default: one for one-arm, single-leg and goblet work, else two. */
export function defaultImplements(e: Exercise | undefined): 1 | 2 {
  if (!e || !['dumbbell', 'kettlebell'].includes(e.equipment)) return 1;
  if (/(one|single)[- ]?(arm|hand|leg)|goblet|pullover|svend|tibialis|single dumbbell|one dumbbell|concentration/i.test(e.name)) return 1;
  return e.equipment === 'kettlebell' && !/double|two/i.test(e.name) ? 1 : 2;
}

const EPS = 1e-6;
const r3 = (v: number) => Math.round(v * 1000) / 1000;

/** What a profile is read for: its weights, all under zero (`help`) on a machine that takes them off the body. */
type Weights = Pick<EquipmentProfile, 'weights'> & { help?: boolean };
export const helpProfile = <P extends Weights>(p: P | undefined): (P & { help: true }) | undefined => p && { ...p, help: true };

/** Every weight a profile can be set to, in kg, lightest first. */
export function weightsOf(p: Weights): number[] {
  const w = p.weights;
  let base: number[];
  if ('list' in w) base = w.list.filter((x) => Number.isFinite(x) && x >= 0);
  else {
    base = [];
    if (w.step > 0 && w.to >= w.from) for (let x = w.from; x <= w.to + EPS && base.length < 2000; x += w.step) base.push(r3(x));
    // Add-ons (magnets, a small plate on the pin): each on its own, and all of them together.
    const adds = (w.addOns ?? []).filter((x) => x > 0);
    if (adds.length) {
      const all = adds.reduce((a, b) => a + b, 0);
      base = [...base, ...base.flatMap((x) => [...adds.map((a) => r3(x + a)), r3(x + all)])];
    }
  }
  return [...new Set(base.map((x) => (p.help && x ? -r3(x) : r3(x))))].sort((a, b) => a - b);
}

/** The nearest available weight (the lighter one on a tie: never more than asked by rounding). */
export function snapTo(p: Weights, kg: number): number {
  const all = weightsOf(p);
  if (!all.length) return kg;
  let best = all[0];
  for (const x of all) if (Math.abs(x - kg) < Math.abs(best - kg) - EPS) best = x;
  return best;
}

/** The next weight up from `kg`, or null at the top. */
export const above = (p: Weights, kg: number) => weightsOf(p).find((x) => x > kg + EPS) ?? null;
/** The next weight down from `kg`, or null at the bottom. */
export const below = (p: Weights, kg: number) => [...weightsOf(p)].reverse().find((x) => x < kg - EPS) ?? null;

/** The step up from `kg` on this profile (the step down at the top). */
export function stepFrom(p: Weights, kg: number) {
  const up = above(p, kg);
  if (up !== null) return r3(up - kg);
  const down = below(p, kg);
  return down !== null ? r3(kg - down) : 0;
}

/**
 * Whether a set can be compared with sets on the profile in use: done on that same one. No profile in use: only sets
 * logged without one. Which machine a set was done on is written on the set, nowhere else (store.setMachine).
 */
export const comparable = (x: Pick<WorkoutSet, 'profileId'>, use: ProfileUse | undefined) => x.profileId === use?.profileId;

/**
 * Earlier versions kept "the sets logged on no machine count for the one in use" beside the machine, so those sets followed
 * every change of machine and belonged to none. They are written on the machine they counted for; done once, it finds nothing more.
 */
export function settleMachines<T extends { sessions?: Session[]; profileUse?: Record<string, ProfileUse & { includesEarlier?: boolean }> }>(s: T): T {
  const old = Object.entries(s.profileUse ?? {}).filter(([, u]) => 'includesEarlier' in u);
  if (!old.length) return s;
  const to = new Map(old.filter(([, u]) => u.includesEarlier).map(([id, u]) => [id, u.profileId]));
  return {
    ...s,
    profileUse: Object.fromEntries(Object.entries(s.profileUse!).map(([id, u]) => [id, { profileId: u.profileId }])),
    sessions: s.sessions?.map((x) => (x.sets.some((y) => !y.profileId && to.has(y.exerciseId)) ? { ...x, sets: x.sets.map((y) => (!y.profileId && to.has(y.exerciseId) ? { ...y, profileId: to.get(y.exerciseId) } : y)) } : x)),
  };
}

/** The profile an exercise uses (and how its history is compared), from the saved choices. */
export function profileOf(exerciseId: string, use: Record<string, ProfileUse>, profiles: EquipmentProfile[]) {
  const u = use[exerciseId];
  return { use: u, profile: u ? profiles.find((x) => x.id === u.profileId) : undefined };
}

/** The machines of an exercise, by name: the ones made for it and the one it uses. A machine never shows under another exercise. */
export const machinesFor = (exerciseId: string, profiles: EquipmentProfile[], use?: ProfileUse) =>
  profiles.filter((p) => p.exercises?.includes(exerciseId) || p.id === use?.profileId).sort((a, b) => a.name.localeCompare(b.name));

/**
 * The weights a stack is known to have, from what was logged on it (one list per workout, oldest first), when that
 * shows it does not go by the usual steps: 35, 42, 49 is a stack in 7s, and 47.5 cannot be set on it.
 * - Undefined while every weight fits 1.25 kg or 2.5 lb: nothing says then that the usual steps are wrong.
 * - The step is the one most logged sets agree on (at least half of them), carried on down to the first plate, for
 *   warm-ups and lighter sets, and up to twice the heaviest. One unusual number is no proof (51 typed for 50): it
 *   takes two different ones that fit the step, or one used in two workouts with no other weight closer to it than
 *   the step (55 beside 56 says 56 is not on a stack in 3.5s).
 * - No such step: the usual steps, counted from the usual weights logged. An odd one is only added to them, never
 *   counted from (56 typed for 55 must not make the next steps 58.5 and 61), unless nothing else was logged.
 * - A weight off the steps stays when two sets used it or it is the heaviest of the latest workout: a small add-on
 *   is real, a stray number is not.
 * A machine profile always speaks first.
 */
export function learnedWeights(workouts: number[][], unit: Unit): Pick<EquipmentProfile, 'weights'> | undefined {
  const days = workouts.map((d) => d.filter((x) => x > 0).map(r3)).filter((d) => d.length);
  const away = (v: number, step: number) => Math.abs(v - Math.round(v / step) * step);
  const seen = new Map<number, { kg: number; sets: number; days: number; odd: boolean }>();
  for (const day of days) {
    for (const kg of day) {
      const w = seen.get(kg) ?? { kg, sets: 0, days: 0, odd: away(kg, 1.25) > 0.03 && away(toDisplay(kg, 'lb'), 2.5) > 0.03 };
      w.sets++;
      seen.set(kg, w);
    }
    for (const kg of new Set(day)) seen.get(kg)!.days++;
  }
  const all = [...seen.values()].sort((x, y) => x.kg - y.kg);
  const latest = days.length ? Math.max(...days[days.length - 1]) : 0;
  const real = all.filter((w) => w.sets > 1 || w.kg === latest);
  if (!real.some((w) => w.odd) && all.filter((w) => w.odd).length < 2) return undefined;

  // Steps a stack is made in, widest first: 10 to 2.5 kg by halves, then 20 to 5 lb.
  const steps = [...Array.from({ length: 16 }, (_, i) => 10 - i / 2), ...Array.from({ length: 16 }, (_, i) => toKg(20 - i, 'lb'))];
  const near = (kg: number, at: number, step: number) => away(kg - at, step) < 0.06;
  const total = all.reduce((n, w) => n + w.sets, 0);
  let found: { at: number; step: number; rank: number } | undefined;
  for (const { kg: at } of all.filter((w) => w.odd)) for (const step of steps) {
    const fit = all.filter((w) => near(w.kg, at, step)), odd = fit.filter((w) => w.odd);
    if (fit.length < 2) continue;
    if (odd.length < 2 && (odd[0].days < 2 || all.some((w) => w.kg !== at && Math.abs(w.kg - at) < step - 0.06))) continue;
    const sets = fit.reduce((n, w) => n + w.sets, 0);
    // Stacks mostly start at their own step (7, 14, 21), so such a step is taken before one with another start.
    const rank = sets + (away(at, step) < 0.06 ? total : 0);
    if (sets * 2 >= total && rank > (found?.rank ?? 0)) found = { at, step, rank };
  }

  const top = all[all.length - 1].kg;
  const run = (from: number, step: number) => {
    const out: number[] = [];
    for (let kg = from; kg > 0.5; kg -= step) out.push(r3(kg));
    for (let kg = from + step; kg <= top * 2; kg += step) out.push(r3(kg));
    return out;
  };
  let list: number[];
  if (found) {
    const { at, step } = found;
    list = [...run(at, step), ...real.map((w) => w.kg).filter((kg) => !near(kg, at, step))];
  } else {
    const kept = all.filter((w) => !w.odd || real.includes(w)).map((w) => w.kg);
    if (!real.some((w) => w.odd)) return undefined;
    const usual = toKg(unit === 'kg' ? 2.5 : 5, unit), odd = real.filter((w) => w.odd).map((w) => w.kg);
    // Every usual step, also between the logged weights, but none within half a step of an odd one: 50 is no real
    // step up from 49. Only odd ones logged: the steps go down from the lightest and up from the heaviest.
    const low = odd[0], high = odd[odd.length - 1];
    const steps = all.some((w) => !w.odd) ? run(usual, usual) : [...run(low, usual).filter((kg) => kg < high), ...run(high, usual).filter((kg) => kg > high)];
    list = [...kept, ...steps.filter((kg) => !odd.some((o) => Math.abs(kg - o) < usual / 2))];
  }
  return { weights: { list: [...new Set(list)].sort((x, y) => x - y) } };
}

/** The weights in words, for the profile list: "5–100 kg by 5, + 1.25 / 2.5" or "12 weights, 2–40 kg". */
export function weightsText(p: Weights) {
  const w = p.weights;
  const n = (v: number) => `${Math.round(v * 100) / 100}`;
  if ('list' in w) {
    const all = weightsOf(p);
    return all.length ? `${all.length} weight${all.length === 1 ? '' : 's'}, ${n(all[0])}–${n(all[all.length - 1])} kg` : 'No weights yet';
  }
  return `${n(w.from)}–${n(w.to)} kg by ${n(w.step)}${w.addOns?.length ? `, + ${w.addOns.map(n).join(' / ')}` : ''}`;
}

/**
 * Reads "2.5, 5, 7.5, 10" into kg: weights apart by spaces, semicolons or a comma and a space; a comma
 * inside a number with one or two digits after it is a decimal comma ("6,5").
 */
export function readList(text: string): number[] {
  return text
    .split(/[\s;]+/)
    .flatMap((t) => {
      const x = t.replace(/,+$/, '');
      return /^\d+,\d{1,2}$/.test(x) ? [x.replace(',', '.')] : x.split(',');
    })
    .filter((x) => x.trim() !== '')
    .map((x) => Number(x.trim()))
    .filter((x) => Number.isFinite(x) && x >= 0);
}
