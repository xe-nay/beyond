// The consolidated owners (ARCHITECTURE.md, section 2): one rounding rule, one muscle mapping, one strength
// estimate, one start-weight path, one step vocabulary, and the app's own coaching rule. Each test pins the
// behaviour every screen now shares, including the cases the independent review found broken.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadRounding } from './equipment.ts';
import { effortSummary, estimateOf, fatigueIndex, repDrop, startFor, straight, totalReps } from './calc.ts';
import { coverage, feedersOf, groupSets, muscleMap, regionRoles, regionSets, regionsOf } from './taxonomy.ts';
import { STEP_LABEL, stepLines } from './steps.ts';
import { appSuggestion } from './rules.ts';
import type { EquipmentProfile, Exercise, Extension, Prescription, Session, StepKind, WorkoutSet } from './types.ts';

const all: Exercise[] = JSON.parse(readFileSync(new URL('../data/exercises.json', import.meta.url), 'utf8'));
const byId = Object.fromEntries(all.map((e) => [e.id, e]));
let n = 0;
const set = (exerciseId: string, reps: number, loadKg: number, extra: Partial<WorkoutSet> = {}): WorkoutSet => ({ id: `g${n++}`, exerciseId, reps, loadKg, rir: 1, warmup: false, completedAt: '2030-01-07T10:00:00Z', restSeconds: null, ...extra });
const done = (date: string, sets: WorkoutSet[], plan: Prescription[] = []): Session => ({ id: `gd${n++}`, programId: null, dayId: null, name: 'Done', date, plan, sets, startedAt: `${date}T10:00:00Z`, finishedAt: `${date}T11:00:00Z`, sessionRpe: null, notes: '' });
const rx = (exerciseId: string, extra: Partial<Prescription> = {}): Prescription => ({ exerciseId, sets: 3, minReps: 8, maxReps: 12, rir: 2, restSeconds: 120, loadKg: null, ...extra });

test('rounding: kettlebells and dumbbells snap to the rack (odd bells stay), plates to 2.5 kg, a machine to its own weights', () => {
  const kb = loadRounding('kettlebell', 'kg');
  for (const kg of [6, 10, 14, 18, 22]) assert.equal(kb.snap(kg), kg, `${kg} kg kettlebell stays`);
  assert.equal(kb.displayStep(16), 4); // + / − a press: the next bell
  assert.equal(loadRounding('dumbbell', 'kg').snap(25.5), 26);
  assert.equal(loadRounding('dumbbell', 'kg').step(8), 1);
  assert.equal(loadRounding('barbell', 'kg').snap(61), 60);
  assert.equal(loadRounding('stack', 'kg').step(40), 2.5);
  const lb = loadRounding('barbell', 'lb');
  assert.ok(Math.abs(lb.snap(61) - 61.235) < 0.01, '135 lb'); // 134.5 lb rounds to 135 lb in 5 lb steps
  const machine = loadRounding('stack', 'kg', { weights: { list: [3.75, 5, 7.5, 11.25] } });
  assert.equal(machine.snap(4), 3.75);
  assert.equal(machine.step(3.75), 1.25);
  assert.equal(machine.displayStep(3.75), 1.25);
  // + / − on an irregular machine: its neighbours, never a weight it does not have (review N5).
  assert.equal(machine.nextOnMachine(7.5, -1), 5);
  assert.equal(machine.nextOnMachine(7.5, 1), 11.25);
  assert.equal(machine.nextOnMachine(11.25, 1), 11.25, 'top stays');
  assert.equal(loadRounding('stack', 'kg').nextOnMachine(10, 1), null, 'no machine: the step shown');
});

test('rounding: switching units barely moves stacks, kettlebells and bodyweight (0.5 kg / 1 lb); plates and dumbbells snap', () => {
  assert.ok(Math.abs(loadRounding('stack', 'lb').unitSwitch(3.75) - 3.629) < 0.01); // 8.27 lb → 8 lb, not 5 kg
  assert.equal(loadRounding('kettlebell', 'kg').unitSwitch(14.2), 14);
  assert.equal(loadRounding('barbell', 'kg').unitSwitch(61.2), 60);
  assert.equal(loadRounding('stack', 'kg', { weights: { list: [5, 10] } }).unitSwitch(6), 5);
});

test('mapping: push-ups and dips work the chest directly; back, rear and Y flys do not; bench dips are triceps work', () => {
  const role = (id: string, r: string) => regionRoles(byId[id]).get(r as never);
  assert.equal(role('push-up', 'chest'), 'primary');
  assert.equal(role('diamond-push-ups', 'chest'), 'primary');
  assert.equal(role('diamond-push-ups', 'triceps'), 'primary');
  assert.equal(role('db-bench-press', 'chest'), 'primary');
  assert.notEqual(role('f-back-flyes-with-bands', 'chest'), 'primary');
  assert.equal(role('f-back-flyes-with-bands', 'deltoids'), 'primary');
  assert.notEqual(role('bench-dips', 'chest'), 'primary');
  assert.equal(role('bench-dips', 'triceps'), 'primary');
});

test('mapping: every exercise the catalog says works something directly has at least one direct region', () => {
  const none = all.filter((e) => e.primary.length && ![...regionRoles(e).values()].includes('primary')).map((e) => e.name);
  assert.deepEqual(none, []);
  assert.equal(regionRoles(all.find((e) => /behind.the.neck/i.test(e.name) && /pulldown/i.test(e.name))).get('upper-back' as never) ?? regionRoles(all.find((e) => /behind.the.neck/i.test(e.name) && /pulldown/i.test(e.name))).get('trapezius' as never), 'primary');
  assert.equal(regionRoles(all.find((e) => e.name === 'Handstand Push Ups')).get('deltoids'), 'primary');
});

test('mapping: the attachment counts (a wide bar on a row makes the rear delts direct), and each region appears once', () => {
  const row = byId['seated-cable-row'];
  assert.notEqual(regionRoles(row, 'v-handle').get('deltoids'), 'primary');
  assert.equal(regionRoles(row, 'lat-bar').get('deltoids'), 'primary');
  assert.equal(regionRoles(row, 'lat-bar'), regionRoles(row, 'lat-bar'), 'cached per attachment');
  for (const e of all) {
    const m = regionRoles(e);
    assert.equal(new Set(m.keys()).size, m.size);
  }
  // An exercise the anatomy rules know nothing about still maps, from the catalog's own lists.
  const made: Exercise = { ...all[0], id: 'zz-made-up', name: 'Zz made up', primary: ['calves'], secondary: ['tibialis'] };
  assert.equal(regionRoles(made).get('calves'), 'primary');
  // A body map: direct regions, then helping ones not also direct.
  const r = regionsOf(['push-up', 'bench-dips'], byId);
  assert.ok(r.primary.includes('chest') && r.primary.includes('triceps'));
  assert.ok(!r.secondary.some((x) => r.primary.includes(x)));
});

test('counting: steps are not sets (Progress, radar, groups), and the attachment logged is the one counted', () => {
  const s = done('2030-01-07', [
    set('seated-cable-row', 10, 50, { attachment: 'lat-bar' }),
    set('seated-cable-row', 6, 40, { technique: 'drop', attachment: 'lat-bar' }),
    set('seated-cable-row', 8, 40, { warmup: true }),
  ]);
  assert.equal(straight(s.sets).length, 1);
  const regions = regionSets([s], byId, 0.5);
  assert.equal(regions.deltoids, 1, 'one working set, rear delts direct with the wide bar');
  assert.equal(groupSets([s], byId, [{ key: 'shoulders', regions: ['deltoids'] }], 0.5).shoulders, 1);
});

test('coverage and its "fed by" list are the same walk', () => {
  const sessions = [done('2030-01-07', [set('push-up', 12, 0), set('push-up', 10, 0), set('db-bench-press', 8, 30)])];
  const c = coverage(sessions, [], '2030-01-07', '2030-01-13', byId, 'actual');
  const fed = feedersOf(sessions, '2030-01-07', '2030-01-13', byId, 'actual', 'chest');
  assert.deepEqual(fed, [['push-up', 2], ['db-bench-press', 1]]);
  assert.equal(fed.reduce((t, [, k]) => t + k, 0), c.byRegion.chest!.direct + c.byRegion.chest!.secondary);
  // Planned and remaining modes: the plan of an imported workout not started; an ad-hoc workout plans nothing.
  const planned: Session = { ...done('2030-01-09', [], [rx('push-up', { sets: 4 })]), startedAt: null, finishedAt: null, source: 'import' } as Session;
  const adhoc: Session = { ...done('2030-01-10', [], [rx('push-up', { sets: 9 })]), startedAt: null, finishedAt: null } as Session;
  for (const mode of ['planned', 'remaining'] as const) {
    const cp = coverage([planned, adhoc], [], '2030-01-07', '2030-01-13', byId, mode);
    const fp = feedersOf([planned, adhoc], '2030-01-07', '2030-01-13', byId, mode, 'chest');
    assert.equal(fp.reduce((t, [, k]) => t + k, 0), cp.byRegion.chest!.direct + cp.byRegion.chest!.secondary, mode);
  }
  assert.deepEqual(feedersOf([planned, adhoc], '2030-01-07', '2030-01-13', byId, 'planned', 'chest'), [['push-up', 4]]);
});

test('strength: one estimate — both dumbbells, no steps, no holds, 10 reps or fewer', () => {
  assert.ok(Math.abs(estimateOf(set('db-bench-press', 8, 30, { implements: 2 }))! - 76) < 1e-9); // 60 × (1 + 8/30)
  assert.equal(estimateOf(set('db-bench-press', 8, 30, { technique: 'drop' })), null);
  assert.equal(estimateOf(set('db-bench-press', 1, 30, { seconds: 30 })), null);
  assert.equal(estimateOf(set('db-bench-press', 11, 30)), null);
});

test('start weight: one path (calc.startFor) for the workout screen, Today and the exercise page', () => {
  const p = rx('db-bench-press', { maxReps: 12 });
  const at = (kg: number, extra: Partial<WorkoutSet> = {}) => set('db-bench-press', 12, kg, { rir: 2, implements: 1, ...extra });
  const a = startFor([done('2030-01-07', [at(22), at(22), at(22)])], p, { kind: 'dumbbell', unit: 'kg' });
  assert.equal(a.advice.kind, 'increase');
  assert.equal(a.advice.nextKg, 24, 'the next dumbbell (2 kg), not 2.5 kg plates');
  assert.equal(a.planned.workKg, 24);
});

test('start weight: only sets on the machine in use count; a set on another machine is not history here', () => {
  const p = rx('db-bench-press', { maxReps: 12 });
  const machineA: EquipmentProfile = { id: 'A', name: 'A', kind: 'stack', weights: { from: 5, to: 120, step: 5 }, createdAt: '' };
  const at = (kg: number, profileId?: string) => set('db-bench-press', 12, kg, { rir: 2, profileId });
  // Last week on machine B at 40 kg; the week before on machine A at 100 kg.
  const history = [done('2030-01-01', [at(100, 'A'), at(100, 'A'), at(100, 'A')]), done('2030-01-08', [at(40, 'B'), at(40, 'B'), at(40, 'B')])];
  const onA = startFor(history, p, { kind: 'stack', unit: 'kg', use: { profileId: 'A', includesEarlier: false }, profile: machineA });
  assert.equal(onA.advice.nextKg, 105, 'from machine A\'s own 100 kg, a step of machine A');
  // No machine chosen: sets logged on a machine do not count either.
  const none = startFor([...history, done('2029-12-20', [at(60), at(60), at(60)])], p, { kind: 'stack', unit: 'kg' });
  assert.equal(none.advice.nextKg, 62.5);
});

test('start weight: the same exercise twice keeps two histories (the instance, by occurrence or place)', () => {
  const heavy = rx('db-bench-press', { occurrence: 'heavy', minReps: 6, maxReps: 8 });
  const pump = rx('db-bench-press', { occurrence: 'pump', minReps: 12, maxReps: 15 });
  const s = done('2030-01-07', [
    set('db-bench-press', 8, 30, { rir: 2, instanceId: 'heavy' }), set('db-bench-press', 8, 30, { rir: 2, instanceId: 'heavy' }), set('db-bench-press', 8, 30, { rir: 2, instanceId: 'heavy' }),
    set('db-bench-press', 15, 16, { rir: 2, instanceId: 'pump' }), set('db-bench-press', 15, 16, { rir: 2, instanceId: 'pump' }), set('db-bench-press', 15, 16, { rir: 2, instanceId: 'pump' }),
  ], [heavy, pump]);
  assert.equal(startFor([s], heavy, { kind: 'dumbbell', unit: 'kg' }).advice.nextKg, 32);
  // The pump instance's own 16 kg (not the heavy 30 kg); 16 → 18 kg is over 10%, so it builds reps first.
  const light = startFor([s], pump, { kind: 'dumbbell', unit: 'kg', place: 1 }).advice;
  assert.equal(light.nextKg, 16);
  assert.match(light.basis, /^Last time 16 kg × 15/);
});

test('start weight: a machine step bigger than 10% stays on the machine\'s weights', () => {
  const p = rx('db-bench-press', { maxReps: 12 });
  const at = (kg: number) => set('db-bench-press', 12, kg, { rir: 2, profileId: 'M' });
  const m = startFor([done('2030-01-07', [at(3.75), at(3.75), at(3.75)])], p, { kind: 'stack', unit: 'kg', use: { profileId: 'M', includesEarlier: false }, profile: { id: 'M', name: 'M', kind: 'stack', weights: { list: [3.75, 5, 7.5] }, createdAt: '' } });
  // 3.75 → 5 kg is +33%: predicted reps at 5 kg are under the range, so stay at 3.75 kg and build reps first.
  assert.equal(m.advice.kind, 'reps');
  assert.equal(m.advice.nextKg, 3.75);
  assert.match(m.advice.basis, /5 kg, is 33.3% heavier/); // SET-07
});

test('steps: every kind is named from STEP_LABEL in the plan lines', () => {
  const kinds: StepKind[] = ['drop', 'restPause', 'myoRep', 'partials'];
  for (const kind of kinds) {
    const e: Extension = { id: `e-${kind}`, kind, maxReps: 10, rir: 1, restBeforeSeconds: kind === 'drop' || kind === 'partials' ? 0 : 15, optional: false, ...(kind === 'drop' ? { loadPercent: 75 } : {}) } as Extension;
    const [line] = stepLines([e]);
    assert.ok(line.text.toLowerCase().includes(STEP_LABEL[kind].name.toLowerCase()), `${kind}: ${line.text}`);
  }
  const [drop] = stepLines([{ id: 'd', kind: 'drop', maxReps: 15, rir: 1, restBeforeSeconds: 0, optional: false, loadPercent: 75 } as Extension]);
  assert.match(drop.text, /−25% \(75% of the weight before\)/);
});

test('coaching: the app suggests only after two hard sets in a row, never on an unknown RIR or without a target', () => {
  const t = { rir: 2 };
  assert.equal(appSuggestion({ rir: 2, target: t }, { rir: 0 }, t, 'x', new Set()), null, 'one hard set alone');
  assert.equal(appSuggestion({ rir: 0, target: t }, { rir: null }, t, 'x', new Set()), null, 'RIR not given');
  assert.equal(appSuggestion({ rir: null, target: t }, { rir: 0 }, t, 'x', new Set()), null, 'the set before had no RIR');
  assert.equal(appSuggestion({ rir: 0, target: t }, { rir: 0 }, null, 'x', new Set()), null, 'no target');
  const s = appSuggestion({ rir: 0, target: t }, { rir: 0 }, t, 'x', new Set());
  assert.equal(s?.amount, -5);
  assert.equal(appSuggestion({ rir: 0, target: t }, { rir: 0 }, t, 'x', new Set(['app:repeated-effort:x'])), null, 'once per exercise');
});

test('fatigue numbers: steps are not sets in the rep drop, fatigue index and effort summary (third review M2)', () => {
  const sets = [set('db-bench-press', 10, 50), set('db-bench-press', 9, 50), set('db-bench-press', 8, 50), set('db-bench-press', 3, 50, { technique: 'restPause' }), set('db-bench-press', 6, 37.5, { technique: 'drop' })];
  assert.deepEqual(repDrop(sets), { first: 10, last: 8, percent: -20 }, 'the mini-set and the drop are left out');
  assert.equal(Math.round(fatigueIndex(sets)!), 20);
  const e = effortSummary(sets);
  assert.equal(e.sets, 3);
  assert.equal(e.reps, 27, 'reps of the same three sets');
  assert.equal(totalReps(sets), 36, 'every rep done, steps included, as volume counts them (fourth review M1)');
});

test('"fed by" leaves out an exercise coverage counts as unknown (no muscle map)', () => {
  const unmapped = all.find((e) => !muscleMap(e) && (e.primary.length || e.secondary.length));
  if (!unmapped) return; // every exercise is mapped: nothing to compare
  const s = [done('2030-01-07', [set(unmapped.id, 10, 20)])];
  const c = coverage(s, [], '2030-01-07', '2030-01-13', byId, 'actual');
  assert.ok(c.unknown.exercises.includes(unmapped.id));
  for (const r of [...unmapped.primary, ...unmapped.secondary]) assert.deepEqual(feedersOf(s, '2030-01-07', '2030-01-13', byId, 'actual', r), []);
});

test('groups: the rest after a round has one rule, for the timer and the screen (C26)', async () => {
  const { roundRest } = await import('./planV2.ts');
  const a = rx('curl', { sets: 3, restSeconds: 15 });
  assert.equal(roundRest({ roundRestSeconds: 120 }, a, 0), 120, 'the group\'s own round rest');
  assert.equal(roundRest({ roundRestSeconds: 0 }, a, 1), 15, 'else the finishing member\'s rest');
  assert.equal(roundRest(undefined, rx('pushdown', { sets: 2, restSeconds: 90 }), 5), 90, 'a version 1 superset, set index past the end');
});
