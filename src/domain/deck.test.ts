import assert from 'node:assert/strict';
import { test } from 'node:test';

import { previousInstance } from './calc.ts';
import { against, deckOf, lastFor, loadParts, planLine, setLine } from './deck.ts';
import { typedWeight, weightChoices } from './equipment.ts';
import type { Prescription, Session, WorkoutSet } from './types.ts';

const p = (over: Partial<Prescription> = {}): Prescription => ({ exerciseId: 'row', sets: 3, minReps: 8, maxReps: 12, rir: 2, restSeconds: 120, loadKg: null, ...over });
let k = 0;
const set = (loadKg: number, reps: number, over: Partial<WorkoutSet> = {}): WorkoutSet => ({ id: `x${k++}`, exerciseId: 'row', loadKg, reps, rir: 1, warmup: false, completedAt: '2030-01-07T10:00:00Z', restSeconds: null, ...over });
const o = { ramp: [{ kg: 20, reps: 8 }, { kg: 30, reps: 5 }], workKg: 40, snap: (kg: number) => Math.round(kg / 2.5) * 2.5, stepAt: () => 2.5, skipped: new Set<string>() };
const see = (cards: ReturnType<typeof deckOf>) => cards.map((c) => `${c.tag}:${c.state}:${c.kg}`);
const drops: Partial<Prescription> = { technique: { kind: 'drop', count: 2, on: 'last', dropPercent: 20 } as Prescription['technique'] };

test('warm-ups, sets and the steps chained to them are one run of cards, one of them now', () => {
  const x = p({ sets: 2, ...drops });
  assert.deepEqual(see(deckOf(x, [], { kg: 20, warmup: true }, o)), ['W1:now:20', 'W2:todo:30', '1:todo:40', '2:todo:40', 'D1:todo:32.5', 'D2:todo:25']);
  const w = [set(20, 8, { warmup: true }), set(30, 5, { warmup: true })];
  assert.deepEqual(see(deckOf(x, w, { kg: 42.5, warmup: false }, { ...o, workKg: 42.5 })).slice(0, 4), ['W1:done:20', 'W2:done:30', '1:now:42.5', '2:todo:42.5']);
  // The second set done: its first drop is now, at the weight being entered; the next follows from it.
  const two = [...w, set(40, 10), set(40, 9)];
  assert.deepEqual(see(deckOf(x, two, { kg: 32.5, warmup: false, technique: 'drop', step: 1, count: 2, chainOf: 1 }, o)).slice(3), ['2:done:40', 'D1:now:32.5', 'D2:todo:25']);
  // The chain over: the steps logged stay, nothing is now.
  const all = [...two, set(32.5, 8, { technique: 'drop' })];
  assert.deepEqual(see(deckOf(x, all, { kg: 40, warmup: false }, o)).slice(3), ['2:done:40', 'D1:done:32.5']);
  assert.equal(deckOf(x, all, { kg: 40, warmup: false }, o).filter((c) => c.state === 'now').length, 0);
});

test('a card keeps its id once logged; a chain started by hand and a warm-up added by hand have theirs', () => {
  const before = deckOf(p(), [], { kg: 40, warmup: false }, { ...o, ramp: [] });
  const after = deckOf(p(), [set(40, 10)], { kg: 40, warmup: false }, { ...o, ramp: [] });
  assert.equal(before.find((c) => c.state === 'now')!.id, after[0].id);
  const hand = deckOf(p(), [set(40, 10)], { kg: 40, warmup: false, technique: 'restPause', step: 1, count: 3 }, { ...o, ramp: [] });
  assert.deepEqual(hand.map((c) => `${c.id} ${c.tag} ${c.state}`), ['s0 1 done', 's0e0 RP1 now', 's0e1 RP2 todo', 's0e2 RP3 todo', 's1 2 todo', 's2 3 todo']);
  assert.deepEqual(deckOf(p({ sets: 1 }), [], { kg: 10, warmup: true }, { ...o, ramp: [] }).map((c) => c.id), ['w0', 's0']);
  // A skipped step is not shown as still to come.
  const x = p({ sets: 1, setPlan: [{ id: 'a', kind: 'working', minReps: 8, maxReps: 12, rir: 1, restSeconds: 90, load: { mode: 'auto' }, extensions: [{ id: 'd1', kind: 'drop', loadPercent: 80, restBeforeSeconds: 0, rir: 0, maxReps: 15, optional: true }] }] });
  assert.equal(deckOf(x, [], { kg: 40, warmup: false }, { ...o, ramp: [], skipped: new Set(['d1']) }).length, 1);
});

test('last time: the same warm-up, the same set and the same step; an extra set takes the last one done', () => {
  const last = [set(20, 8, { warmup: true }), set(40, 12), set(40, 10), set(30, 9, { technique: 'drop' })];
  const at = (tag: string, cards = deckOf(p({ ...drops, technique: { ...drops.technique!, on: 'all' } as Prescription['technique'] }), [], { kg: 20, warmup: true }, o)) => cards.find((c) => c.tag === tag)!;
  const all = deckOf(p({ technique: { kind: 'drop', count: 2, on: 'all', dropPercent: 20 } as Prescription['technique'] }), [], { kg: 20, warmup: true }, o);
  assert.equal(lastFor(at('W1'), last)!.set.loadKg, 20);
  assert.equal(lastFor(at('W2'), last), null);
  assert.deepEqual([lastFor(at('1'), last)!.set.reps, lastFor(at('1'), last)!.same], [12, true]);
  assert.deepEqual([lastFor(at('3'), last)!.set.reps, lastFor(at('3'), last)!.same, lastFor(at('3'), last)!.name], [10, false, 'Set 2']);
  // The drop done after set 2 is the drop after set 2, not the one after set 1.
  const d = all.filter((c) => c.tag === 'D1');
  assert.equal(lastFor(d[0], last), null);
  assert.equal(lastFor(d[1], last)!.set.loadKg, 30);
  assert.equal(lastFor(at('1'), []), null);
});

test('last time keeps its warm-ups and steps, and its date; a session with only warm-ups is not last time', () => {
  const s = (id: string, date: string, sets: WorkoutSet[]): Session => ({ id, programId: null, dayId: null, name: 'x', date, plan: [p()], sets, startedAt: null, finishedAt: `${date}T11:00:00Z`, sessionRpe: null, notes: '' });
  const real = s('a', '2030-01-01', [set(20, 8, { warmup: true }), set(40, 12), set(30, 9, { technique: 'drop' })]);
  const l = previousInstance([real, s('b', '2030-01-05', [set(20, 8, { warmup: true })])], p(), 0)!;
  assert.deepEqual([l.date, l.sets.length], ['2030-01-01', 3]);
  assert.equal(previousInstance([real], p(), 0, 'a'), null);
});

test('against last time: more on one count and no less on the other beats it', () => {
  assert.deepEqual(against({ kg: 42.5, reps: 10 }, { kg: 40, reps: 10 }), { kg: 2.5, reps: 0, beats: true });
  assert.equal(against({ kg: 42.5, reps: 8 }, { kg: 40, reps: 10 }).beats, false);
  assert.equal(against({ kg: 40, reps: 10 }, { kg: 40, reps: 10 }).beats, false);
});

test('a typed weight stays within real loads, and the wheel goes past the heaviest', () => {
  assert.deepEqual([typedWeight(47.6, 'kg'), typedWeight(1000, 'kg'), typedWeight(99999, 'lb')], [47.5, 600, 600]);
  for (const kind of ['barbell', 'stack', 'bodyweight'] as const) for (const unit of ['kg', 'lb'] as const) {
    const all = weightChoices(kind, unit, { now: 600 });
    assert.ok(all[all.length - 1] > 600, `${kind} ${unit}`);
  }
});

test('the wheel offers what the equipment has, and always the weight that is set', () => {
  assert.deepEqual(weightChoices('barbell', 'kg', { bar: { fixed: false, kg: 9 }, now: 9 }).slice(0, 4), [9, 11.5, 14, 16.5]);
  assert.deepEqual(weightChoices('stack', 'kg', { profile: { weights: { from: 7, to: 28, step: 7 } }, now: 15 }), [7, 14, 15, 21, 28]);
  const db = weightChoices('dumbbell', 'kg', { now: 22 });
  assert.deepEqual([db[0], db[9], db[10], db.includes(22), db.includes(42.5)], [1, 10, 12, true, true]);
  assert.equal(weightChoices('bodyweight', 'kg', { now: 0 })[0], 0);
  const heavy = weightChoices('stack', 'kg', { now: 400 });
  assert.ok(heavy[heavy.length - 1] > 400);
  const lb = weightChoices('barbell', 'lb', { bar: { fixed: false, kg: 45 / 2.2046226218 }, now: 45 / 2.2046226218 }).map((x) => Math.round(x * 2.2046226218 * 10) / 10);
  assert.deepEqual(lb.slice(0, 3), [45, 50, 55]);
});

test('the words: how a weight is made up, a planned set, a plan on one line', () => {
  assert.equal(loadParts({ kind: 'barbell', kg: 64, unit: 'kg', count: 1, bar: { fixed: false, kg: 9 } }).words, '25 + 2.5 each side');
  assert.equal(loadParts({ kind: 'barbell', kg: 20, unit: 'kg', count: 1, bar: { fixed: false, kg: 20 } }).words, 'Empty bar');
  assert.equal(loadParts({ kind: 'dumbbell', kg: 22, unit: 'kg', count: 2 }).words, 'Two, 44 kg in all');
  // Where he carries nothing, added weight is written, not drawn as plates.
  assert.deepEqual(loadParts({ kind: 'bodyweight', kg: 32.5, unit: 'kg', count: 1, written: true }), { words: 'Body weight + 32.5 kg', lead: 'Body weight', plates: [], after: '+ 32.5 kg' });
  assert.equal(loadParts({ kind: 'bodyweight', kg: 10, unit: 'kg', count: 1, share: 0.95, weighed: 80 }).words, '95% of 80 kg + 10 kg = 86 kg moved');
  // What is carried on the body comes as plates, and what no plate makes is still said.
  const carried = loadParts({ kind: 'bodyweight', kg: 22.7, unit: 'kg', count: 1, share: 0.95, weighed: 80 });
  assert.deepEqual([carried.lead, carried.plates.map((x) => x.weight), carried.after, carried.total], ['95% of 80 kg', [20, 2.5], '+ 0.2', '98.7 kg']);
  assert.deepEqual(loadParts({ kind: 'barbell', kg: 71, unit: 'kg', count: 1, bar: { fixed: false, kg: 20 } }).short, undefined);
  const x = p({ sets: 3, setPlan: [
    { id: 'a', kind: 'topSet', minReps: 6, maxReps: 8, rir: 1, restSeconds: 180, load: { mode: 'auto' } },
    ...['b', 'c'].map((id) => ({ id, kind: 'backOff' as const, minReps: 8, maxReps: 12, rir: 2, restSeconds: 120, load: { mode: 'relative' as const, ref: 'a', percent: 90 } })),
  ] });
  assert.deepEqual([[], [set(40, 8)]].map((d) => deckOf(x, d, { kg: 40, warmup: false }, { ...o, ramp: [] })[1].provisional), [true, false]); // sure once the top set is done
  assert.equal(setLine(x, 1, []), 'Back-off 1 · 8–12 reps · target RIR 2 · 90% of the top set (provisional)');
  assert.equal(setLine(x, 2, [set(40, 8)]), 'Back-off 2 · 8–12 reps · target RIR 2 · 90% of the top set');
  assert.equal(planLine(x), 'Top 6–8 @1 · 2 back-off 8–12 @2 · rest 2:00');
  assert.equal(planLine(p()), '3 × 8–12 · RIR 2 · rest 2:00');
});
