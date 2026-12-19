// The Food tab's day (meal blocks, each meal's share) and the food trends (render 2 of the redesign).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addDays } from './dates.ts';
import { blockKey, blocks, mealShares, percents } from './foodDay.ts';
import { type Eaten, foodTrends } from './foodTrends.ts';
import type { FoodEntry, Nutrients, RecoveryCheck } from './types.ts';

let n = 0;
const nut = (kcal: number, protein = 0, carbs = 0, fat = 0, extra: Partial<Nutrients> = {}): Nutrients => ({ kcal, protein, carbs, fat, ...extra });
const entry = (x: Partial<FoodEntry> & { nutrients: Nutrients }): FoodEntry => ({ id: `e${n++}`, date: '2030-01-07', meal: 'lunch', foodId: 'f', name: 'Food', brand: null, image: null, amount: 100, basis: 'g', loggedAt: '2030-01-07T12:00:00Z', time: '12:00', ...x });

test('FOODDAY-01: the foods of one saved-meal log fold into one block, in time order; old logs by name and moment', () => {
  const a = entry({ nutrients: nut(300), time: '13:00', from: 'Bowl', group: 'g1' });
  const b = entry({ nutrients: nut(200), time: '13:00', from: 'Bowl', group: 'g1' });
  const single = entry({ nutrients: nut(100), time: '12:30' });
  const oldA = entry({ nutrients: nut(50), time: '14:00', from: 'Oats', loggedAt: '2030-01-07T09:00:00Z' });
  const oldB = entry({ nutrients: nut(60), time: '14:00', from: 'Oats', loggedAt: '2030-01-07T09:00:00Z' });
  const again = entry({ nutrients: nut(70), time: '15:00', from: 'Oats', loggedAt: '2030-01-07T15:00:00Z' });
  const out = blocks([a, oldA, single, b, oldB, again]);
  assert.deepEqual(out.map((x) => (x.kind === 'food' ? 'food' : `${x.name}:${x.entries.length}`)), ['food', 'Bowl:2', 'Oats:2', 'Oats:1']);
  assert.equal(blockKey(single), null);
  assert.notEqual(blockKey(oldA), blockKey(again), 'the same meal logged twice is two blocks');
});

test('FOODDAY-02: each meal\'s share of the day and of each macro; percentages add up to 100', () => {
  const day = [
    entry({ meal: 'breakfast', nutrients: nut(600, 40, 90, 10) }),
    entry({ meal: 'lunch', nutrients: nut(800, 70, 80, 20) }),
    entry({ meal: 'dinner', nutrients: nut(600, 50, 50, 30) }),
  ];
  const s = mealShares(day, ['breakfast', 'lunch', 'snack', 'dinner']);
  assert.equal(s[0].kcal, 0.3);
  assert.equal(s[2].kcal, 0, 'no snack: zero, not a gap in the sums');
  assert.equal(Math.round(s[3].fat * 100), 50);
  assert.deepEqual(percents([1, 1, 1]), [34, 33, 33]);
  assert.deepEqual(percents([0, 0]), [0, 0]);
  assert.deepEqual(mealShares([], ['lunch'])[0].protein, 0, 'an empty day never divides by zero');
});

const T = '2030-01-14'; // a Monday
const days = Array.from({ length: 7 }, (_, i) => addDays(T, -6 + i)); // Tue 8 … Mon 14
const eat = (date: string, time: string, kcal: number, protein = 0, more: Partial<Eaten> = {}, extra: Partial<Nutrients> = {}): Eaten => ({ date, time, nutrients: nut(kcal, protein, kcal / 8, kcal / 40, extra), grams: 100, nova: null, ...more });

test('TRENDS-01: protein per kg, meals of 0.4 g/kg (foods within 30 min are one meal), after training', () => {
  const d = days[0];
  const eaten = [
    eat(d, '08:00', 400, 20), eat(d, '08:20', 200, 15), // one meal: 35 g
    eat(d, '13:00', 600, 40), eat(d, '16:00', 200, 10), eat(d, '19:10', 500, 36),
  ];
  const t = foodTrends({ days: [d], complete: { [d]: true }, eaten, workouts: [{ date: d, finishedAt: new Date(2030, 0, 8, 18, 0).toISOString() }], checks: [], weightKg: 80, targetKcal: 2000 });
  assert.equal(t.protein!.mealMin, 32);
  assert.equal(t.protein!.meals[0], 3, '35 g, 40 g and 36 g reach 32 g; 10 g does not');
  assert.equal(t.protein!.perKg, 1.5); // 121 g / 80
  assert.equal(t.afterTraining[0].ok, true, '36 g at 19:10 is within 2 h of 18:00');
  assert.equal(foodTrends({ days: [d], complete: { [d]: true }, eaten, workouts: [], checks: [], weightKg: null, targetKcal: 2000 }).protein, null, 'no weigh-in: no per-kg figures');
});

test('TRENDS-02: weekend against weekdays, training against rest, only complete days', () => {
  const eaten = days.map((d, i) => eat(d, '12:00', [4, 5].includes(i) ? 3000 : 2000, 100)); // Sat 12, Sun 13 = 3000
  const complete = Object.fromEntries(days.slice(0, 6).map((d) => [d, true])); // today (Mon 14) still open
  const t = foodTrends({ days, complete, eaten, workouts: [{ date: days[0], finishedAt: `${days[0]}T18:00:00Z` }], checks: [], weightKg: 100, targetKcal: 2000 });
  assert.equal(t.complete, 6);
  assert.deepEqual([t.weekend.weekend, t.weekend.weekday, t.weekend.weekendDays], [3000, 2000, 2]);
  assert.equal(t.trainingVsRest.training.days, 1);
  assert.equal(t.trainingVsRest.rest.days, 5);
  assert.equal(t.steady.within10, 4, 'the two 3000 kcal days are more than 10% over 2000');
});

test('TRENDS-03: food quality with its coverage: fibre per 1000 kcal, ultra-processed share, energy density', () => {
  const d = days[0];
  const eaten = [
    eat(d, '08:00', 500, 10, { nova: 4, grams: 100 }, { fiber: 4, satFat: 5 }),
    eat(d, '12:00', 500, 10, { nova: 1, grams: 400 }, { fiber: 10 }),
    eat(d, '18:00', 1000, 10, { nova: null, grams: null }),
  ];
  const q = foodTrends({ days: [d], complete: { [d]: true }, eaten, workouts: [], checks: [], weightKg: 80, targetKcal: 2000 }).quality;
  assert.equal(q.fibrePer1000, 14, '14 g over the 1000 kcal that had a fibre value');
  assert.equal(q.fibreCoverage, 0.5);
  assert.equal(q.upfPct, 50, 'of the calories with a NOVA group');
  assert.equal(q.density, 2, '1000 kcal over 500 g; the drink without grams is left out');
  assert.equal(q.satFatPct, 9, '5 g × 9 kcal over the 500 kcal with a value');
});

test('TRENDS-04: timing and sleep: window, calories within 3 h of sleep, caffeine within 6 h, short nights', () => {
  const d = days[1]; // Wed 9; the night after is checked in on Thu 10
  const bed = new Date(2030, 0, 9, 23, 0).toISOString();
  const checks: RecoveryCheck[] = [
    { date: addDays(d, 1), energy: null, soreness: null, sleepHours: null, sleepStart: bed, sleepEnd: new Date(2030, 0, 10, 7, 0).toISOString() },
    ...days.slice(3, 6).map((x) => ({ date: x, energy: null, soreness: null, sleepHours: 5 })), // Fri–Sun after short nights
    { date: days[6], energy: null, soreness: null, sleepHours: 8 }, // Mon; Thu has the 8 h timed night
  ];
  const eaten = [
    eat(d, '08:00', 500), eat(d, '17:30', 0, 0, {}, { micro: { caffeine: 150 } }), eat(d, '21:00', 500),
    ...days.slice(2).map((x, i) => eat(x, '12:00', i >= 1 && i <= 3 ? 2600 : 2200)),
  ];
  const complete = Object.fromEntries(days.map((x) => [x, true]));
  const t = foodTrends({ days, complete, eaten, workouts: [], checks, weightKg: 80, targetKcal: 2400 });
  assert.equal(t.timing.windowMin, 780, '08:00 to 21:00');
  assert.equal(t.timing.lateShare, 0.5, 'the 21:00 meal is within 3 h of 23:00');
  assert.deepEqual([t.timing.caffeineDays, t.timing.caffeineNights], [1, 1], '17:30 is 5 h 30 before sleep');
  assert.deepEqual([t.sleep.short.days, t.sleep.long.days, t.sleep.short.kcal, t.sleep.long.kcal], [3, 2, 2600, 2200]);
});
