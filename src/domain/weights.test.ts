// The weights a gym really has (owner reports of 2026-12-23): a stack in 7s, a 9 kg Smith bar, fixed barbells,
// and records that show a set as it was done.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { personalRecords, startFor } from './calc.ts';
import { barKey, barOf, learnedWeights, loadRounding, weightsOf } from './equipment.ts';
import type { Exercise, Prescription, Session, WorkoutSet } from './types.ts';

const all: Exercise[] = JSON.parse(readFileSync(new URL('../data/exercises.json', import.meta.url), 'utf8'));
const byId = Object.fromEntries(all.map((e) => [e.id, e]));
let n = 0;
const set = (exerciseId: string, loadKg: number, reps: number, extra: Partial<WorkoutSet> = {}): WorkoutSet => ({ id: `w${n++}`, exerciseId, reps, loadKg, rir: 1, warmup: false, completedAt: '2030-01-07T10:00:00Z', restSeconds: null, ...extra });
const day = (date: string, sets: WorkoutSet[]): Session => ({ id: `d${n++}`, programId: null, dayId: null, name: 'Day', date, plan: [], sets, startedAt: `${date}T10:00:00Z`, finishedAt: `${date}T11:00:00Z`, sessionRpe: null, notes: '' });
const rx = (exerciseId: string, extra: Partial<Prescription> = {}): Prescription => ({ exerciseId, sets: 2, minReps: 10, maxReps: 15, rir: 1, restSeconds: 120, loadKg: null, ...extra });

test('WEIGHTS-01 a stack in 7s is learned from the sets logged: 49 stays 49, a step up is 56, never 47.5 or 51.5', () => {
  const past = [day('2030-01-01', [set('lat-pulldown', 35, 12), set('lat-pulldown', 42, 12)]), day('2030-01-05', [set('lat-pulldown', 49, 12), set('lat-pulldown', 49, 11)])];
  const a = startFor(past, rx('lat-pulldown'), { kind: 'stack', unit: 'kg' });
  assert.equal(a.planned.workKg, 49);
  assert.equal(a.snap(47.9), 49);
  assert.equal(a.snap(41), 42);
  assert.equal(a.step(49), 7);
  // Every set at the top of the range: one real step up. 14% is over the 10% cap, so it is offered, not filled in.
  const top = startFor([...past, day('2030-01-08', [set('lat-pulldown', 49, 15), set('lat-pulldown', 49, 15)])], rx('lat-pulldown'), { kind: 'stack', unit: 'kg' });
  assert.equal(top.advice.nextKg === 56 || top.planned.workKg === 49, true);
  assert.doesNotMatch(top.advice.basis + top.advice.title, /47\.5|51\.5|48\.75|50 kg/);
});

test('WEIGHTS-02 one odd weight logged today is enough; usual weights keep the usual steps; a machine profile speaks first', () => {
  const a = startFor([], rx('lat-pulldown'), { kind: 'stack', unit: 'kg', today: [49] });
  assert.equal(a.snap(48), 49);
  assert.equal(learnedWeights([[30, 32.5, 35, 3.75, 1.25]], 'kg'), undefined);
  assert.equal(learnedWeights([], 'kg'), undefined);
  assert.deepEqual(weightsOf(learnedWeights([[35, 42, 49]], 'kg')!), [7, 14, 21, 28, 35, 42, 49, 56, 63, 70, 77, 84, 91, 98]);
  const own = startFor([day('2030-01-05', [set('lat-pulldown', 49, 12, { profileId: 'p' })])], rx('lat-pulldown'), { kind: 'stack', unit: 'kg', use: { profileId: 'p', includesEarlier: true }, profile: { id: 'p', name: 'Lat', kind: 'stack', weights: { from: 5, to: 100, step: 4 }, createdAt: '2030-01-01' } });
  assert.equal(own.snap(50), 49);
  assert.equal(own.snap(47), 45);
  // 8.75 lb is on no usual pound step, 10 lb is.
  assert.equal(learnedWeights([[10 / 2.20462, 45 / 2.20462]], 'lb'), undefined);
  // Kilograms logged before a change to pounds are still usual steps.
  assert.equal(learnedWeights([[25, 30]], 'lb'), undefined);
});

test('WEIGHTS-06 warm-ups and lighter sets on a learned stack go below the lightest weight logged', () => {
  const plan = rx('lat-pulldown', { warmups: [{ share: 0.5, reps: 10 }, { share: 0.75, reps: 5 }] } as Partial<Prescription>);
  const three = startFor([day('2030-01-01', [set('lat-pulldown', 35, 12), set('lat-pulldown', 42, 12), set('lat-pulldown', 49, 12)])], plan, { kind: 'stack', unit: 'kg' });
  assert.deepEqual([24.5, 28, 36.75, 44].map(three.snap), [21, 28, 35, 42]);
  const one = startFor([day('2030-01-01', [set('lat-pulldown', 49, 12)])], plan, { kind: 'stack', unit: 'kg' });
  assert.deepEqual([49, 24.5, 36.75].map(one.snap), [49, 24, 36.5]);
  assert.equal(one.step(49), 2.5);
  for (const a of [three, one]) for (const w of a.planned.warmups) assert.ok(a.snap(49 * w.share) < 49 * 0.85);
});

test('WEIGHTS-07 the step most sets agree on: stray numbers are left out, a small add-on used twice stays', () => {
  const row = weightsOf(learnedWeights([[19, 26, 40, 40], [19, 33, 40, 40, 40], [20, 33, 42.5, 42.5], [19, 33, 40, 40, 42.5]], 'kg')!);
  assert.deepEqual(row.filter((x) => x < 55), [5, 12, 19, 26, 33, 40, 42.5, 47, 54]);
  const lat = weightsOf(learnedWeights([[25, 35, 35], [47.5], [25, 42, 42], [35, 42, 49]], 'kg')!);
  assert.deepEqual(lat.filter((x) => x > 20 && x < 60), [21, 25, 28, 35, 42, 49, 56]);
  // The heaviest of the latest workout is kept: what you just did can be done again.
  assert.ok(weightsOf(learnedWeights([[35, 42], [42, 49], [42, 44]], 'kg')!).includes(44));
});

test('WEIGHTS-08 one typo teaches nothing: 51 typed for 50 leaves an ordinary stack on its usual steps', () => {
  assert.equal(learnedWeights([[50, 52.5, 55], [51, 55, 55]], 'kg'), undefined);
  assert.equal(learnedWeights([[50, 52.5, 55], [50, 55], [52.5, 55], [50, 55], [51, 55, 55]], 'kg'), undefined);
  const s = startFor([day('2030-01-01', [set('lat-pulldown', 50, 12), set('lat-pulldown', 55, 12)]), day('2030-01-05', [set('lat-pulldown', 51, 12), set('lat-pulldown', 55, 12)])], rx('lat-pulldown'), { kind: 'stack', unit: 'kg' });
  assert.deepEqual([s.snap(50), s.snap(57), s.step(55)], [50, 57.5, 2.5]);
  // One unusual weight used in two workouts, with an ordinary one on the same step, is enough: 35 and 42.
  assert.ok(weightsOf(learnedWeights([[25, 35, 35], [25, 42, 42], [25, 42, 42]], 'kg')!).includes(49));
});

test('WEIGHTS-09 a typo in the heaviest set stays one odd weight, even once logged again: the real steps go on past it', () => {
  const stack = { kind: 'stack', unit: 'kg' } as const;
  const past = [day('2030-01-01', [set('lat-pulldown', 50, 12), set('lat-pulldown', 52.5, 12), set('lat-pulldown', 55, 12)]), day('2030-01-05', [set('lat-pulldown', 55, 12), set('lat-pulldown', 56, 12)])];
  const again = [...past, day('2030-01-08', [set('lat-pulldown', 56, 12), set('lat-pulldown', 56, 12)])];
  for (const h of [past, again]) {
    const s = startFor(h, rx('lat-pulldown'), stack);
    assert.deepEqual([50, 52.6, 56, 57.5, 60.2, 62.5].map(s.snap), [50, 52.5, 56, 57.5, 60, 62.5]);
  }
  // One odd weight far above the rest takes no step away, logged before or today.
  const light = day('2030-01-01', [set('lat-pulldown', 30, 15), set('lat-pulldown', 32.5, 15), set('lat-pulldown', 35, 15)]);
  for (const s of [startFor([light, day('2030-01-05', [set('lat-pulldown', 35, 15), set('lat-pulldown', 35, 15), set('lat-pulldown', 49, 6)])], rx('lat-pulldown'), stack), startFor([light], rx('lat-pulldown'), { ...stack, today: [49] })]) {
    assert.deepEqual([[37.5, 40, 42.5, 45].map(s.snap), s.step(35)], [[37.5, 40, 42.5, 45], 2.5]);
  }
  // Its first unusual weight, over usual ones: kept as done, the next session too, and no step of 1 kg up from it.
  const first = startFor([day('2030-01-01', [set('lat-pulldown', 35, 12), set('lat-pulldown', 49, 12)])], rx('lat-pulldown'), stack);
  assert.deepEqual([first.snap(49), first.snap(48.5), first.step(49)], [49, 49, 3.5]);
});

test('WEIGHTS-03 a Smith bar is 9 kg: plates go on from it, and one change is for every Smith exercise', () => {
  const smith = byId['smith-machine-squat'];
  const bar = barOf(smith, undefined, 'kg');
  assert.deepEqual(bar, { fixed: false, kg: 9 });
  const r = loadRounding('barbell', 'kg', undefined, bar!.kg);
  assert.deepEqual([18, 30, 45, 48, 9].map(r.snap), [19, 29, 44, 49, 9]);
  const s = startFor([day('2030-01-05', [set(smith.id, 49, 12), set(smith.id, 49, 12)])], rx(smith.id), { kind: 'barbell', unit: 'kg', bar });
  assert.equal(s.planned.workKg, 49);
  for (const w of s.planned.warmups) assert.equal((s.snap(49 * w.share) - 9) % 2.5, 0);
  const other = all.find((e) => e.equipment === 'smith' && e.id !== smith.id)!;
  assert.equal(barKey(other), barKey(smith));
  assert.equal(barOf(other, { smith: { fixed: false, kg: 15 } }, 'kg')!.kg, 15);
});

test('WEIGHTS-04 curls and extensions use fixed barbells; presses, squats and calf raises plates on a 20 kg bar', () => {
  for (const id of ['barbell-curl', 'ez-bar-curl', 'ez-bar-skullcrusher']) if (byId[id]) assert.equal(barOf(byId[id], undefined, 'kg')!.fixed, true, id);
  const named = (name: string) => barOf(all.find((e) => e.name === name)!, undefined, 'kg')!;
  assert.equal(named('Barbell Curl').fixed, true);
  assert.equal(named('Skull Crusher').fixed, true);
  assert.equal(named('Barbell Calf Raise').fixed, false);
  assert.equal(named('Reverse Triceps Bench Press').fixed, false);
  assert.equal(barOf({ id: 'x', name: 'Barbell Bench Press', equipment: 'barbell' }, undefined, 'kg')!.kg, 20);
  assert.equal(barOf(byId['lat-pulldown'], undefined, 'kg'), undefined);
  assert.deepEqual(barOf({ id: 'x', name: 'Barbell Curl', equipment: 'barbell' }, { x: { fixed: false, kg: 12 } }, 'kg'), { fixed: false, kg: 12 });
  // The 20 kg bar changes nothing in how weights round.
  const a = loadRounding('barbell', 'kg'), b = loadRounding('barbell', 'kg', undefined, 20);
  for (let kg = 0; kg < 180; kg += 1.3) assert.equal(b.snap(kg), a.snap(kg));
});

test('WEIGHTS-05 a record shows the set as it was done: two dumbbells apart, and what it beats in its own measure', () => {
  const two = { implements: 2 as const };
  const first = personalRecords([], day('2030-01-09', [set('raise', 8, 15, two), set('raise', 7, 17, two)]))[0];
  assert.deepEqual([first.kind, first.kg, first.implements, first.reps, first.loadKg, first.was], ['first', 8, 2, 15, 16, null]);
  const reps = personalRecords([day('2030-01-02', [set('press', 20, 13, two)])], day('2030-01-09', [set('press', 20, 15, two)]))[0];
  assert.deepEqual([reps.kind, reps.kg, reps.reps, reps.was], ['reps', 20, 15, { kg: 20, implements: 2, reps: 13 }]);
  const heavy = personalRecords([day('2030-01-02', [set('row', 57.5, 15)])], day('2030-01-09', [set('row', 60, 15)]))[0];
  assert.deepEqual([heavy.kind, heavy.kg, heavy.was!.kg], ['weight', 60, 57.5]);
});
