// Energy and nutrient ledgers (final specification P4, N01–N06).
// - A day completes itself once it is over: any past day with food logged is complete (food added later just
//   joins it). Today is partial until it ends; a day with nothing logged is missing. Partial and missing days
//   are left out of the intake mean (never counted as zero), with the denominator shown.
// - The energy review: every 14 days, only with enough complete days and weigh-ins spread over both weeks; a
//   proposal moves the target by at most a capped step toward the chosen gain band and is never applied
//   without confirmation. Bodyweight change is not split into fat and muscle; no 7700 kcal/kg conversion.
// - A nutrient's day: what is known from food, from supplements, and how many items have no value. With
//   unknowns, being under an upper level cannot be declared; no upper estimate is invented.
import { addDays, DAY } from './dates.ts';
import { macroEnergy } from './nutrition.ts';
import type { Reference } from './references.ts';
import type { BodyEntry, FoodEntry, Intake, NutritionTargets } from './types.ts';

type DayStatus = 'complete' | 'partial' | 'missing';

/** Every day before today with food logged: the days that count as complete (no confirmation asked). */
export function completeDays(entries: Pick<FoodEntry, 'date'>[], today: string): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  for (const e of entries) if (e.date < today) out[e.date] = true;
  return out;
}

/** Complete (see completeDays); else partial when something was logged; else missing. */
function dayStatus(date: string, entries: FoodEntry[], complete: Record<string, boolean>): DayStatus {
  if (complete[date]) return 'complete';
  return entries.some((e) => e.date === date) ? 'partial' : 'missing';
}

export interface IntakeWindow { mean: { kcal: number; protein: number; carbs: number; fat: number } | null; complete: number; partial: number; missing: number; days: number }

/** Mean intake over complete days only, from `from` to `to`. */
export function intakeMean(entries: FoodEntry[], complete: Record<string, boolean>, from: string, to: string): IntakeWindow {
  let n = 0, partial = 0, missing = 0, days = 0;
  const sum = { kcal: 0, protein: 0, carbs: 0, fat: 0 };
  for (let d = from; d <= to; d = addDays(d, 1)) {
    days++;
    const st = dayStatus(d, entries, complete);
    if (st === 'partial') { partial++; continue; }
    if (st === 'missing') { missing++; continue; }
    n++;
    for (const e of entries) if (e.date === d) { sum.kcal += e.nutrients.kcal; sum.protein += e.nutrients.protein; sum.carbs += e.nutrients.carbs; sum.fat += e.nutrients.fat; }
  }
  return { mean: n ? { kcal: Math.round(sum.kcal / n), protein: Math.round(sum.protein / n), carbs: Math.round(sum.carbs / n), fat: Math.round(sum.fat / n) } : null, complete: n, partial, missing, days };
}

/** Least-squares bodyweight slope (kg a week) over the dated weigh-ins in the window, with how they spread. */
export function weightTrend(body: BodyEntry[], from: string, to: string) {
  const pts = body.filter((b) => b.weightKg !== null && b.date >= from && b.date <= to).map((b) => ({ t: Date.parse(`${b.date}T12:00:00Z`) / DAY, kg: b.weightKg! }));
  const mid = addDays(from, 7);
  const firstWeek = body.filter((b) => b.weightKg !== null && b.date >= from && b.date < mid).length;
  if (pts.length < 2) return { weighIns: pts.length, firstWeek, secondWeek: pts.length - firstWeek, kgPerWeek: null, latestKg: pts[pts.length - 1]?.kg ?? null };
  const mt = pts.reduce((a, p) => a + p.t, 0) / pts.length, mk = pts.reduce((a, p) => a + p.kg, 0) / pts.length;
  const slope = pts.reduce((a, p) => a + (p.t - mt) * (p.kg - mk), 0) / Math.max(1e-9, pts.reduce((a, p) => a + (p.t - mt) ** 2, 0));
  return { weighIns: pts.length, firstWeek, secondWeek: pts.length - firstWeek, kgPerWeek: Math.round(slope * 7 * 1000) / 1000, latestKg: pts[pts.length - 1].kg };
}

export interface EnergySettings {
  /** Weekly bodyweight change wanted, as % of bodyweight (gain positive): the person's band. */
  bandPct: [number, number];
  minCompleteDays: number; // default 10 of 14
  minWeighIns: number; // default 8 of 14, at least 3 in each week
  stepKcal: number; // a proposal moves this much (default 100)
  maxKcal: number; // never more than this per review (default 150)
}
// The band starts near the lower end (0.25–0.35 %), as the contract asks until the trend is reliable; the
// person can widen it to 0.5 % in the review.
export const ENERGY_DEFAULTS: EnergySettings = { bandPct: [0.25, 0.35], minCompleteDays: 10, minWeighIns: 8, stepKcal: 100, maxKcal: 150 };
/** Reviews are 14 days apart: the window after a review holds only days eaten on the target then set. */
const REVIEW_DAYS = 14;
/** The next review date after the last one (null: a review can happen now). */
export const nextReviewOn = (lastReviewAt: string | null) => (lastReviewAt ? addDays(lastReviewAt, REVIEW_DAYS) : null);

export interface EnergyReview {
  eligible: boolean;
  reasons: string[];
  intake: IntakeWindow;
  trend: ReturnType<typeof weightTrend>;
  ratePct: number | null;
  proposal: { deltaKcal: number; targets: NutritionTargets; mismatchKcal: number } | null;
  text: string;
}

/** Macros' energy at 4/9/4 kcal per gram: shown beside the target so rounding differences are visible. */
export const macroKcal = (t: Pick<NutritionTargets, 'protein' | 'carbs' | 'fat'>) => { const x = macroEnergy(t); return x.protein + x.carbs + x.fat; };

/** The review of the last 14 days ending `today`. A proposal is a suggestion: applying it is the person's call. */
export function energyReview(entries: FoodEntry[], complete: Record<string, boolean>, body: BodyEntry[], targets: NutritionTargets, today: string, s: EnergySettings = ENERGY_DEFAULTS, ctx: { lastReviewAt: string | null; ill: boolean | null } = { lastReviewAt: null, ill: null }): EnergyReview {
  const from = addDays(today, -(REVIEW_DAYS - 1));
  const intake = intakeMean(entries, complete, from, today);
  const trend = weightTrend(body, from, today);
  const reasons: string[] = [];
  const due = nextReviewOn(ctx.lastReviewAt);
  if (due && today < due) reasons.push(`Next review on ${due}: every ${REVIEW_DAYS} days, so the days counted are all on the current target`);
  if (ctx.ill) reasons.push('Ill in these two weeks: weight and appetite are not typical, so nothing changes');
  if (intake.complete < s.minCompleteDays) reasons.push(`${intake.complete} of ${s.minCompleteDays} complete food days needed`);
  if (trend.weighIns < s.minWeighIns) reasons.push(`${trend.weighIns} of ${s.minWeighIns} weigh-ins needed`);
  else if (trend.firstWeek < 3 || trend.secondWeek < 3) reasons.push('Weigh-ins are not spread over both weeks');
  const ratePct = trend.kgPerWeek !== null && trend.latestKg ? Math.round((trend.kgPerWeek / trend.latestKg) * 10000) / 100 : null;
  if (reasons.length || ratePct === null) {
    return { eligible: false, reasons, intake, trend, ratePct, proposal: null, text: 'Not enough information to change anything: the target stays as it is.' };
  }
  const [lo, hi] = s.bandPct;
  let delta = 0;
  if (ratePct < lo) delta = Math.min(s.stepKcal, s.maxKcal);
  else if (ratePct > hi) delta = -Math.min(s.stepKcal, s.maxKcal);
  if (!delta) return { eligible: true, reasons, intake, trend, ratePct, proposal: null, text: `Within your band (${lo}–${hi}% a week): no change.` };
  // Protein and fat kept; carbohydrate takes the change (4 kcal per gram).
  const carbs = Math.max(0, Math.round(targets.carbs + delta / 4));
  const next = { ...targets, kcal: targets.kcal + delta, carbs };
  return {
    eligible: true, reasons, intake, trend, ratePct, proposal: { deltaKcal: delta, targets: next, mismatchKcal: Math.round(macroKcal(next) - next.kcal) },
    text: `${ratePct > hi ? 'Above' : 'Below'} your band (${ratePct}% a week vs ${lo}–${hi}%): ${delta > 0 ? '+' : ''}${delta} kcal a day suggested, protein and fat unchanged. Check fluid shifts, training and how complete your logging was before applying.`,
  };
}

export interface NutrientDay { food: number; foodUnknown: number; supplements: number; supplementUnknown: number; known: number }

/** One nutrient on one day: known amounts from food and supplements, and items with no value for it. */
export function nutrientDay(key: string, date: string, entries: FoodEntry[], intakes: Intake[]): NutrientDay {
  let food = 0, foodUnknown = 0, supplements = 0, supplementUnknown = 0;
  for (const e of entries) {
    if (e.date !== date) continue;
    const v = e.nutrients.micro?.[key];
    if (v === undefined || v === null) foodUnknown++; else food += v;
  }
  for (const i of intakes) {
    if (i.date !== date || !i.nutrients) continue;
    const v = i.nutrients.micro?.[key];
    if (v === undefined || v === null) continue; // a supplement without this nutrient on its label: none of it
    supplements += v;
  }
  return { food, foodUnknown, supplements, supplementUnknown, known: food + supplements };
}

/**
 * Against an upper level, with its scope: over (the known part is already above), under (everything known
 * and below), unknown (something has no value: under cannot be said), or notEvaluable (the level is about
 * a form the data does not separate, such as preformed vitamin A).
 */
export function upperStatus(d: NutrientDay, r: Reference | null): 'over' | 'under' | 'unknown' | 'notEvaluable' | 'none' {
  if (!r?.upper) return 'none';
  if (r.upper.scope === 'form') return 'notEvaluable';
  const amount = r.upper.scope === 'supplemental' ? d.supplements : d.known;
  const open = r.upper.scope === 'supplemental' ? d.supplementUnknown : d.foodUnknown + d.supplementUnknown;
  if (amount > r.upper.value) return 'over';
  return open ? 'unknown' : 'under';
}
