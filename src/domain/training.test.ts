// Training (final specification P3): a missed workout's options, and set counting by set identity.
// Acceptance TRAIN-01 and TRAIN-03 (TRAIN-02 is the store's apply/undo, in __tests__/reliability).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { applyOption, missedSessions, options, plannedMinutes, preview } from './reschedule.ts';
import { coverage, weekOf } from './taxonomy.ts';
import { doseAdvice } from './coach.ts';
import { fingerprint } from './program.ts';
import type { Exercise, Prescription, Session, WorkoutSet } from './types.ts';

const all: Exercise[] = JSON.parse(readFileSync(new URL('../data/exercises.json', import.meta.url), 'utf8'));
const byId = Object.fromEntries(all.map((e) => [e.id, e]));
const find = (re: RegExp) => all.find((e) => re.test(e.name))!;
const incline = find(/^Incline Dumbbell Bench Press$/i) ?? find(/incline.*dumbbell.*press/i);
const lateral = find(/^Dumbbell Lateral Raise$/i) ?? find(/lateral raise/i);
const row = find(/^Seated Cable Row$/i) ?? find(/cable row/i);
const squat = find(/^Barbell Back Squat$/i) ?? find(/back squat/i);
const rx = (e: Exercise, sets = 3): Prescription => ({ exerciseId: e.id, sets, minReps: 8, maxReps: 12, rir: 2, restSeconds: 120, loadKg: null });
const plan = (id: string, date: string, p: Prescription[], extra: Partial<Session> = {}): Session => ({ id, programId: null, dayId: null, name: id, date, plan: p, sets: [], startedAt: null, finishedAt: null, sessionRpe: null, notes: '', source: 'import', ...extra });
const done = (s: Session): Session => ({ ...s, startedAt: `${s.date}T10:00:00Z`, finishedAt: `${s.date}T11:00:00Z`, sets: [{ id: `${s.id}-1`, exerciseId: s.plan[0].exerciseId, reps: 10, loadKg: 20, rir: 2, warmup: false, completedAt: `${s.date}T10:10:00Z`, restSeconds: null } as WorkoutSet] });

// 2030-01-07 is a Monday. Upper Mon and Lower Tue done; Push Thu missed; Fri and Sat free; Sun rest; today Fri.
const upper = done(plan('upper', '2030-01-07', [rx(row), rx(incline)]));
const lower = done(plan('lower', '2030-01-08', [rx(squat)]));
const push = plan('push', '2030-01-10', [rx(incline), rx(lateral)]);
const legs = plan('legs', '2030-01-12', [rx(squat)]);
const sessions = [upper, lower, push, legs];
const avail = { weekdays: [0, 1, 2, 3, 4, 5, 6], maxMinutes: 120, restDays: ['2030-01-13'] };

test('TRAIN-01: a missed push offers move, merge and skip; completed logs never change; the time cap holds', () => {
  assert.deepEqual(missedSessions(sessions, '2030-01-11').map((s) => s.id), ['push']);
  const o = options(push, sessions, '2030-01-11', byId, avail, ['chest-clavicular', 'delt-lateral']);
  assert.deepEqual(o.map((x) => x.kind), ['move', 'merge', 'skip']);
  const move = o[0];
  assert.equal(move.feasible, true);
  assert.deepEqual(move.changes, [{ kind: 'move', sessionId: 'push', from: '2030-01-10', to: '2030-01-11' }], 'Friday is free; Saturday has legs; Sunday is a rest day');
  const merge = o[1];
  assert.equal(merge.feasible, true);
  assert.deepEqual(merge.changes.filter((c) => c.kind === 'add').map((c) => c.sessionId), ['legs']);
  for (const opt of o) {
    const after = applyOption(sessions, opt, '2030-01-11T09:00:00Z');
    assert.deepEqual(after.find((s) => s.id === 'upper'), upper, 'a finished workout is never touched');
    assert.deepEqual(after.find((s) => s.id === 'lower'), lower);
    for (const s of after.filter((x) => !x.missed)) assert.ok(plannedMinutes(s.plan) <= 120 || s.finishedAt, `${s.id} within 120 min`);
  }
  const skipped = applyOption(sessions, o[2], '2030-01-11T09:00:00Z');
  assert.equal(skipped.find((s) => s.id === 'push')!.missed, '2030-01-11T09:00:00Z', 'marked missed, kept as history');
  assert.equal(skipped.find((s) => s.id === 'push')!.date, '2030-01-10');
  // Merged exercises keep their own identity, never sharing history with an exercise already there.
  const merged = applyOption(sessions, merge, 'x').find((s) => s.id === 'legs')!;
  assert.ok(merged.plan.slice(1).every((p) => p.occurrence?.endsWith('~from-push')), 'linked back to the missed workout');
  // The preview: the push's chest sets leave the week when skipped.
  const p = preview(sessions, skipped, weekOf('2030-01-10'), byId);
  const chest = p.find((x) => x.region === 'chest')!;
  assert.ok(chest.after < chest.before);
});

test('TRAIN-01: over the time cap nothing is moved or merged; skip remains', () => {
  const long = plan('long', '2030-01-10', Array.from({ length: 12 }, () => rx(incline, 5)));
  const o = options(long, [upper, long, legs], '2030-01-11', byId, avail, ['chest-clavicular']);
  assert.equal(o.find((x) => x.kind === 'move')!.feasible, false);
  assert.match(o.find((x) => x.kind === 'move')!.why!, /over your 120 min limit/);
  assert.equal(o[o.length - 1].kind, 'skip');
  assert.equal(o[o.length - 1].feasible, true);
});

test('TRAIN-03: an exercise working the upper and the mid chest counts once for the chest; raw direct and helper stay apart', () => {
  const s = done(plan('c', '2030-01-07', [rx(incline)]));
  const sets = [1, 2, 3].map((i) => ({ id: `c${i}`, exerciseId: incline.id, reps: 10, loadKg: 20, rir: 2, warmup: false, completedAt: '2030-01-07T10:00:00Z', restSeconds: null }) as WorkoutSet);
  const c = coverage([{ ...s, sets }], [], '2030-01-07', '2030-01-13', byId, 'actual');
  const hit = (['chest-clavicular', 'chest-sternal', 'chest-costal'] as const).filter((m) => (c.byMuscle[m]?.direct ?? 0) + (c.byMuscle[m]?.secondary ?? 0) > 0);
  assert.ok(hit.length >= 2, `several chest parts are worked (${hit.join(', ')})`);
  assert.equal(c.byMuscle['chest-clavicular']!.direct, 3, 'the upper chest directly');
  assert.equal(c.byRegion.chest!.direct, 3, 'the chest itself counts each set once');
  assert.equal(c.workingSets, 3);
});

test('TRAIN-04: improving below the range holds; mixed, one flat window, pain or missed workouts never add work', () => {
  const curl = byId['barbell-wrist-curl'], ext = byId['cable-wrist-curl'] ?? byId['barbell-wrist-curl'];
  const T = '2030-03-01';
  const at = (d: string, kg: number, e = curl) => ({ ...done(plan(`${e.id}-${d}`, d, [rx(e)])), sets: [{ id: `${e.id}-${d}-1`, exerciseId: e.id, reps: 10, loadKg: kg, rir: 2, warmup: false, completedAt: `${d}T10:00:00Z`, restSeconds: null } as WorkoutSet] });
  const x = (sessions: Session[], checks: any[] = []) => ({ sessions, checks, byId });
  const m = 'brachioradialis-flexors' as const;
  assert.equal(doseAdvice(x([at('2030-02-05', 20), at('2030-02-25', 24)]), m, T).action, 'hold');
  if (ext.id !== curl.id) assert.equal(doseAdvice(x([at('2030-02-05', 20), at('2030-02-25', 24), at('2030-02-06', 30, ext), at('2030-02-26', 26, ext)]), m, T).action, 'none', 'exercises disagree');
  const flatNow = [at('2030-02-05', 20), at('2030-02-25', 20)];
  assert.equal(doseAdvice(x(flatNow), m, T).action, 'watch', 'one flat window: look again later');
  const flatBoth = [at('2030-01-05', 20), at('2030-01-25', 20), ...flatNow];
  const r = doseAdvice(x(flatBoth), m, T);
  assert.equal(r.action, 'review');
  assert.match(r.text, /1–2 more direct sets a week for this one muscle/);
  assert.equal(doseAdvice(x(flatBoth, [{ date: '2030-02-20', energy: 3, soreness: 2, sleepHours: 7, painLevel: 'mild' }]), m, T).action, 'watch', 'pain first');
  assert.equal(doseAdvice(x([...flatBoth, { ...plan('m', '2030-02-15', [rx(curl)]), missed: '2030-02-16' }]), m, T).action, 'watch', 'missed workouts first');
  assert.equal(doseAdvice(x([]), m, T).action, 'none');
});

test('TRAIN-05: a machine reverse fly vs a cable rear delt fly: the differences are named, unknowns stay unknown', () => {
  const machine = all.find((e) => /reverse.*fly/i.test(e.name) && e.equipment === 'machine') ?? all.find((e) => /rear delt.*machine|machine.*rear delt/i.test(e.name))!;
  const cable = all.find((e) => /cable.*rear delt.*fl|rear delt.*cable.*fl|cable reverse fly/i.test(e.name))!;
  const f = fingerprint(machine, cable, ['cable', 'dumbbell', 'machine']);
  const m = Object.fromEntries(f.map((x) => [x.key, x.match]));
  assert.equal(m.resistance, 'different', 'machine vs cable');
  assert.equal(m.stability, 'different', 'supported vs free');
  assert.equal(m.equipment, 'same', 'a cable is available');
  assert.ok(['same', 'unknown'].includes(m.grip));
  assert.equal(fingerprint(machine, cable, ['dumbbell']).find((x) => x.key === 'equipment')!.match, 'different', 'no cable: not available');
  assert.ok(f.every((x) => ['same', 'different', 'unknown'].includes(x.match)), 'no numeric similarity score');
});
