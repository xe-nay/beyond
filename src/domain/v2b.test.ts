// Beyond 2.0, second phase: exercise instances, every set technique, equipment profiles and big weight
// steps, unknown RIR, training blocks, and the published schemas against the app's own reader.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseTrainingFile } from './importer.ts';
import { chainAt, groupLabel, readPatch, writeSet } from './planV2.ts';
import { belongs, dropFromPlan, keyOf, movePlan, newKey, ordinal, sameInstance, setsOf, stepLines, stepWeight, stopsAfter } from './steps.ts';
import { above, comparable, readList, snapTo, stepFrom, weightsOf } from './equipment.ts';
import { liveAim, previousInstanceSets, startWeight, sessionLeft, straight, warmupAhead } from './calc.ts';
import { metricsOf, suggest } from './rules.ts';
import { adjust, applyBlock, blockEnd, newBlock, releaseBlock, weekIndex } from './mesocycle.ts';
import { buildCoachExport, planSnapshot } from './coachExport.ts';
import type { EquipmentProfile, Exercise, Prescription, Session, WorkoutSet } from './types.ts';
import { syntheticPlan } from './syntheticPlan.ts';

const all: Exercise[] = JSON.parse(readFileSync(new URL('../data/exercises.json', import.meta.url), 'utf8'));
const byId = Object.fromEntries(all.map((e) => [e.id, e]));
const empty = { sessions: [] as Session[], cardio: [] };
const START = '2030-01-07';
const plan = (): any => syntheticPlan(START);
const read = (file: unknown, existing = empty) => parseTrainingFile(JSON.stringify(file), all, existing);
let n = 0;
const set = (exerciseId: string, reps: number, loadKg: number, extra: Partial<WorkoutSet> = {}): WorkoutSet => ({ id: `s${n++}`, exerciseId, reps, loadKg, rir: 1, warmup: false, completedAt: '2030-01-07T10:00:00Z', restSeconds: null, ...extra });
const done = (date: string, p: Prescription[], sets: WorkoutSet[]): Session => ({ id: `d-${date}-${n++}`, programId: null, dayId: null, name: 'Done', date, plan: p, sets, startedAt: `${date}T10:00:00Z`, finishedAt: `${date}T11:00:00Z`, sessionRpe: null, notes: '' });

// ---------------------------------------------------------------------------------------------------
// The synthetic plan: every technique imports, runs and comes back out the same

test('the synthetic plan imports: every technique, the same exercise twice, groups, holds, one side', () => {
  const r = read(plan());
  assert.deepEqual(r.errors, []);
  assert.equal(r.sessions.length, 2);
  assert.equal(r.cardio.length, 1);
  const upper = r.sessions.find((s) => s.name.startsWith('Upper'))!;
  // Two instances of the same catalog exercise, each with its own key and sets.
  const presses = upper.plan.filter((p) => p.exerciseId === 'incline-db-press');
  assert.deepEqual(presses.map(keyOf), ['press-heavy', 'press-pump']);
  assert.deepEqual(presses.map((p) => p.sets), [3, 2]);
  assert.equal(ordinal(upper.plan, upper.plan.indexOf(presses[1])), 1);
  // Steps: rest-pause, a cluster as 3 bouts, myo-reps as 4 mini-sets with a stop rule, a mechanical drop, drops and partials.
  const steps = (id: string) => upper.plan.find((p) => p.occurrence === id)!.setPlan!.flatMap((t) => t.extensions ?? []);
  assert.deepEqual(steps('row').map((e) => e.kind), ['restPause']);
  assert.deepEqual(steps('pullup').map((e) => [e.kind, e.id, e.series?.of]), [['cluster', 'pullup-bouts-1', 3], ['cluster', 'pullup-bouts-2', 3], ['cluster', 'pullup-bouts-3', 3]]);
  assert.deepEqual(steps('press-pump').map((e) => [e.kind, e.stopBelowReps, e.restBeforeSeconds]), Array(4).fill(['myoRep', 3, 5]));
  assert.deepEqual(steps('chest-machine').map((e) => [e.kind, e.variant]), [['mechanicalDrop', 'close grip']]);
  assert.deepEqual(steps('raise').map((e) => e.kind), ['drop', 'drop', 'partials']);
  // Tempo on the back-offs; the top set has none.
  assert.deepEqual(presses[0].setPlan!.map((t) => t.tempo ?? null), [null, '3-1-1-0', '3-1-1-0']);
  // The superset keeps the plan's own ids.
  assert.deepEqual(upper.groups![0].members, ['curl', 'pushdown']);
  const lower = r.sessions.find((s) => s.name.startsWith('Lower'))!;
  const q = (id: string) => lower.plan.find((p) => p.occurrence === id)!;
  assert.deepEqual(q('split-squat').unilateral, { startSide: 'weaker', sideRestSeconds: 30 });
  assert.equal(q('leg-ext').setPlan![1].rom, 'lengthenedPartial');
  assert.equal(q('leg-ext').progression, 'double');
  assert.deepEqual(q('plank').setPlan![0].hold, { minSeconds: 30, maxSeconds: 45 });
  assert.equal(q('plank').setPlan![0].minReps, 1);
  // Time left counts holds by their seconds and the side rests.
  assert.ok(sessionLeft(lower.plan, []) > sessionLeft(lower.plan.filter((p) => p.occurrence !== 'split-squat'), []) + 2 * 30);
});

test('the export gives back an editable plan that imports to the same plan (round trip)', () => {
  const r = read(plan());
  const files = { [r.source!.id]: { ...r.source!, at: '2030-01-01T00:00:00Z' } };
  const snap = planSnapshot(r.sessions, r.cardio, START, '2030-01-20', files, byId);
  const again = read({ ...snap, id: 'synthetic-all-techniques', revision: 2 });
  assert.deepEqual(again.errors, []);
  const strip = (s: Session[]) => s.map((x) => x.plan.map((p) => ({ ...p })));
  assert.deepEqual(strip(again.sessions), strip(r.sessions));
  assert.deepEqual(again.sessions.map((s) => s.groups ?? null), r.sessions.map((s) => s.groups ?? null));
  // A written set reads back as the same set.
  for (const s of r.sessions) for (const p of s.plan) for (const t of p.setPlan ?? []) assert.ok(writeSet(t));
});

test('strict errors for the new set types: what is wrong, where, and what to change', () => {
  const base = plan();
  const ex = (i: number) => base.entries[0].exercises[i];
  // A hold with reps; a tempo that is not four phases; a cluster mixed with a drop; a stop above the
  // reps; a mechanical drop with no variation; partials after a rest.
  ex(0).workingSets[0] = { ...ex(0).workingSets[0], hold: { minSeconds: 30, maxSeconds: 40 } };
  ex(0).workingSets[1].tempo = '3-1-1';
  ex(2).workingSets[0].extensions.push({ id: 'x-drop', type: 'dropSet', loadPercent: 80, restBeforeSeconds: 0, rir: 0, maxReps: 10, optional: true });
  ex(3).workingSets[1].extensions[0].stopBelowReps = 9;
  delete ex(4).workingSets[0].extensions[0].variant;
  ex(5).workingSets[1].extensions[2].restBeforeSeconds = 10;
  const r = read(base);
  const has = (path: string, what: RegExp) => assert.ok(r.errors.some((e) => e.startsWith(path) && what.test(e)), `${path} ${what}: ${r.errors.join('\n')}`);
  has('$.entries[0].exercises[0].workingSets[0].minReps', /nothing with "hold"/);
  has('$.entries[0].exercises[0].workingSets[1].tempo', /eccentric-bottom-concentric-top/);
  has('$.entries[0].exercises[2].workingSets[0].extensions', /cluster on its own/);
  has('$.entries[0].exercises[3].workingSets[1].extensions[0].stopBelowReps', /at most maxReps/);
  has('$.entries[0].exercises[4].workingSets[0].extensions[0].variant', /required/);
  has('$.entries[0].exercises[5].workingSets[1].extensions[2].restBeforeSeconds', /0 for partials/);
  assert.equal(r.sessions.length, 0);
});

test('patches add and remove whole series by their id', () => {
  const r = read(plan());
  const planFiles = { [r.source!.id]: { ...r.source!, at: '2030-01-01T00:00:00Z' } };
  const add = readPatch(JSON.stringify({ format: 'beyond-training-patch', version: 1, programId: 'synthetic-all-techniques', baseRevision: 1, operations: [
    { operation: 'addExtension', entryId: 'upper', exerciseId: 'row', setId: 'row-1', extension: { id: 'row-myo', type: 'myoReps', miniSets: 3, restBeforeSeconds: 5, maxReps: 5, rir: 1, optional: true } },
    { operation: 'removeExtension', entryId: 'upper', exerciseId: 'press-pump', setId: 'pump-2', extensionId: 'pump-myo' },
  ] }), all, { sessions: r.sessions, planFiles });
  assert.deepEqual(add.errors, []);
  const up = add.sessions[0];
  assert.deepEqual(up.plan.find((p) => p.occurrence === 'row')!.setPlan![0].extensions!.map((e) => e.id), ['row-myo-1', 'row-myo-2', 'row-myo-3']);
  assert.equal(up.plan.find((p) => p.occurrence === 'press-pump')!.setPlan![1].extensions, undefined);
  assert.match(add.changes[0].detail, /Myo-reps × 3/);
});

// ---------------------------------------------------------------------------------------------------
// Instances

test('instances: each place of an exercise keeps its own sets; sets logged before instances belong to the first', () => {
  const p: Prescription[] = [
    { exerciseId: 'x', occurrence: 'heavy', sets: 2, minReps: 5, maxReps: 6, rir: 1, restSeconds: 180, loadKg: null },
    { exerciseId: 'y', sets: 2, minReps: 8, maxReps: 12, rir: 2, restSeconds: 120, loadKg: null },
    { exerciseId: 'x', occurrence: 'light', sets: 2, minReps: 12, maxReps: 15, rir: 2, restSeconds: 90, loadKg: null },
  ];
  const sets = [set('x', 5, 100, { instanceId: 'heavy' }), set('x', 12, 70, { instanceId: 'light' }), set('x', 6, 100), set('y', 10, 50), set('x', 6, 100, { instanceId: 'gone' })];
  const s = { plan: p, sets };
  assert.deepEqual(setsOf(s, 0).map((x) => x.loadKg), [100, 100, 100]); // keyed, legacy, unknown key
  assert.deepEqual(setsOf(s, 2).map((x) => x.loadKg), [70]);
  assert.equal(belongs(sets[1], p, 0), false);
  assert.equal(newKey(p, 'x'), undefined); // 'x' itself is free: no extra key needed
  assert.equal(newKey(p, 'y'), 'y#2');
  assert.equal(newKey([{ ...p[1] }], 'y'), 'y#2');
  // Last time's sets of the same instance: by key, else by place among the exercise's entries.
  const last = done('2030-01-01', [{ ...p[0], occurrence: 'a' }, { ...p[2], occurrence: 'b' }], [set('x', 5, 95, { instanceId: 'a' }), set('x', 14, 65, { instanceId: 'b' })]);
  assert.deepEqual(sameInstance(last, p[2], 1).map((x) => x.loadKg), [65]);
  assert.deepEqual(previousInstanceSets([last], p[0], 0).map((x) => x.loadKg), [95]);
  // Start weights from each instance's own history: the light one never borrows the heavy one's.
  const heavy = startWeight(p[0], [last], 2.5, false, undefined, { pick: (x) => sameInstance(x, p[0], 0) });
  const light = startWeight(p[2], [last], 2.5, false, undefined, { pick: (x) => sameInstance(x, p[2], 1) });
  assert.match(heavy.basis, /95 kg/);
  assert.match(light.basis, /65 kg/);
  // Warm-ups ahead and time left work per instance.
  const live: Session = { ...done(START, p, [set('x', 5, 100, { instanceId: 'heavy' })]), finishedAt: null };
  assert.equal(warmupAhead({ ...live, plan: p.map((x) => ({ ...x, warmupSets: 1 })) }, 2, [])?.n, 1);
  assert.equal(warmupAhead({ ...live, plan: p.map((x) => ({ ...x, warmupSets: 1 })) }, 0, []), null);
});

// ---------------------------------------------------------------------------------------------------
// Steps

test('steps: drops round to the equipment, other steps keep the weight, myo-reps stop under their floor', () => {
  const snap = (kg: number) => Math.round(kg / 2.5) * 2.5;
  assert.equal(stepWeight(40, { kind: 'drop', loadPercent: 75 }, snap, 2.5), 30);
  assert.equal(stepWeight(5, { kind: 'drop', loadPercent: 90 }, snap, 2.5), 2.5); // rounds to the same: next lighter
  assert.equal(stepWeight(2.5, { kind: 'drop', loadPercent: 90 }, snap, 2.5), null); // nothing lighter
  for (const kind of ['restPause', 'myoRep', 'cluster', 'partials', 'mechanicalDrop'] as const) assert.equal(stepWeight(40, { kind }, snap, 2.5), 40);
  assert.equal(stepWeight(40, { kind: 'mechanicalDrop', loadPercent: 80 }, snap, 2.5), 32.5);
  const myo = { id: 'm-1', kind: 'myoRep' as const, restBeforeSeconds: 5, rir: 1, maxReps: 5, optional: true, stopBelowReps: 3 };
  assert.equal(stopsAfter(myo, 2), true);
  assert.equal(stopsAfter(myo, 3), false);
  const r = read(plan());
  const pump = r.sessions[0].plan.find((p) => p.occurrence === 'press-pump')!;
  assert.equal(chainAt(pump, 1).length, 4);
  assert.equal(stepLines(chainAt(pump, 1)).map((y) => y.text).join('; '), 'Myo-reps × 4 · 5 s between · same weight · up to 5 each, stop under 3 · RIR 1');
  // A version 1 technique still runs as before.
  assert.deepEqual(chainAt({ exerciseId: 'x', sets: 3, minReps: 8, maxReps: 12, rir: 1, restSeconds: 90, loadKg: null, technique: { kind: 'drop', count: 2, dropPercent: 20, on: 'last' } }, 2).map((e) => [e.kind, e.loadPercent]), [['drop', 80], ['drop', 80]]);
});

// ---------------------------------------------------------------------------------------------------
// Equipment and big steps

const cable: EquipmentProfile = { id: 'cable-l', name: 'Cable left', kind: 'stack', weights: { from: 2.5, to: 50, step: 2.5, addOns: [1.25] }, createdAt: '2030-01-01T00:00:00Z' };
const rack: EquipmentProfile = { id: 'db', name: 'Dumbbells', kind: 'dumbbells', weights: { list: [2, 4, 6, 8, 10, 12.5, 15, 17.5, 20] }, createdAt: '2030-01-01T00:00:00Z' };

test('equipment: the weights a machine has, snapping, steps, and which sets compare', () => {
  assert.deepEqual(weightsOf(cable).slice(0, 5), [2.5, 3.75, 5, 6.25, 7.5]);
  assert.equal(snapTo(rack, 11), 10); // a tie goes to the lighter weight
  assert.equal(snapTo(rack, 11.3), 12.5);
  assert.equal(above(rack, 10), 12.5);
  assert.equal(above(rack, 20), null);
  assert.equal(stepFrom(rack, 4), 2);
  assert.deepEqual(readList('2, 4, 6,5 ; 8'), [2, 4, 6.5, 8]);
  assert.equal(comparable({ profileId: 'cable-l' }, { profileId: 'cable-l', includesEarlier: false }), true);
  assert.equal(comparable({ profileId: 'other' }, { profileId: 'cable-l', includesEarlier: true }), false);
  assert.equal(comparable({}, { profileId: 'cable-l', includesEarlier: true }), true);
  assert.equal(comparable({}, { profileId: 'cable-l', includesEarlier: false }), false);
  assert.equal(comparable({ profileId: 'cable-l' }, undefined), false);
});

test('big steps (A35): never forced; predicted reps decide between offering it and building reps first', () => {
  const p: Prescription = { exerciseId: 'raise', sets: 3, minReps: 10, maxReps: 15, rir: 1, restSeconds: 90, loadKg: null };
  const hist = (sets: WorkoutSet[]) => [done('2030-01-01', [p], sets)];
  const up = (kg: number) => above(rack, kg);
  // 10 kg × 15, 15 @1 on dumbbells that go 10 → 12.5 (+25%): 16 possible → e1 15.3 → about 6 reps at 12.5: build reps first.
  const a = startWeight(p, hist([set('raise', 15, 10), set('raise', 15, 10)]), 2.5, false, (kg) => snapTo(rack, kg), { up });
  assert.equal(a.kind, 'extend');
  assert.equal(a.kg, 10);
  assert.ok(a.reps! > 15 && a.reps! <= 30);
  // Far past the range: the bigger weight should still give the range, so it is offered to confirm.
  const b = startWeight(p, hist([set('raise', 26, 10), set('raise', 25, 10)]), 2.5, false, (kg) => snapTo(rack, kg), { up });
  assert.equal(b.kind, 'confirm');
  assert.equal(b.kg, 10); // filled in: the weight you have; the bigger one only when you choose it
  assert.equal(b.upKg, 12.5);
  assert.ok(b.reps! >= 10);
  // Without RIR the prediction is a lower bound and says so.
  const c = startWeight(p, hist([set('raise', 15, 10, { rir: null }), set('raise', 15, 10, { rir: null })]), 2.5, false, (kg) => snapTo(rack, kg), { up });
  assert.equal(c.kind, 'extend');
  assert.match(c.basis, /perhaps|log RIR/);
  // A small step is taken as before (40 → 42.5, +6%).
  const q: Prescription = { exerciseId: 'row', sets: 3, minReps: 8, maxReps: 12, rir: 2, restSeconds: 120, loadKg: null };
  assert.equal(startWeight(q, [done('2030-01-01', [q], [set('row', 12, 40, { rir: 2 }), set('row', 12, 40, { rir: 2 }), set('row', 12, 40, { rir: 2 })])]).kg, 42.5);
  // Progression rules: reps-only keeps the weight; fixed never suggests.
  const topped = [done('2030-01-01', [q], [set('row', 12, 40, { rir: 3 }), set('row', 12, 40, { rir: 3 })])];
  assert.equal(startWeight({ ...q, progression: 'reps' }, topped).kg, 40);
  assert.match(startWeight({ ...q, progression: 'fixed' }, topped).basis, /fixed/);
  assert.equal(startWeight({ ...q, progression: 'double' }, topped).kg, 42.5);
});

// ---------------------------------------------------------------------------------------------------
// Unknown RIR

test('unknown RIR is never replaced by the planned RIR', () => {
  const q: Prescription = { exerciseId: 'row', sets: 3, minReps: 8, maxReps: 12, rir: 2, restSeconds: 120, loadKg: null };
  const unknown = (reps: number) => set('row', reps, 40, { rir: null, rirUnknown: true });
  const w = startWeight(q, [done('2030-01-01', [q], [unknown(10), unknown(10), unknown(9)])]);
  assert.equal(w.kg, 40);
  assert.match(w.basis, /no RIR logged: judged by reps only/);
  // Mixed: the rated set gives the estimate; the unknown ones are only reps.
  const mixed = startWeight(q, [done('2030-01-01', [q], [set('row', 10, 40, { rir: 2 }), unknown(10)])]);
  assert.match(mixed.basis, /1 set without RIR judged by reps only/);
  // The live suggestion skips unrated sets; rules do not fire on a missing value.
  assert.equal(liveAim([unknown(10)], [], 10, 2), null);
  const m = metricsOf({ reps: 10, rir: null }, { minReps: 8, maxReps: 12, rir: 2 });
  assert.equal(m.actualRir, null);
  assert.equal(m.rirBelowTarget, null);
  assert.deepEqual(suggest([{ id: 'r', when: { metric: 'rirBelowTarget', op: '>=', value: 0 }, then: { action: 'addRestSeconds', amount: 30 } }], m, { exerciseId: 'row' }, new Set()), []);
});

// ---------------------------------------------------------------------------------------------------
// Training blocks

test('training blocks: weekly sets and RIR, deload, priorities; applied from the plan as imported, history never touched', () => {
  const r = read(plan());
  const upper = r.sessions[0];
  const b = newBlock('blk', 'Block', '2030-01-07', 4, true);
  b.weeks[0] = { setsDelta: 1, rirDelta: 0, deload: false };
  b.weeks[1] = { setsDelta: 1, rirDelta: -1, deload: false };
  b.priorities['incline-db-curl'] = 'optional';
  b.progression = 'double';
  const later = (s: Session, days: number, id: string): Session => { const d = new Date(`${s.date}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + days); return { ...s, id, date: d.toISOString().slice(0, 10) }; };
  const w1 = upper;
  const w2 = later(upper, 7, 'w2');
  const w4 = later(upper, 21, 'w4');
  const logged = { ...later(upper, 14, 'w3'), startedAt: '2030-01-21T10:00:00Z', sets: [set('incline-db-press', 8, 30)] };
  assert.equal(weekIndex(b, '2030-01-13'), 0);
  assert.equal(weekIndex(b, '2030-01-14'), 1);
  assert.equal(blockEnd(b), '2030-02-03');
  const out = applyBlock([w1, w2, logged, w4], b, '2030-01-07');
  assert.deepEqual(out.sessions.map((s) => s.id), [w1.id, 'w2', 'w4']); // the logged one is left alone
  const heavy = (s: Session) => s.plan.find((p) => p.occurrence === 'press-heavy')!;
  assert.equal(heavy(out.sessions[0]).sets, 4);
  assert.equal(heavy(out.sessions[0]).setPlan!.length, 4);
  assert.equal(heavy(out.sessions[0]).setPlan![3].id, 'press-b2-b4'); // the extra set copies the last under a new id
  assert.equal(heavy(out.sessions[1]).setPlan![0].rir, 0); // week 2: RIR −1
  assert.equal(heavy(out.sessions[0]).progression, 'double');
  // Deload week: half the sets, RIR +2, optional steps and exercises left out; groups that lose a member break up.
  const d = out.sessions[2];
  assert.equal(heavy(d).sets, 2);
  assert.equal(heavy(d).setPlan![0].rir, 3);
  assert.equal(d.plan.some((p) => p.occurrence === 'curl'), false);
  assert.equal(d.groups, undefined);
  const raise = upper.plan.find((p) => p.occurrence === 'raise')!;
  const kept = adjust({ ...raise, setPlan: [raise.setPlan![1]], sets: 1 }, { setsDelta: 0, rirDelta: 0, deload: true }, undefined, 'rir')!;
  assert.deepEqual(kept.setPlan![0].extensions!.map((e) => e.id), ['raise-d1']); // the optional drop and partials go
  // Applying again never stacks: always from the imported plan.
  const twice = applyBlock(out.sessions, b, '2030-01-07');
  assert.deepEqual(twice.sessions.map((s) => s.plan), out.sessions.map((s) => s.plan));
  // A partial revision from a later date leaves the earlier weeks as they were.
  const part = applyBlock([w1, w2, w4], { ...b, weeks: b.weeks.map((w) => ({ ...w, setsDelta: 2 })) }, '2030-01-14');
  assert.deepEqual(part.sessions.map((s) => s.id), ['w2', 'w4']);
  // Released: back to the plan as imported.
  assert.deepEqual(releaseBlock(out.sessions[0]).plan, w1.plan);
  assert.equal(releaseBlock(logged), logged);
});

// ---------------------------------------------------------------------------------------------------
// The coach export carries the new data

test('coach export: instances, holds, unknown RIR, steps, equipment and blocks, still against its schema', async () => {
  const { default: Ajv2020 } = await import('ajv/dist/2020.js');
  const schema = JSON.parse(readFileSync(new URL('../../docs/beyond-v2/schemas/coach-export-v1.schema.json', import.meta.url), 'utf8'));
  const r = read(plan());
  const upper = r.sessions[0];
  const logged: Session = { ...upper, startedAt: '2030-01-07T10:00:00Z', finishedAt: '2030-01-07T11:00:00Z', sets: [
    set('incline-db-press', 7, 30, { instanceId: 'press-heavy', target: { setId: 'press-top', kind: 'topSet', minReps: 6, maxReps: 8, rir: 1 }, profileId: 'db' }),
    set('incline-db-press', 9, 25, { instanceId: 'press-heavy', rir: null, rirUnknown: true, target: { setId: 'press-b1', kind: 'backOff', minReps: 8, maxReps: 10, rir: 2, tempo: '3-1-1-0' } }),
    set('incline-db-press', 4, 20, { instanceId: 'press-pump', technique: 'myoRep', target: { kind: 'extension', minReps: 1, maxReps: 5, rir: 1, extensionId: 'pump-myo-1' } }),
    set('chest-press-machine', 6, 40, { technique: 'mechanicalDrop', variant: 'close grip' }),
    set('plank', 0, 0, { seconds: 42, target: { setId: 'plank-1', kind: 'working', minReps: 1, maxReps: 1, rir: 2, holdSeconds: [30, 45] } }),
  ] };
  const x = buildCoachExport({ profile: { name: 'Private', unit: 'kg', goal: 'hypertrophy', experience: 'intermediate', days: 4, minutes: 60, equipment: ['dumbbell'], sex: null, birthYear: null, heightCm: null, onboarded: true },
    sessions: [logged, r.sessions[1]], cardio: r.cardio, body: [], checks: [], entries: [], planFiles: { [r.source!.id]: { ...r.source!, at: '2030-01-01T00:00:00Z' } }, exercises: all,
    equipmentProfiles: [rack], profileUse: { 'incline-db-press': { profileId: 'db', includesEarlier: true } }, blocks: [newBlock('b', 'Block', START, 4, true)] },
  '2030-01-01', '2030-01-20', ['plans', 'workouts', 'coverage'], new Date('2030-01-08T00:00:00Z')) as any;
  const sets = x.sessions[0].sets;
  assert.equal(sets[0].exerciseInstanceId, 'press-heavy');
  assert.equal(sets[1].rirStatus, 'notAssessed');
  assert.equal(sets[1].target.tempo, '3-1-1-0');
  assert.equal(sets[2].type, 'myoRep');
  assert.equal(sets[3].variant, 'close grip');
  assert.equal(sets[4].holdSeconds, 42);
  assert.deepEqual(x.equipment[0].availableKg, [2, 4, 6, 8, 10, 12.5, 15, 17.5, 20]);
  assert.equal(x.equipment[0].usedFor[0].exerciseId, 'incline-db-press');
  assert.equal(JSON.stringify(x).includes('Private'), false);
  const ajv = new Ajv2020({ allErrors: true, strict: false });
  const ok = ajv.validate(schema, x);
  assert.ok(ok, JSON.stringify(ajv.errors?.slice(0, 5)));
});

// ---------------------------------------------------------------------------------------------------
// The published schemas against the app's own reader

/**
 * Every altered copy of a document: each value swapped for values on and past its limits and for
 * wrong types, each field removed, an unknown field added to each object. Deterministic.
 */
function mutants(doc: unknown): { path: string; doc: unknown }[] {
  const out: { path: string; doc: unknown }[] = [];
  const NUMS = [-1, 0, 0.5, 1, 2, 3, 4, 5, 6, 8, 9, 10, 11, 15, 20, 29, 30, 31, 50, 51, 60, 61, 95, 96, 100, 101, 180, 181, 200, 201, 366, 600, 601, 2000, 2001, 1_000_001];
  const STRS = ['', 'x', '-bad id', 'X'.repeat(101), 'X'.repeat(201), 'X'.repeat(2001), '3-1-1-0', '3-1-1', '2030-13-45', '2030-02-30', 'Plank', 'Not An Exercise'];
  const OTHER = [null, true, [], {}];
  const at = (root: any, path: (string | number)[], fn: (parent: any, key: string | number) => void) => {
    const copy = JSON.parse(JSON.stringify(root));
    let o = copy;
    for (const k of path.slice(0, -1)) o = o[k];
    fn(o, path[path.length - 1]);
    return copy;
  };
  const walk = (v: any, path: (string | number)[]) => {
    const name = path.join('.');
    if (path.length) {
      const values = typeof v === 'number' ? [...NUMS, ...OTHER, '5'] : typeof v === 'string' ? [...STRS, ...OTHER, 5] : typeof v === 'boolean' ? [!v, ...OTHER, 'true', 0] : [...OTHER, 'x', 5];
      for (const x of values) out.push({ path: `${name} = ${JSON.stringify(x)?.slice(0, 20)}`, doc: at(doc, path, (o, k) => { o[k] = x; }) });
      if (!Array.isArray(v) || v.length) out.push({ path: `${name} removed`, doc: at(doc, path, (o, k) => { if (Array.isArray(o)) o.splice(Number(k), 1); else delete o[k]; }) });
    }
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      out.push({ path: `${name}.unknownField`, doc: path.length ? at(doc, path, (o, k) => { o[k] = { ...o[k], unknownField: 1 }; }) : { ...(doc as object), unknownField: 1 } });
      for (const k of Object.keys(v)) walk(v[k], [...path, k]);
    } else if (Array.isArray(v)) v.forEach((x, i) => walk(x, [...path, i]));
  };
  walk(doc, []);
  return out;
}

// What only the app can check (a schema cannot): exact catalog names, references to earlier sets,
// ids used once, ranges in order, groups in order and with matching rounds, a cluster alone, the step
// count after series are written out, real calendar dates, what the cardio decoder can run, revisions.
const APP_ONLY = [
  /exact catalog exercise name/, /catalog exercise id/, /same exercise as the name/, /earlier (working )?set/, /not the set itself/,
  /not used (twice|elsewhere|by another)/, /a unique id/, /at least minReps/, /at least minSeconds/, /at most maxReps/,
  /listed one after another/, /working sets \(one per round\)/, /in one group only/, /id of an exercise in this entry/,
  /cluster on its own/, /at most 10 steps/, /a date as YYYY-MM-DD/, /cardio settings the app can run/, /revision/,
  /an entry of this plan/, /exercise id in that entry/, /working set id of that exercise/, /extension of that set/,
  /an id not used in that entry/, /set of reps \(a hold takes no steps\)/, /same id as the set replaced/, /plan imported in this app/,
  /the activity, such as/,
];

test('schema parity: no plan the app accepts breaks the published schema, and every plan the schema refuses the app refuses too', async () => {
  const { default: Ajv2020 } = await import('ajv/dist/2020.js');
  const ajv = new Ajv2020({ allErrors: false, strict: false });
  const schema = JSON.parse(readFileSync(new URL('../../docs/beyond-v2/schemas/plan-v2.schema.json', import.meta.url), 'utf8'));
  const valid = ajv.compile(schema);
  const base = plan();
  assert.ok(valid(base), JSON.stringify(valid.errors));
  const list = mutants(base);
  const wrong: string[] = [];
  let appOnly = 0;
  for (const m of list) {
    // "version": 1 is a different format, read by the version 1 reader and described by its own guide.
    if ((m.doc as any)?.version === 1) continue;
    const schemaOk = valid(m.doc);
    const errors = read(m.doc).errors;
    if (!errors.length && !schemaOk) wrong.push(`app accepts, schema refuses: ${m.path}: ${JSON.stringify(valid.errors?.[0])}`);
    if (errors.length && schemaOk) {
      const other = errors.filter((e) => !APP_ONLY.some((re) => re.test(e)));
      if (other.length) wrong.push(`schema accepts, app refuses for a reason a schema could say: ${m.path}: ${other[0]}`);
      else appOnly++;
    }
  }
  assert.deepEqual(wrong.slice(0, 8), []);
  assert.ok(list.length > 3000, `${list.length} altered plans`);
  console.log(`schema parity: ${list.length} altered plans; ${appOnly} refused only by the app's own checks`);
});

test('schema parity for patches, against the app reading them on the synthetic plan', async () => {
  const { default: Ajv2020 } = await import('ajv/dist/2020.js');
  const ajv = new Ajv2020({ allErrors: false, strict: false });
  const valid = ajv.compile(JSON.parse(readFileSync(new URL('../../docs/beyond-v2/schemas/patch-v1.schema.json', import.meta.url), 'utf8')));
  const r = read(plan());
  const existing = { sessions: r.sessions, planFiles: { [r.source!.id]: { ...r.source!, at: '2030-01-01T00:00:00Z' } } };
  const base = { format: 'beyond-training-patch', version: 1, programId: 'synthetic-all-techniques', baseRevision: 1, operations: [
    { operation: 'replaceSet', entryId: 'upper', exerciseId: 'row', setId: 'row-2', replacement: { id: 'row-2', type: 'working', load: { mode: 'auto' }, minReps: 6, maxReps: 10, rir: 1, restSeconds: 150, tempo: '2-0-1-0' } },
    { operation: 'addExtension', entryId: 'upper', exerciseId: 'press-heavy', setId: 'press-b2', extension: { id: 'b2-drop', type: 'dropSet', loadPercent: 80, restBeforeSeconds: 0, rir: 0, maxReps: 12, optional: true } },
    { operation: 'removeExtension', entryId: 'upper', exerciseId: 'raise', setId: 'raise-2', extensionId: 'raise-part' },
    { operation: 'replaceExercise', entryId: 'lower', exerciseId: 'leg-ext', replacement: { name: 'Single Leg Extension' }, preservePrescription: true },
  ] };
  assert.ok(valid(base), JSON.stringify(valid.errors));
  assert.deepEqual(readPatch(JSON.stringify(base), all, existing).errors, []);
  const wrong: string[] = [];
  const list = mutants(base);
  for (const m of list) {
    const schemaOk = valid(m.doc);
    const errors = readPatch(JSON.stringify(m.doc), all, existing).errors;
    if (!errors.length && !schemaOk) wrong.push(`app accepts, schema refuses: ${m.path}: ${JSON.stringify(valid.errors?.[0])}`);
    if (errors.length && schemaOk && errors.some((e) => !APP_ONLY.some((re) => re.test(e)))) wrong.push(`schema accepts, app refuses: ${m.path}: ${errors.find((e) => !APP_ONLY.some((re) => re.test(e)))}`);
  }
  assert.deepEqual(wrong.slice(0, 8), []);
  assert.ok(list.length > 800, `${list.length} altered patches`);
});

// ---------------------------------------------------------------------------------------------------
// Muscle taxonomy audit

test('taxonomy: roles with confidence, evidence and verification; stabilizers listed apart, never counted', async () => {
  const { muscleMap, coverage, EVIDENCE, fractional } = await import('./taxonomy.ts');
  // A growth study behind the overhead triceps rule: high, verified, with its emphasis.
  const oh = muscleMap(byId['cable-overhead-tricep-extension'])!.roles.find((r) => r.muscle === 'triceps-long')!;
  assert.deepEqual([oh.role, oh.level, oh.basis, oh.verification, oh.evidence], ['primary', 'high', 'hypertrophy', 'verified', 'maeo2023']);
  assert.match(oh.emphasis!, /overhead/);
  // An activity study behind the incline: moderate, never high.
  const inc = muscleMap(byId['incline-db-press'])!.roles.find((r) => r.muscle === 'chest-clavicular')!;
  assert.deepEqual([inc.level, inc.basis, inc.evidence], ['moderate', 'activation', 'rodriguezRidao2020']);
  // A free-weight squat lists the trunk as stabilizers; they are not sets.
  const sq = muscleMap(byId['f-barbell-full-squat'] ?? all.find((e) => /^barbell (back )?squat$/i.test(e.name) || e.id === 'barbell-squat')!)!;
  const held = sq.roles.filter((r) => r.role === 'stabilizer').map((r) => r.muscle);
  assert.ok(held.includes('rectus-abdominis') && held.includes('obliques'), JSON.stringify(sq.roles));
  const day: Session = { id: 'd', programId: null, dayId: null, name: 'D', date: '2030-01-07', plan: [], sets: [set(all.find((e) => muscleMap(e) === sq || e.name === 'Barbell Squat')?.id ?? 'barbell-squat', 5, 100)], startedAt: '2030-01-07T10:00:00Z', finishedAt: '2030-01-07T11:00:00Z', sessionRpe: null, notes: '' };
  const c = coverage([day], [], '2030-01-06', '2030-01-12', byId);
  const abs = c.byMuscle['rectus-abdominis'];
  if (abs) { assert.equal(abs.direct + abs.secondary, 0); assert.ok(abs.stabilizer >= 1); assert.equal(fractional(abs, 1), 0); }
  assert.equal(c.byRegion.abs?.direct ?? 0, 0);
  // Across the catalog: every verified role names a checked study, no role claims high without a growth
  // study, unknown mappings stay unknown, and no role carries a number (no activation percentages).
  for (const e of all) {
    const m = muscleMap(e);
    for (const r of m?.roles ?? []) {
      if (r.verification === 'verified') assert.ok(r.evidence && EVIDENCE[r.evidence], `${e.id} ${r.muscle}`);
      if (r.level === 'high') assert.equal(EVIDENCE[r.evidence!].measured, 'hypertrophy');
      assert.equal(Object.values(r).some((v) => typeof v === 'number'), false);
    }
  }
  for (const v of Object.values(EVIDENCE)) assert.match(v.id, /PMID \d+|doi:|J Hum Kinet/);
});

// ---------------------------------------------------------------------------------------------------
// Audit gate B: one strength estimate everywhere, honest set counting

test('gate B: 140 × 5 and 130 × 15 give one estimate on every screen (Epley, 10 reps or fewer, no steps)', async () => {
  const { bestSet, strengthTrend, estimateOf, personalRecords, E1RM_MAX_REPS } = await import('./calc.ts');
  const { muscleStrength } = await import('./muscles.ts');
  const lp = 'leg-press';
  const p: Prescription[] = [{ exerciseId: lp, sets: 2, minReps: 5, maxReps: 15, rir: 2, restSeconds: 180, loadKg: null }];
  const a = done('2030-01-01', p, [set(lp, 5, 140, { completedAt: '2030-01-01T10:00:00Z' }), set(lp, 15, 130, { completedAt: '2030-01-01T10:05:00Z' }), set(lp, 20, 100, { technique: 'drop', completedAt: '2030-01-01T10:06:00Z' })]);
  assert.equal(E1RM_MAX_REPS, 10);
  assert.equal(Math.round(estimateOf(a.sets[0])! * 10) / 10, 163.3);
  assert.equal(estimateOf(a.sets[1]), null); // 15 reps: outside the rule (it would read 195)
  assert.equal(estimateOf(a.sets[2]), null); // a drop is a step, not a set
  assert.equal(Math.round(bestSet([a], lp)!.e1rm * 10) / 10, 163.3);
  assert.equal(Math.round(strengthTrend([a], lp)[0].value * 10) / 10, 163.3);
  assert.equal(strengthTrend([a], lp)[0].set.loadKg, 140);
  // Records and the body's performance index use the same estimate.
  const later = done('2030-02-05', p, [set(lp, 5, 145, { completedAt: '2030-02-05T10:00:00Z' })]);
  assert.equal(Math.round(personalRecords([a, later], later)[0].value * 10) / 10, 145); // a heavier set: a weight record
  const ms = muscleStrength([{ ...a, finishedAt: '2030-01-01T11:00:00Z' }, { ...later, finishedAt: '2030-02-05T11:00:00Z' }], byId, Date.parse('2030-02-10T00:00:00Z'));
  const quad = ms.quadriceps.lifts.find((l) => l.exerciseId === lp)!;
  assert.equal(Math.round(quad.before * 10) / 10, 163.3);
  assert.equal(Math.round(quad.after * 10) / 10, 169.2); // 145 × (1 + 5/30)
});

test('a lift trained only above 10 reps charts its top set, never an invented 1RM', async () => {
  const { liftTrend, topSetTrend } = await import('./calc.ts');
  const calf = 'seated-calf-raise';
  const p: Prescription[] = [{ exerciseId: calf, sets: 2, minReps: 15, maxReps: 25, rir: 2, restSeconds: 90, loadKg: null }];
  const a = done('2030-01-01', p, [set(calf, 5, 20, { warmup: true, completedAt: '2030-01-01T10:00:00Z' }), set(calf, 23, 32.5, { completedAt: '2030-01-01T10:02:00Z' }), set(calf, 20, 32.5, { completedAt: '2030-01-01T10:04:00Z' })]);
  const b = done('2030-01-08', p, [set(calf, 18, 35, { completedAt: '2030-01-08T10:02:00Z' }), set(calf, 25, 40, { technique: 'drop', completedAt: '2030-01-08T10:03:00Z' })]);
  const t = liftTrend([{ ...b, finishedAt: '2030-01-08T11:00:00Z' }, { ...a, finishedAt: '2030-01-01T11:00:00Z' }], calf);
  assert.equal(t.kind, 'top');
  assert.deepEqual(t.points.map((x) => [x.date, x.value, x.set.reps]), [['2030-01-01', 32.5, 23], ['2030-01-08', 35, 18]]); // warm-up and drop left out; a tie goes to more reps
  // One set of 10 reps among three workouts: still the top set (one estimate is not a line).
  const c = done('2030-01-15', p, [set(calf, 10, 45, { completedAt: '2030-01-15T10:02:00Z' })]);
  const three = [a, b, c].map((x) => ({ ...x, finishedAt: `${x.date}T11:00:00Z` }));
  assert.equal(liftTrend(three, calf).kind, 'top');
  assert.equal(liftTrend(three, calf).points.length, 3);
  // Estimates in at least half the workouts (and two or more): the chart is the estimate.
  const d4 = done('2030-01-22', p, [set(calf, 8, 47.5, { completedAt: '2030-01-22T10:02:00Z' })]);
  assert.equal(liftTrend([...three, { ...d4, finishedAt: '2030-01-22T11:00:00Z' }], calf).kind, 'e1rm');
  // A first workout of five reps is an estimate, not a top set; two estimates in five workouts are not.
  assert.equal(liftTrend([{ ...c, finishedAt: '2030-01-15T11:00:00Z' }], calf).kind, 'e1rm');
  const e5 = done('2030-01-29', p, [set(calf, 20, 40, { completedAt: '2030-01-29T10:02:00Z' })]);
  const five = [...three, d4, e5].map((x) => ({ ...x, finishedAt: `${x.date}T11:00:00Z` }));
  assert.equal(liftTrend(five, calf).kind, 'top');
  assert.equal(liftTrend(five, calf).points.length, 5);
  assert.deepEqual(topSetTrend([], calf), []);
});

// An exercise the muscle map gives the hamstrings as a helper only.
let muscleMapHelps = (id: string) => false;

test('gate B: 4 direct + 6 helper sets read 4, 7 or 10; a leg press is one Legs set; steps are not sets', async () => {
  const { coverage, fractional, muscleMap } = await import('./taxonomy.ts');
  const { groupSets } = await import('./taxonomy.ts');
  muscleMapHelps = (id) => { const m = muscleMap(byId[id]); return !!m && m.roles.some((r) => r.muscle === 'hamstrings' && r.role === 'secondary') && !m.roles.some((r) => r.muscle === 'hamstrings' && r.role === 'primary'); };
  // 4 sets of a hamstring curl (hamstrings direct) and 6 of a squat (hamstrings, if helping).
  const curl = all.find((e) => e.id === 'seated-leg-curl')!;
  const day = done('2030-01-08', [], [...Array(4)].map(() => set(curl.id, 10, 40)));
  const c = coverage([day], [], '2030-01-06', '2030-01-12', byId);
  const h = c.byRegion.hamstring!;
  assert.equal(h.direct, 4);
  const helperId = all.find((e) => e.secondary.includes('hamstring') && !e.primary.includes('hamstring') && muscleMapHelps(e.id))!.id;
  const both = done('2030-01-09', [], [...Array(6)].map(() => set(helperId, 8, 100)));
  const c2 = coverage([day, both], [], '2030-01-06', '2030-01-12', byId);
  const hh = c2.byRegion.hamstring!;
  assert.deepEqual([hh.direct, hh.secondary], [4, 6]);
  assert.deepEqual([fractional(hh, 0), fractional(hh, 0.5), fractional(hh, 1)], [4, 7, 10]);
  // The radar's Legs group: one leg press set is one Legs set, not 1 + 0.5 per helping leg region.
  const legs = [{ key: 'legs', regions: ['quadriceps', 'hamstring', 'adductors', 'calves', 'tibialis'] as const }];
  const g = groupSets([done('2030-01-10', [], [set('leg-press', 10, 150), set('leg-press', 10, 150, { technique: 'drop' })])], byId, legs.map((x) => ({ ...x, regions: [...x.regions] })));
  assert.equal(g.legs, 1);
});

test('gate B: coverage separates the full week plan, what remains and what was done', async () => {
  const { coverage } = await import('./taxonomy.ts');
  const r = read(plan());
  const [upper, lower] = r.sessions;
  const started = { ...upper, startedAt: '2030-01-07T10:00:00Z', finishedAt: '2030-01-07T11:00:00Z', sets: [set('seated-cable-row', 10, 50, { instanceId: 'row' })] };
  const full = coverage([started, lower], [], '2030-01-06', '2030-01-12', byId, 'planned');
  const remaining = coverage([started, lower], [], '2030-01-06', '2030-01-12', byId, 'remaining');
  const doneC = coverage([started, lower], [], '2030-01-06', '2030-01-12', byId, 'actual');
  const sets = (s: Session) => s.plan.reduce((n, p) => n + p.sets, 0);
  assert.equal(full.workingSets, sets(upper) + sets(lower));
  assert.equal(remaining.workingSets, sets(lower));
  assert.equal(doneC.workingSets, 1);
});

test('app suggestion: one hard set changes nothing; two in a row suggest 5% less; unknown RIR never counts', async () => {
  const { appSuggestion } = await import('./rules.ts');
  const t = { rir: 2 };
  assert.equal(appSuggestion(undefined, { rir: 0 }, t, 'x', new Set()), null);
  assert.equal(appSuggestion({ rir: 2, target: t }, { rir: 0 }, t, 'x', new Set()), null);
  assert.equal(appSuggestion({ rir: null, target: t }, { rir: 0 }, t, 'x', new Set()), null);
  const s = appSuggestion({ rir: 0, target: t }, { rir: 0 }, t, 'x', new Set())!;
  assert.deepEqual([s.source, s.action, s.amount], ['app', 'changeLoadPercent', -5]);
  assert.equal(appSuggestion({ rir: 0, target: t }, { rir: 0 }, t, 'x', new Set(['app:repeated-effort:x'])), null);
});

test('moving an exercise in a running workout keeps each set on the entry it was logged on', () => {
  const p = (exerciseId: string, occurrence?: string): Prescription => ({ exerciseId, sets: 2, minReps: 8, maxReps: 12, rir: 2, restSeconds: 90, loadKg: null, ...(occurrence ? { occurrence } : {}) });
  const set = (id: string, exerciseId: string, instanceId?: string): WorkoutSet => ({ id, exerciseId, ...(instanceId ? { instanceId } : {}), loadKg: 50, reps: 10, rir: 2, warmup: false, completedAt: '2030-01-07T10:00:00Z', restSeconds: null });
  // The bench press twice: the first entry's set has no key (logged before keys), the second's has one.
  const s = { plan: [p('bench-press'), p('row'), p('bench-press', 'bench-press#2')], sets: [set('a', 'bench-press'), set('b', 'row'), set('c', 'bench-press', 'bench-press#2')] };
  const moved = movePlan(s, 2, 0);
  assert.deepEqual(moved.plan.map(keyOf), ['bench-press#2', 'bench-press', 'row']);
  // Set a stays with the first bench press, now second in the list; c with the second.
  assert.deepEqual(setsOf(moved, 1).map((x) => x.id), ['a']);
  assert.deepEqual(setsOf(moved, 0).map((x) => x.id), ['c']);
  assert.deepEqual(setsOf(moved, 2).map((x) => x.id), ['b']);
  // A set logged after the move on the first bench press carries its key (the screen logs instanceId
  // from the entry's occurrence), so it stays there too.
  const first = moved.plan[1];
  assert.equal(first.occurrence, 'bench-press');
  const after = { ...moved, sets: [...moved.sets, set('d', 'bench-press', first.occurrence)] };
  assert.deepEqual(setsOf(after, 1).map((x) => x.id), ['a', 'd']);
  // Out of range: nothing changes.
  assert.equal(movePlan(s, 0, 9).plan, s.plan);
});

test('removing an exercise takes its sets and draft, and a superset left with one member is no longer one', () => {
  const p = (exerciseId: string, superset?: string): Prescription => ({ exerciseId, sets: 2, minReps: 8, maxReps: 12, rir: 2, restSeconds: 90, loadKg: null, ...(superset ? { superset } : {}) });
  const set = (id: string, exerciseId: string): WorkoutSet => ({ id, exerciseId, loadKg: 20, reps: 12, rir: 2, warmup: false, completedAt: '2030-01-07T10:00:00Z', restSeconds: null });
  const s = {
    plan: [p('incline-db-curl', 'arms-pair'), p('cable-overhead-tricep-extension', 'arms-pair'), p('tricep-pushdown')],
    sets: [set('a', 'incline-db-curl'), set('b', 'tricep-pushdown')],
    drafts: { 'incline-db-curl': { kg: 10, reps: 12, rir: null, warmup: false, implements: 2 as const } },
    groups: [{ id: 'arms-pair', type: 'superset' as const, members: ['incline-db-curl', 'cable-overhead-tricep-extension'], rounds: 2, transitionSeconds: 15, roundRestSeconds: 120 }],
    current: 'incline-db-curl',
  };
  const out = dropFromPlan(s, 0);
  assert.deepEqual(out.plan.map((x) => [x.exerciseId, x.superset]), [['cable-overhead-tricep-extension', undefined], ['tricep-pushdown', undefined]]);
  assert.deepEqual(out.sets.map((x) => x.id), ['b']);
  assert.equal(out.groups, undefined);
  assert.equal(out.drafts?.['incline-db-curl'], undefined);
  assert.equal(out.current, undefined);
  // A giant set of three keeps its group with two left.
  const three = { ...s, plan: [...s.plan.slice(0, 2), p('hammer-curl', 'arms-pair'), s.plan[2]], groups: [{ ...s.groups[0], members: [...s.groups[0].members, 'hammer-curl'] }] };
  const left = dropFromPlan(three, 0);
  assert.deepEqual(left.groups?.[0].members, ['cable-overhead-tricep-extension', 'hammer-curl']);
  assert.deepEqual(left.plan.filter((x) => x.superset).length, 2);
});

test('groups are named A, B on screen: a version 1 letter as written, a version 2 id by order', () => {
  const plan = [{ superset: 'arms-pair' }, { superset: 'arms-pair' }, {}, { superset: 'shoulders' }, { superset: 'A' }];
  // "A" is taken by the version 1 letter, so the version 2 groups are B and C.
  assert.equal(groupLabel(plan, 'A'), 'A');
  assert.equal(groupLabel(plan, 'arms-pair'), 'B');
  assert.equal(groupLabel(plan, 'shoulders'), 'C');
  assert.equal(groupLabel([{ superset: 'arms-pair' }], 'arms-pair'), 'A');
});
