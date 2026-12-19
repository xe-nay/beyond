// Nutrition (final specification P4): acceptance FOOD-01 to FOOD-04.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addDays } from './dates.ts';
import { completeDays, energyReview, intakeMean, macroKcal, nutrientDay, upperStatus } from './energy.ts';
import { intakeFor, referenceOf } from './references.ts';
import type { BodyEntry, FoodEntry, Intake } from './types.ts';

let n = 0;
const food = (date: string, kcal: number, meal: FoodEntry['meal'] = 'lunch', micro?: Record<string, number>): FoodEntry => ({ id: `f${n++}`, date, meal, foodId: 'x', name: 'x', brand: null, image: null, amount: 100, basis: 'g', nutrients: { kcal, protein: kcal / 20, carbs: kcal / 8, fat: kcal / 40, ...(micro ? { micro } : {}) }, loggedAt: `${date}T12:00:00Z` });
const T = '2030-01-14';
const days = Array.from({ length: 14 }, (_, i) => addDays(T, -13 + i));

test('FOOD-01: 14 days with 3 incomplete: the mean uses the 11 confirmed days; gaps are not zero', () => {
  const entries = days.flatMap((d, i) => (i < 3 ? [food(d, 900)] : [food(d, 3000)]));
  const complete = Object.fromEntries(days.slice(3).map((d) => [d, true]));
  const w = intakeMean(entries, complete, days[0], T);
  assert.equal(w.complete, 11);
  assert.equal(w.partial, 3);
  assert.equal(w.mean!.kcal, 3000, 'partial days are left out, not averaged in');
  assert.equal(intakeMean([], {}, days[0], T).mean, null);
});

test('FOOD-01b: a day completes itself once it is over: every past day with food, never today or an empty day', () => {
  const y = addDays(T, -1), old = addDays(T, -9);
  const c = completeDays([food(y, 500, 'lunch'), food(old, 200, 'snack'), food(T, 900)], T);
  assert.deepEqual(c, { [y]: true, [old]: true }, 'one lunch is enough; today stays partial until it ends');
  assert.equal(c[addDays(T, -5)], undefined, 'a day with nothing logged is missing, not complete');
  // Food added to a past day later only joins it: the day stays complete and its mean includes it.
  const later = [food(y, 500), food(y, 700)];
  assert.equal(intakeMean(later, completeDays(later, T), y, y).mean!.kcal, 1200);
});

const weigh = (dates: string[], start = 80, perWeek = 0): BodyEntry[] => dates.map((d, i) => ({ id: d, date: d, weightKg: Math.round((start + (perWeek / 7) * days.indexOf(d)) * 100) / 100, waistCm: null, chestCm: null, armCm: null, thighCm: null }));
const targets = { kcal: 3000, protein: 170, carbs: 380, fat: 85 };
const entries = days.map((d) => food(d, 3000));
const complete = Object.fromEntries(days.map((d) => [d, true]));

test('FOOD-02: too few weigh-ins with a faster-gain goal: no change, and the reason is given', () => {
  const r = energyReview(entries, complete, weigh(days.slice(0, 5)), targets, T);
  assert.equal(r.eligible, false);
  assert.equal(r.proposal, null);
  assert.ok(r.reasons.some((x) => /weigh-ins needed/.test(x)));
  const lopsided = weigh(days.slice(7)); // 7 weigh-ins, all in the second week
  assert.ok(energyReview(entries, complete, [...lopsided, ...weigh([days[0]])], targets, T).reasons.some((x) => /both weeks/.test(x)));
});

test('FOOD-03: an eligible review proposes a change within the cap, confirmed by the person; macros stay consistent', () => {
  const flat = energyReview(entries, complete, weigh(days, 80, 0), targets, T); // 0% a week: below 0.25–0.35%
  assert.equal(flat.eligible, true);
  assert.equal(flat.proposal!.deltaKcal, 100);
  assert.equal(flat.proposal!.targets.protein, 170);
  assert.equal(flat.proposal!.targets.fat, 85);
  assert.equal(flat.proposal!.targets.carbs, 405);
  assert.ok(Math.abs(flat.proposal!.mismatchKcal) <= Math.abs(macroKcal(targets) - targets.kcal) + 4, 'rounding difference shown, not hidden');
  const fast = energyReview(entries, complete, weigh(days, 80, 0.8), targets, T); // ~1% a week: above the band
  assert.equal(fast.proposal!.deltaKcal, -100);
  const within = energyReview(entries, complete, weigh(days, 80, 0.25), targets, T); // ~0.31%
  assert.equal(within.proposal, null);
  assert.match(within.text, /no change/);
  assert.ok(Math.abs(fast.proposal!.deltaKcal) <= 150);
});

test('FOOD-03: reviews are 14 days apart and hold when ill, so the same days never add up twice', () => {
  const soon = energyReview(entries, complete, weigh(days, 80, 0), targets, T, undefined, { lastReviewAt: addDays(T, -6), ill: false });
  assert.equal(soon.proposal, null);
  assert.ok(soon.reasons.some((x) => /Next review on 2030-01-22/.test(x)));
  assert.ok(energyReview(entries, complete, weigh(days, 80, 0), targets, T, undefined, { lastReviewAt: addDays(T, -14), ill: false }).proposal);
  const ill = energyReview(entries, complete, weigh(days, 80, 0), targets, T, undefined, { lastReviewAt: null, ill: true });
  assert.equal(ill.proposal, null);
  assert.ok(ill.reasons.some((x) => /Ill/.test(x)));
});

test('FOOD-04: 37 mg of zinc known plus foods without a zinc value is not declared under the US limit', () => {
  const day = [food(T, 500, 'lunch', { zinc: 12 }), food(T, 400, 'dinner')]; // dinner has no zinc value
  const supp: Intake[] = [{ id: 'i', date: T, supplementId: 's', name: 'Zinc', dose: '1 tablet', takenAt: `${T}T08:00:00Z`, nutrients: { kcal: 0, protein: 0, carbs: 0, fat: 0, micro: { zinc: 25 } } }];
  const z = nutrientDay('zinc', T, day, supp);
  assert.deepEqual(z, { food: 12, foodUnknown: 1, supplements: 25, supplementUnknown: 0, known: 37 });
  const us = referenceOf('US', 'zinc');
  assert.equal(us!.upper!.value, 40);
  assert.equal(upperStatus(z, us), 'unknown', 'known 37 + unknown: cannot say it is under 40');
  assert.equal(upperStatus({ ...z, foodUnknown: 0 }, us), 'under');
  assert.equal(upperStatus(z, referenceOf('EFSA', 'zinc')), 'over', 'EFSA 25 mg: the known part is already above');
  // Scopes: magnesium's limits are for supplements only; preformed vitamin A cannot be judged from totals.
  const mg = nutrientDay('magnesium', T, [food(T, 1, 'lunch', { magnesium: 500 })], []);
  assert.equal(upperStatus(mg, referenceOf('US', 'magnesium')), 'under', 'food magnesium does not count against the supplement limit');
  assert.equal(upperStatus(nutrientDay('vitaminA', T, [food(T, 1, 'lunch', { vitaminA: 5000 })], []), referenceOf('US', 'vitaminA')), 'notEvaluable');
  assert.equal(intakeFor(us, 'male'), 11);
  assert.equal(intakeFor(us, null), null, 'no sex entered: no personal reference given');
  assert.equal(intakeFor(referenceOf('EFSA', 'zinc'), 'male'), null, 'EFSA intake references not verified: none given');
});

test('FOOD-05: editing the doses taken keeps stock, cost per dose and the nutrient ledger exact; stock never below zero', async () => {
  const { stockLeft, costPerDose } = await import('./supplements.ts');
  const zinc = { id: 'z', name: 'Zinc', brand: null, image: null, barcode: null, dose: 1, unit: 'tablet' as const, time: null, per100: null, servingG: null, micros: [], serving: { zinc: 25 }, createdAt: '2030-01-01T00:00:00Z',
    stock: { total: 60, unit: 'tablet' as const, left: 60, at: '2030-01-01T00:00:00Z', cost: 120, currency: 'MAD' } };
  const took = (date: string): Intake => ({ id: date, date, supplementId: 'z', name: 'Zinc', dose: '1 tablet', takenAt: `${date}T08:00:00Z`, nutrients: { kcal: 0, protein: 0, carbs: 0, fat: 0, micro: { zinc: 25 } } });
  const three = [took('2030-01-02'), took('2030-01-03'), took('2030-01-04')];
  assert.equal(stockLeft(zinc, three), 57);
  assert.equal(stockLeft(zinc, three.slice(0, 2)), 58, 'a dose removed puts one back');
  assert.deepEqual(costPerDose(zinc), { amount: 2, currency: 'MAD' });
  assert.equal(nutrientDay('zinc', '2030-01-03', [], three).supplements, 25);
  assert.equal(nutrientDay('zinc', '2030-01-03', [], three.filter((i) => i.date !== '2030-01-03')).supplements, 0);
  const many = Array.from({ length: 70 }, (_, i) => took(addDays('2030-01-02', i)));
  assert.equal(stockLeft(zinc, many), 0, 'never negative');
});
