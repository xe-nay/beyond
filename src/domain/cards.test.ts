// The workout cards on Today (redesign of 2026-12-20): sets that ask the same thing as one line, the
// sets each muscle gets from a plan, and sets done the same way as one run.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { doneRuns } from './calc.ts';
import { setRuns } from './planV2.ts';
import { planRegionSets } from './taxonomy.ts';
import type { Exercise, Session, SetTarget, WorkoutSet } from './types.ts';

const set = (x: Partial<SetTarget> = {}): SetTarget => ({ id: `s${Math.random()}`, kind: 'working', minReps: 10, maxReps: 12, rir: 2, restSeconds: 90, load: { mode: 'auto' }, ...x });

test('CARDS-01 the same sets are one run; a different RIR, rest, a top set or steps start a new one', () => {
  const runs = setRuns([set(), set(), set({ rir: 1 }), set({ rir: 1, extensions: [{ id: 'd', kind: 'drop', loadPercent: 80, restBeforeSeconds: 0, rir: 0, maxReps: 12, optional: false }] }), set({ rir: 1 })]);
  assert.deepEqual(runs.map((r) => [r.first, r.count, r.t.rir]), [[0, 2, 2], [2, 1, 1], [3, 1, 1], [4, 1, 1]]);
  assert.deepEqual(setRuns([set({ kind: 'topSet' }), set({ kind: 'topSet' })]).map((r) => r.count), [1, 1]);
  assert.deepEqual(setRuns([set({ restSeconds: 90 }), set({ restSeconds: 120 })]).map((r) => r.count), [1, 1]);
  assert.deepEqual(setRuns([set({ load: { mode: 'fixedKg', kg: 20 } }), set({ load: { mode: 'fixedKg', kg: 20 } }), set({ load: { mode: 'fixedKg', kg: 22.5 } })]).map((r) => r.count), [2, 1]);
});

test('CARDS-02 a plan gives each muscle its sets: a direct set counts 1, a helping one half', () => {
  const byId = {
    curl: { id: 'curl', name: 'Zz', muscles: [], primary: ['biceps'], secondary: ['forearm'] },
    raise: { id: 'raise', name: 'Yy', muscles: [], primary: ['deltoids'], secondary: [] },
  } as unknown as Record<string, Exercise>;
  const out = planRegionSets([{ exerciseId: 'curl', sets: 3 }, { exerciseId: 'raise', sets: 4 }, { exerciseId: 'curl', sets: 2 }], byId);
  assert.deepEqual(out, [{ region: 'biceps', sets: 5 }, { region: 'deltoids', sets: 4 }, { region: 'forearm', sets: 2.5 }]);
});

test('CARDS-03 sets done the same way are one run; warm-ups out, a change of weight, reps or RIR starts a new one', () => {
  let i = 0;
  const w = (x: Partial<WorkoutSet>): WorkoutSet => ({ id: `w${i++}`, exerciseId: 'curl', loadKg: 12, reps: 15, rir: 2, warmup: false, at: '2030-01-01T10:00:00Z', ...x }) as WorkoutSet;
  const runs = doneRuns([w({ warmup: true, loadKg: 7 }), w({}), w({}), w({ rir: 1 }), w({ reps: 14, rir: 1 }), w({ loadKg: 14 })]);
  assert.deepEqual(runs.map((r) => [r.count, r.s.loadKg, r.s.reps, r.s.rir]), [[2, 12, 15, 2], [1, 12, 15, 1], [1, 12, 14, 1], [1, 14, 15, 2]]);
});

test('CARDS-04 an exercise shows its own machines and no other', async () => {
  const { machinesFor } = await import('./equipment.ts');
  const p = (id: string, name: string, exercises?: string[]) => ({ id, name, kind: 'stack' as const, weights: { from: 5, to: 50, step: 5 }, createdAt: '2030-01-01', exercises });
  const all = [p('b', 'Cable right', ['row']), p('a', 'Cable left', ['row', 'pushdown']), p('c', 'Leg press'), p('d', 'Pec deck')];
  assert.deepEqual(machinesFor('row', all).map((x) => x.id), ['a', 'b']);
  // The machine in use counts as its own even before it was assigned.
  assert.deepEqual(machinesFor('fly', all, { profileId: 'd' }).map((x) => x.id), ['d']);
  assert.deepEqual(machinesFor('curl', all), []);
});

test('CARDS-05 sets that followed the machine in use are written on it, once', async () => {
  const { settleMachines } = await import('./equipment.ts');
  const set = (id: string, exerciseId: string, profileId?: string) => ({ id, exerciseId, ...(profileId ? { profileId } : {}) }) as unknown as WorkoutSet;
  const saved = {
    profileUse: { press: { profileId: 'assisted', includesEarlier: true }, row: { profileId: 'cable', includesEarlier: false } },
    sessions: [{ id: 's', sets: [set('1', 'press'), set('2', 'press', 'free'), set('3', 'row')] }] as unknown as Session[],
  };
  const now = settleMachines(saved);
  assert.deepEqual(now.sessions![0].sets.map((x) => x.profileId), ['assisted', 'free', undefined]);
  assert.deepEqual(now.profileUse, { press: { profileId: 'assisted' }, row: { profileId: 'cable' } });
  assert.equal(settleMachines(now), now);
});
