// Exercises counted in time: which they are, and that every way a plan comes in makes them timed.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { planSets, sessionLeft } from './calc.ts';
import { planLine } from './deck.ts';
import { planSnapshot } from './coachExport.ts';
import { parseTrainingFile, weekTemplate } from './importer.ts';
import { targetAt } from './planV2.ts';
import { generateProgram } from './program.ts';
import { repsText } from './sides.ts';
import { ranFor, askSeconds, countAs, counted, countInTime, eitherWay, heldFor, mostHeld, nextSeconds, withExercise } from './timed.ts';
import type { Exercise, Prescription, Profile, Session } from './types.ts';

const all = JSON.parse(readFileSync(new URL('../data/exercises.json', import.meta.url), 'utf8')) as Exercise[];
const byId = Object.fromEntries(all.map((e) => [e.id, e]));
const named = (name: string) => { const e = all.find((x) => x.name === name); assert.ok(e, name); return e; };
const rx = (name: string, over: Partial<Prescription> = {}): Prescription => ({ exerciseId: named(name).id, sets: 3, minReps: 8, maxReps: 12, rir: 2, restSeconds: 90, loadKg: null, ...over });
const read = (file: object) => { const r = parseTrainingFile(JSON.stringify(file), all, { sessions: [], cardio: [] }); assert.deepEqual(r.errors, []); return r.sessions[0]; };

test('holds, stretches, carries, ropes and cardio machines are timed; what is done in reps is not', () => {
  for (const [name, seconds] of Object.entries({ Plank: [30, 60], 'Side Plank': [30, 60], 'Wall Sit': [30, 60], 'Dead Hang': [30, 60], 'Hollow Body Hold': [30, 60], 'L Sit': [10, 20], 'Front Lever': [10, 20], 'Handstand Hold': [10, 20],
    "Farmer's Walk": [30, 60], 'Suitcase Carry': [30, 60], 'Battle Ropes': [30, 60], 'Jump Rope': [30, 60], 'Hamstring Stretch': [30, 60], "Child's Pose": [30, 60], 'Wind Sprints': [10, 30], 'Rowing Machine': [300, 600], 'Treadmill Running': [300, 600] })) assert.deepEqual(named(name).timed, seconds, name);
  for (const name of ['Push-Up', 'Pull-Up', 'Crunches', 'Burpees', 'Flutter Kicks', 'Barbell Bench Press', 'Walking Lunge', 'Side Plank with Leg Lift', 'Front Leg Raises', 'Seated Cable Row', 'Lunge Sprint', 'Mountain Climbers', 'Jumping Jacks', 'High Knees', 'Double Leg Butt Kick', 'Arm Circles', 'Knee Circles']) assert.equal(named(name).timed, undefined, name);
  // No name that says it is held is left in reps.
  assert.deepEqual(all.filter((e) => /\bhold$|^plank$|stretch$|\bpose$|\bcarry$/i.test(e.name) && !e.timed && !/world/i.test(e.name)).map((e) => e.name), []);
});

test('a timed exercise asked in reps becomes time: its own seconds, or the ones the reps meant', () => {
  const e = named('Plank');
  const a = counted(rx('Plank', { warmupSets: 2, technique: { kind: 'drop', count: 2, on: 'last' } }), e);
  assert.deepEqual([a.hold, a.warmupSets, a.technique], [{ minSeconds: 30, maxSeconds: 60 }, 0, undefined]);
  assert.deepEqual(targetAt(a, 0).hold, a.hold);
  assert.equal(planLine(a), '3 × 30–60 s · rest 1:30');
  assert.equal(planSets(a, [], (kg) => kg).working[0].reps, '30–60 s');
  assert.deepEqual(counted(rx('Plank', { minReps: 20, maxReps: 45 }), e).hold, { minSeconds: 20, maxSeconds: 45 });
  // Already timed, chosen in reps, or not a timed exercise: the same object.
  assert.equal(counted(a, e), a);
  const inReps = { ...a, hold: null };
  assert.equal(counted(inReps, e), inReps);
  const bench = rx('Barbell Bench Press');
  assert.equal(counted(bench, named('Barbell Bench Press')), bench);
  // A longer hold, a longer session.
  assert.ok(sessionLeft([counted(rx('Treadmill Running'), named('Treadmill Running'))], []) > sessionLeft([a], []));
});

test('files: seconds as written, a plan\'s reps read as seconds, and results as they were reported', () => {
  const day = '2030-01-07';
  const v1 = read({ format: 'beyond-training', version: 1, id: 'a', entries: [{ id: 'x', date: day, type: 'strength', exercises: [{ name: 'Plank', sets: 2, minSeconds: 40, maxSeconds: 70 }, { name: 'Side Plank', minReps: 30, maxReps: 45 }, { name: 'Wall Sit' }, { name: 'Bench Press', minReps: 6, maxReps: 8 }] }] });
  assert.deepEqual(v1.plan.map((p) => p.hold), [{ minSeconds: 40, maxSeconds: 70 }, { minSeconds: 30, maxSeconds: 45 }, { minSeconds: 30, maxSeconds: 60 }, undefined]);
  const done = read({ format: 'beyond-training', version: 1, id: 'b', entries: [{ id: 'x', date: '2020-01-06', type: 'strength', performed: { sets: [{ name: 'Plank', seconds: 62 }, { name: 'Plank', reps: 45 }, { name: 'Push-ups', reps: 20 }] } }] });
  assert.deepEqual(done.sets.map((x) => [x.reps, x.seconds, repsText(x)]), [[0, 62, '62 s'], [45, undefined, '45'], [20, undefined, '20']]);
  const set = (id: string, over: object) => ({ id, type: 'working', load: { mode: 'auto' }, rir: 2, restSeconds: 60, ...over });
  const v2 = read({ format: 'beyond-training', version: 2, id: 'c', revision: 1, name: 'c', metadata: { timezone: 'UTC', goal: 'strength' }, rules: [], entries: [{ id: 'x', date: day, type: 'strength', name: 'x', exercises: [{ id: 'p', name: 'Plank', workingSets: [set('p1', { minReps: 10, maxReps: 15 }), set('p2', { hold: { minSeconds: 20, maxSeconds: 25 } })] }] }] });
  assert.deepEqual(v2.plan[0].setPlan!.map((t) => t.hold), [{ minSeconds: 30, maxSeconds: 60 }, { minSeconds: 20, maxSeconds: 25 }]);
});

test('a file can keep a timed exercise in reps, and the choice comes back from an export', () => {
  const day = '2030-01-07', set = { id: 'p1', type: 'working', load: { mode: 'auto' }, rir: 2, restSeconds: 60, minReps: 20, maxReps: 30 };
  const v1 = read({ format: 'beyond-training', version: 1, id: 'a', entries: [{ id: 'x', date: day, type: 'strength', exercises: [{ name: 'Plank', minReps: 20, maxReps: 30, countIn: 'reps' }, { name: 'Side Plank', minReps: 60, maxReps: 90 }] }] });
  assert.deepEqual(v1.plan.map((p) => [p.hold, p.maxReps]), [[null, 30], [{ minSeconds: 60, maxSeconds: 90 }, 90]]);
  const v2 = read({ format: 'beyond-training', version: 2, id: 'c', revision: 1, name: 'c', metadata: { timezone: 'UTC', goal: 'strength' }, rules: [], entries: [{ id: 'x', date: day, type: 'strength', name: 'x', exercises: [{ id: 'p', name: 'Plank', countIn: 'reps', workingSets: [set] }] }] });
  assert.deepEqual([v2.plan[0].hold, v2.plan[0].setPlan![0].hold], [null, undefined]);
  for (const s of [v1, v2]) {
    const back = read(planSnapshot([s], [], day, day, {}, byId));
    assert.deepEqual([back.plan[0].hold, back.plan[0].setPlan![0].maxReps], [null, 30]);
  }
  assert.equal((weekTemplate('w', new Date(`${day}T12:00:00Z`), [{ weekday: 0, name: 'd', exercises: [v1.plan[0]] }]).entries[0].exercises[0] as { countIn?: string }).countIn, 'reps');
});

test('time or reps is the person\'s choice, also where each set is written out', () => {
  const e = named('Plank'), one = counted(rx('Plank'), e), t = (id: string) => ({ ...targetAt(rx('Plank'), 0), id });
  const each = counted(rx('Plank', { setPlan: [t('a'), t('b'), t('c')] }), e);
  for (const p of [one, each]) {
    const reps = { ...p, ...countAs('reps', p, e) };
    assert.deepEqual([heldFor(reps), targetAt(reps, 2).hold ?? null, targetAt(reps, 2).maxReps], [undefined, null, 12]);
    assert.equal(counted(reps, e), reps); // and it stays so
    const time = { ...reps, ...countAs('time', reps, e) };
    assert.deepEqual(planSets(time, [], (kg) => kg).working.map((w) => [w.reps, w.timed]), Array(3).fill(['30–60 s', true]));
    assert.deepEqual(targetAt(time, 2).hold, { minSeconds: 30, maxSeconds: 60 });
    assert.deepEqual(targetAt({ ...time, ...askSeconds(time, { minSeconds: 40, maxSeconds: 50 }) }, 2).hold, { minSeconds: 40, maxSeconds: 50 });
  }
  // Offered where both make sense, and not on a press.
  assert.deepEqual(['Plank', 'Mountain Climbers', 'Arm Circles', 'Barbell Bench Press'].map((n) => eitherWay(rx(n), named(n))), [true, true, true, false]);
  assert.deepEqual([mostHeld({ minSeconds: 30, maxSeconds: 60 }), mostHeld({ minSeconds: 300, maxSeconds: 600 })], [600, 3600]);
});

test('workouts and programs from before are turned, except what was begun in reps today', () => {
  const s = (over: Partial<Session> = {}): Session => ({ id: 's', programId: null, dayId: null, name: '', date: '2030-01-07', plan: [rx('Plank'), rx('Barbell Bench Press')], sets: [], startedAt: null, finishedAt: null, sessionRpe: null, notes: '', source: 'app', drafts: { [named('Plank').id]: { kg: 0, reps: 12, rir: null, warmup: false, implements: 1 } }, ...over }) as Session;
  const [open] = countInTime([s()], byId);
  assert.deepEqual([open.plan[0].hold, open.plan[1].hold, Object.keys(open.drafts!)], [{ minSeconds: 30, maxSeconds: 60 }, undefined, []]);
  for (const kept of [s({ finishedAt: '2030-01-07T10:00:00Z' }), s({ sets: [{ id: 'x', exerciseId: named('Plank').id, reps: 30, loadKg: 0, rir: null, warmup: false, completedAt: '2030-01-07T10:00:00Z', restSeconds: null }] }), open]) { const list = [kept]; assert.equal(countInTime(list, byId), list); }
  const p = generateProgram({ days: 3, minutes: 70, goal: 'general', experience: 'beginner', equipment: ['bodyweight'] } as Profile, byId);
  const wrong = p.days.flatMap((d) => d.exercises).filter((x) => !!byId[x.exerciseId].timed !== !!x.hold);
  assert.deepEqual(wrong.map((x) => x.exerciseId), []);
});

test('swapped, an exercise is counted as the new one is', () => {
  const plank = counted(rx('Plank'), named('Plank'));
  const pushup = withExercise(plank, named('Push-Up'));
  assert.deepEqual([pushup.hold, pushup.minReps, targetAt(pushup, 0).hold], [undefined, 8, undefined]);
  assert.deepEqual(withExercise(pushup, named('Side Plank')).hold, { minSeconds: 30, maxSeconds: 60 });
  const v2 = withExercise({ ...plank, hold: undefined, minReps: 1, maxReps: 1, setPlan: [{ ...targetAt(plank, 0), load: { mode: 'fixedKg', kg: 5 } }] }, named('Crunches'));
  assert.deepEqual([v2.setPlan![0].hold, v2.setPlan![0].minReps, v2.setPlan![0].load.mode, v2.minReps], [undefined, 8, 'auto', 8]);
});

test('next time a little longer, and past the range once every set reached its end', () => {
  const hold = { minSeconds: 30, maxSeconds: 60 };
  assert.equal(nextSeconds([], hold), null);
  assert.equal(nextSeconds([45, 40, 38], hold)!.seconds, 43);
  assert.equal(nextSeconds([58, 60], hold)!.seconds, 60);
  assert.equal(nextSeconds([60, 62], hold)!.seconds, 65);
  assert.equal(nextSeconds([600, 600], { minSeconds: 300, maxSeconds: 600 })!.title, 'Go for 10:00');
});

test('a timer runs in whole seconds, and stops where a forgotten one should', () => {
  assert.deepEqual([999, 1000, 30_400, 30_999, 700_000, -50].map((ms) => ranFor(5000, 5000 + ms, 600)), [0, 1, 30, 30, 600, 0]);
});
