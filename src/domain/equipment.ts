// Equipment and machine profiles: the weights a machine, rack or stack can actually be set to, and the
// rules that keep progression honest about them.
//
// A weight suggestion is only useful if it can be loaded. Each profile lists what is available (a step
// from a start to an end with optional add-on weights, or every weight one by one for irregular stacks
// and dumbbell racks); suggestions snap to it and steps are taken from it. Sets keep the profile they
// were done on, and only sets on the same profile are compared, so a different machine never reads as
// getting stronger or weaker.
import type { EquipmentProfile, Exercise, ProfileUse, WorkoutSet } from './types.ts';

/** Dumbbells/kettlebells held at once by default: one for one-arm, single-leg and goblet work, else two. */
export function defaultImplements(e: Exercise | undefined): 1 | 2 {
  if (!e || !['dumbbell', 'kettlebell'].includes(e.equipment)) return 1;
  if (/(one|single)[- ]?(arm|hand|leg)|goblet|pullover|svend|tibialis|single dumbbell|one dumbbell|concentration/i.test(e.name)) return 1;
  return e.equipment === 'kettlebell' && !/double|two/i.test(e.name) ? 1 : 2;
}

const EPS = 1e-6;
const r3 = (v: number) => Math.round(v * 1000) / 1000;

/** Every weight a profile can be set to, in kg, lightest first. */
export function weightsOf(p: Pick<EquipmentProfile, 'weights'>): number[] {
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
  return [...new Set(base.map(r3))].sort((a, b) => a - b);
}

/** The nearest available weight (the lighter one on a tie: never more than asked by rounding). */
export function snapTo(p: Pick<EquipmentProfile, 'weights'>, kg: number): number {
  const all = weightsOf(p);
  if (!all.length) return kg;
  let best = all[0];
  for (const x of all) if (Math.abs(x - kg) < Math.abs(best - kg) - EPS) best = x;
  return best;
}

/** The next weight up from `kg`, or null at the top. */
export const above = (p: Pick<EquipmentProfile, 'weights'>, kg: number) => weightsOf(p).find((x) => x > kg + EPS) ?? null;
/** The next weight down from `kg`, or null at the bottom. */
export const below = (p: Pick<EquipmentProfile, 'weights'>, kg: number) => [...weightsOf(p)].reverse().find((x) => x < kg - EPS) ?? null;

/** The step up from `kg` on this profile (the step down at the top). */
export function stepFrom(p: Pick<EquipmentProfile, 'weights'>, kg: number) {
  const up = above(p, kg);
  if (up !== null) return r3(up - kg);
  const down = below(p, kg);
  return down !== null ? r3(kg - down) : 0;
}

/**
 * Whether a set can be compared with sets on the profile in use: done on the same profile, or logged
 * before profiles were set when the profile was marked as the one used then. No profile in use: only
 * sets logged without one.
 */
export function comparable(x: Pick<WorkoutSet, 'profileId'>, use: ProfileUse | undefined) {
  if (!use) return !x.profileId;
  return x.profileId === use.profileId || (!x.profileId && use.includesEarlier);
}

/** The weights in words, for the profile list: "5–100 kg by 5, + 1.25 / 2.5" or "12 weights, 2–40 kg". */
export function weightsText(p: Pick<EquipmentProfile, 'weights'>) {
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
