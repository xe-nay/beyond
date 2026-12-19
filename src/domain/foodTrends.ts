// Food trends over a window of days: what the Trends screen shows beyond calories and weight. Each measure
// is worked out only from what is recorded, says what it rests on (days, nights, share of calories with a
// value), and is null when there is not enough to say anything. Sources, shown beside each card:
// - Protein per kg, 1.6–2.2 g/kg/day: Morton et al. 2018, Br J Sports Med 52:376 (gains plateau near 1.6).
// - Protein meals of 0.4 g/kg, four a day: Schoenfeld & Aragon 2018, JISSN 15:10.
// - Protein within 2 h after training; carbs and protein on training days: Kerksick et al. 2017 (ISSN nutrient timing).
// - Weekend intake: Racette et al. 2008, Obesity 16:1826 (more eaten on Saturdays).
// - Fibre 14 g per 1000 kcal: IOM Adequate Intake. Sugars and saturated fat under 10% of energy: WHO (2015, 2023).
// - Energy density, kcal per gram of food (drinks left out): Rolls 2009, Physiol Behav 97:609.
// - Ultra-processed share (NOVA 4): Hall et al. 2019, Cell Metab 30:67 (about 500 kcal a day more eaten).
// - Late eating: Vujović et al. 2022, Cell Metab 34:1486. Caffeine within 6 h of sleep: Drake et al. 2013, J Clin Sleep Med 9:1195.
// - Short sleep and next-day intake: Al Khatib et al. 2017, Eur J Clin Nutr 71:614.
// Personal links (sleep → intake) are the person's own data, never a cause; shown with how many days each side has.
import { addDays, dayOfWeek } from './dates.ts';
import { sleepOf } from './readiness.ts';
import type { Nutrients, RecoveryCheck } from './types.ts';

/** Something eaten: a logged food (eaten, not planned) or a ticked supplement, with its local date and time. */
export interface Eaten {
  date: string;
  time: string | null; // "HH:MM"
  nutrients: Nutrients;
  /** Grams eaten when the food is weighed in grams (energy density leaves drinks out). */
  grams: number | null;
  /** The food's NOVA group when known (4 = ultra-processed). */
  nova: number | null;
}

interface TrendInput {
  days: string[]; // the window, oldest first
  complete: Record<string, boolean>;
  eaten: Eaten[];
  /** Finished workouts: their date and when they ended (ISO). */
  workouts: { date: string; finishedAt: string }[];
  checks: RecoveryCheck[];
  weightKg: number | null;
  targetKcal: number;
}

export const PROTEIN_BAND: [number, number] = [1.6, 2.2];
const MEAL_PROTEIN_PER_KG = 0.4;
const MEAL_GAP_MIN = 30; // foods eaten within 30 minutes of each other are one meal
const AFTER_TRAINING_MIN = 120;
const LATE_MIN = 180; // calories within 3 h of going to sleep
const CAFFEINE_MIN = 360; // caffeine within 6 h of going to sleep

const minutes = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
const local = (date: string, time: string) => { const [y, mo, d] = date.split('-').map(Number); const [h, mi] = time.split(':').map(Number); return new Date(y, mo - 1, d, h, mi).getTime(); };
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const round = (v: number | null, d = 0) => (v === null ? null : Math.round(v * 10 ** d) / 10 ** d);

interface DayTotals { date: string; complete: boolean; training: boolean; kcal: number; protein: number; carbs: number; fat: number; logged: boolean }

/** The night after `date`: when sleep began (ms), from the next morning's check-in times; null when not recorded. */
function bedtimeAfter(date: string, checks: RecoveryCheck[]) {
  const c = checks.find((x) => x.date === addDays(date, 1));
  return c?.sleepStart ? Date.parse(c.sleepStart) : null;
}

/** Foods eaten close together as meals (sorted by time; untimed foods are left out): their protein each. */
function proteinMeals(list: Eaten[]): number[] {
  const timed = list.filter((e) => e.time).sort((a, b) => a.time!.localeCompare(b.time!));
  const out: number[] = [];
  let last = -Infinity;
  for (const e of timed) {
    const t = minutes(e.time!);
    if (t - last <= MEAL_GAP_MIN && out.length) out[out.length - 1] += e.nutrients.protein;
    else out.push(e.nutrients.protein);
    last = t;
  }
  return out;
}

/** Of the calories with a value for `pick`, the amount per 1000 kcal (or share), and how much of the energy had one. */
function covered(list: Eaten[], pick: (e: Eaten) => number | null | undefined) {
  let known = 0, total = 0, value = 0;
  for (const e of list) {
    total += e.nutrients.kcal;
    const v = pick(e);
    if (v === null || v === undefined) continue;
    known += e.nutrients.kcal;
    value += v;
  }
  return { value, known, coverage: total > 0 ? known / total : 0 };
}

export function foodTrends(x: TrendInput) {
  const trained = new Set(x.workouts.map((w) => w.date));
  const byDay = (d: string) => x.eaten.filter((e) => e.date === d);
  const totals: DayTotals[] = x.days.map((date) => {
    const list = byDay(date);
    const t = list.reduce((a, e) => ({ kcal: a.kcal + e.nutrients.kcal, protein: a.protein + e.nutrients.protein, carbs: a.carbs + e.nutrients.carbs, fat: a.fat + e.nutrients.fat }), { kcal: 0, protein: 0, carbs: 0, fat: 0 });
    return { date, complete: !!x.complete[date], training: trained.has(date), logged: list.length > 0, ...t };
  });
  const done = totals.filter((d) => d.complete);
  const kg = x.weightKg && x.weightKg > 0 ? x.weightKg : null;
  const avg = (ds: DayTotals[], f: (d: DayTotals) => number) => round(mean(ds.map(f)), 0);

  // Weekend (Saturday and Sunday) against the other days.
  const isWeekend = (d: string) => [0, 6].includes(dayOfWeek(d));
  const we = done.filter((d) => isWeekend(d.date)), wd = done.filter((d) => !isWeekend(d.date));

  // Protein: per kg each day, meals of 0.4 g/kg, and after each workout.
  const mealMin = kg ? Math.round(kg * MEAL_PROTEIN_PER_KG) : null;
  const meals = totals.map((d) => (mealMin === null || !d.logged ? null : proteinMeals(byDay(d.date)).filter((p) => p >= mealMin).length));
  const doneMeals = totals.map((d, i) => (d.complete ? meals[i] : null)).filter((v): v is number => v !== null);
  const after = x.workouts.filter((w) => x.days.includes(w.date)).sort((a, b) => a.finishedAt.localeCompare(b.finishedAt)).map((w) => {
    const end = Date.parse(w.finishedAt);
    const protein = x.eaten.filter((e) => e.time && local(e.date, e.time) >= end && local(e.date, e.time) <= end + AFTER_TRAINING_MIN * 60000).reduce((a, e) => a + e.nutrients.protein, 0);
    return { date: w.date, protein: Math.round(protein), ok: mealMin !== null && protein >= mealMin };
  });

  // Training days against rest days (complete days only).
  const side = (ds: DayTotals[]) => ({ days: ds.length, kcal: avg(ds, (d) => d.kcal), carbsPerKg: kg && ds.length ? round(mean(ds.map((d) => d.carbs / kg))!, 1) : null, proteinPerKg: kg && ds.length ? round(mean(ds.map((d) => d.protein / kg))!, 1) : null });

  // Food quality over the complete days.
  const doneEaten = x.eaten.filter((e) => x.complete[e.date]);
  const fib = covered(doneEaten, (e) => e.nutrients.fiber);
  const sug = covered(doneEaten, (e) => e.nutrients.sugar);
  const sat = covered(doneEaten, (e) => e.nutrients.satFat);
  const upf = covered(doneEaten, (e) => (e.nova === null ? null : e.nova === 4 ? e.nutrients.kcal : 0));
  const solid = doneEaten.filter((e) => e.grams !== null && e.grams > 0);
  const solidG = solid.reduce((a, e) => a + e.grams!, 0);
  const perDay = (f: (list: Eaten[]) => number | null) => totals.map((d) => (d.complete ? f(byDay(d.date)) : null));
  const fibreDay = (list: Eaten[]) => { const c = covered(list, (e) => e.nutrients.fiber); return c.known > 0 ? round((c.value / c.known) * 1000, 1) : null; };
  const densityDay = (list: Eaten[]) => { const s = list.filter((e) => e.grams); const g = s.reduce((a, e) => a + e.grams!, 0); return g > 0 ? round(s.reduce((a, e) => a + e.nutrients.kcal, 0) / g, 2) : null; };
  const upfDay = (list: Eaten[]) => { const c = covered(list, (e) => (e.nova === null ? null : e.nova === 4 ? e.nutrients.kcal : 0)); return c.known > 0 ? round((c.value / c.known) * 100, 0) : null; };
  const satDay = (list: Eaten[]) => { const c = covered(list, (e) => e.nutrients.satFat); return c.known > 0 ? round(((c.value * 9) / c.known) * 100, 1) : null; };

  // Timing: the eating window, calories close to sleep, caffeine close to sleep.
  const windows = done.map((d) => byDay(d.date).filter((e) => e.time).map((e) => minutes(e.time!))).filter((ts) => ts.length >= 2).map((ts) => Math.max(...ts) - Math.min(...ts));
  let lateKcal = 0, nightKcal = 0, nights = 0, caffeineDays = 0, caffeineNights = 0;
  for (const d of done) {
    const bed = bedtimeAfter(d.date, x.checks);
    if (bed === null) continue;
    const list = byDay(d.date).filter((e) => e.time);
    nights++;
    nightKcal += list.reduce((a, e) => a + e.nutrients.kcal, 0);
    lateKcal += list.filter((e) => { const t = local(e.date, e.time!); return t <= bed && bed - t <= LATE_MIN * 60000; }).reduce((a, e) => a + e.nutrients.kcal, 0);
    const caffeine = list.filter((e) => (e.nutrients.micro?.caffeine ?? 0) > 0);
    if (!caffeine.length) continue;
    caffeineNights++; // days with caffeine and a known bedtime
    if (caffeine.some((e) => { const t = local(e.date, e.time!); return t <= bed && bed - t <= CAFFEINE_MIN * 60000; })) caffeineDays++;
  }

  // The night before a day (its check-in) and that day's calories.
  const slept = done.map((d) => ({ d, m: sleepOf(x.checks.find((c) => c.date === d.date)) })).filter((s) => s.m !== null);
  const short = slept.filter((s) => s.m! < 6 * 60), long = slept.filter((s) => s.m! >= 7 * 60);
  const kcals = done.map((d) => d.kcal), mk = mean(kcals);

  return {
    totals,
    complete: done.length,
    mean: done.length ? { kcal: avg(done, (d) => d.kcal)!, protein: avg(done, (d) => d.protein)!, carbs: avg(done, (d) => d.carbs)!, fat: avg(done, (d) => d.fat)! } : null,
    weekend: { weekend: avg(we, (d) => d.kcal), weekday: avg(wd, (d) => d.kcal), weekendDays: we.length, weekdayDays: wd.length },
    protein: kg ? {
      kg, mealMin: mealMin!,
      perKg: done.length ? round(mean(done.map((d) => d.protein / kg))!, 1) : null,
      perDayKg: totals.map((d) => (d.logged ? round(d.protein / kg, 2) : null)),
      daysReached: done.filter((d) => d.protein / kg >= PROTEIN_BAND[0]).length, // at or above 1.6 g/kg
      meals, mealsMean: round(mean(doneMeals), 1), daysWith4: doneMeals.filter((n) => n >= 4).length,
    } : null,
    afterTraining: after,
    trainingVsRest: { training: side(done.filter((d) => d.training)), rest: side(done.filter((d) => !d.training)) },
    quality: {
      fibrePer1000: fib.known > 0 ? round((fib.value / fib.known) * 1000, 1) : null, fibreCoverage: fib.coverage,
      sugarPct: sug.known > 0 ? round(((sug.value * 4) / sug.known) * 100, 0) : null, sugarCoverage: sug.coverage,
      satFatPct: sat.known > 0 ? round(((sat.value * 9) / sat.known) * 100, 1) : null, satFatCoverage: sat.coverage,
      upfPct: upf.known > 0 ? round((upf.value / upf.known) * 100, 0) : null, upfCoverage: upf.coverage,
      density: solidG > 0 ? round(solid.reduce((a, e) => a + e.nutrients.kcal, 0) / solidG, 1) : null,
      series: { fibre: perDay(fibreDay), density: perDay(densityDay), upf: perDay(upfDay), satFat: perDay(satDay) },
    },
    timing: { windowMin: round(mean(windows), 0), windowDays: windows.length, lateShare: nightKcal > 0 ? lateKcal / nightKcal : null, nights, caffeineDays, caffeineNights },
    sleep: { short: { days: short.length, kcal: avg(short.map((s) => s.d), (d) => d.kcal) }, long: { days: long.length, kcal: avg(long.map((s) => s.d), (d) => d.kcal) } },
    steady: { within10: done.filter((d) => x.targetKcal > 0 && Math.abs(d.kcal - x.targetKcal) <= x.targetKcal * 0.1).length, spread: mk === null || kcals.length < 2 ? null : Math.round(Math.sqrt(kcals.reduce((a, v) => a + (v - mk) ** 2, 0) / kcals.length)) },
  };
}
