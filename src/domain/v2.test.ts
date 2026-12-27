// Plan format version 2, patches, coach rules and the published JSON Schemas, checked against the
// handoff's acceptance cases (A-numbers from docs/beyond-v2-handoff/qa/ACCEPTANCE_TESTS.md).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { parseTrainingFile, applyChoices, logsAtRisk } from './importer.ts';
import { chainAt, plannedLoad, readPatch, targetAt } from './planV2.ts';
import { stepWeight } from './steps.ts';
// The one drop-weight rule (steps.stepWeight).
const dropTo = (kg: number, pct: number, snap: (kg: number) => number, step: number) => stepWeight(kg, { kind: 'drop', loadPercent: pct }, snap, step);
import { metricsOf, suggest } from './rules.ts';
import type { Exercise, Session, WorkoutSet } from './types.ts';

const all: Exercise[] = JSON.parse(readFileSync(new URL('../data/exercises.json', import.meta.url), 'utf8'));
const fixture = (name: string) => readFileSync(new URL(`../../docs/beyond-v2-handoff/fixtures/${name}`, import.meta.url), 'utf8');
const empty = { sessions: [] as Session[], cardio: [] };
const v2 = (over: Record<string, unknown> = {}, entries?: unknown[]) => JSON.stringify({
  format: 'beyond-training', version: 2, id: 'p', revision: 1, name: 'P',
  entries: entries ?? [{ id: 'mon', date: '2030-01-07', type: 'strength', exercises: [
    { id: 'press', name: 'Incline Dumbbell Press', workingSets: [
      { id: 't', type: 'topSet', load: { mode: 'auto' }, minReps: 6, maxReps: 8, rir: 1, restSeconds: 180 },
      { id: 'b', type: 'backOff', load: { mode: 'relative', referenceSetId: 't', percent: 90 }, minReps: 8, maxReps: 12, rir: 2, restSeconds: 150 },
    ] },
  ] }],
  ...over,
});
const set = (reps: number, loadKg: number, extra: Partial<WorkoutSet> = {}): WorkoutSet => ({ id: Math.random().toString(36), exerciseId: 'incline-db-press', reps, loadKg, rir: 1, warmup: false, completedAt: '2030-01-07T10:00:00Z', restSeconds: null, ...extra });

test('A: the handoff v2 fixture imports as plans with per-set targets, chains and a superset', () => {
  const r = parseTrainingFile(fixture('plan-v2-demo.json'), all, empty);
  assert.deepEqual(r.errors, []);
  assert.equal(r.sessions.length, 2);
  assert.equal(r.cardio.length, 1);
  assert.deepEqual(r.rest, ['2027-01-07']);
  const upper = r.sessions.find((x) => x.id.endsWith('upper-2027-01-04'))!;
  const press = upper.plan[0];
  assert.equal(press.setPlan!.length, 2);
  assert.equal(press.setPlan![1].kind, 'backOff');
  assert.deepEqual(press.warmups, [{ share: 0.4, reps: 8, rest: 60 }, { share: 0.8, reps: 3, rest: 90 }]);
  assert.equal(press.setup!.benchAngleDeg, 30);
  assert.equal(press.alternatives![0].exerciseId, 'smith-machine-incline-bench-press');
  assert.equal(upper.plan[1].setPlan![1].extensions![0].kind, 'drop');
  // Groups keep the plan's own exercise ids (instances), not catalog ids.
  assert.deepEqual(upper.groups, [{ id: 'arms', type: 'superset', members: upper.groups![0].members, rounds: 2, transitionSeconds: 15, roundRestSeconds: 120 }]);
  assert.deepEqual(upper.groups![0].members, upper.plan.filter((x) => x.superset === 'arms').map((x) => x.occurrence));
  assert.equal(upper.plan[2].superset, 'arms');
  assert.equal(r.source!.version, 2);
  assert.equal(r.source!.revision, 1);
});

test('A01/A02/A09: v1 keeps working; v1 techniques become the same chain steps (last vs all, never warm-ups)', () => {
  const r = parseTrainingFile(fixture('legacy-v1-demo.json'), all, empty);
  assert.deepEqual(r.errors, []);
  const [curl, ext] = r.sessions[0].plan;
  assert.equal(chainAt(curl, 0).length, 0);
  assert.equal(chainAt(curl, 1).length, 1);
  assert.equal(chainAt(curl, 1)[0].kind, 'restPause');
  assert.equal(chainAt(ext, 1)[0].loadPercent, 75);
  const every = { ...ext, technique: { kind: 'drop' as const, count: 2, dropPercent: 20, on: 'all' as const } };
  assert.equal(chainAt(every, 0).length + chainAt(every, 1).length, 4);
  // kinetic-training v1 reads the same.
  const k = parseTrainingFile(fixture('legacy-v1-demo.json').replace('"beyond-training"', '"kinetic-training"'), all, empty);
  assert.deepEqual(k.sessions[0].plan, r.sessions[0].plan);
});

test('A03/A06: the same file twice adds nothing; two programs with the same entry id do not collide', () => {
  const a = parseTrainingFile(v2(), all, empty);
  const again = parseTrainingFile(v2(), all, { sessions: a.sessions, cardio: [], planFiles: { p: { ...a.source!, at: '' } } });
  assert.deepEqual(again.errors, []);
  assert.equal(again.rows[0].status, 'same');
  const other = parseTrainingFile(v2({ id: 'q' }), all, { sessions: a.sessions, cardio: [] });
  assert.notEqual(other.sessions[0].id, a.sessions[0].id);
});

test('A05/A45: unknown fields, ranges, versions and names are refused with the place and the fix, nothing imported', () => {
  const bad = (over: Record<string, unknown>, entries?: unknown[]) => parseTrainingFile(v2(over, entries), all, empty);
  const r = bad({ tempo: '3-1-1' });
  assert.equal(r.sessions.length, 0);
  assert.match(r.errors[0], /^\$\.tempo: expected one of the known fields/);
  assert.match(bad({ version: 3 }).errors[0], /version 3; this app reads versions 1 and 2/);
  const named = bad({}, [{ id: 'x', date: '2030-01-07', type: 'strength', exercises: [{ id: 'a', name: 'Inclined Dumbell Press', workingSets: [{ id: 's', type: 'working', load: { mode: 'auto' }, minReps: 8, maxReps: 12, rir: 7, restSeconds: 90, cluster: true }] }] }]);
  assert.ok(named.errors.some((e) => e.includes('exercises[0].name: expected an exact catalog exercise name')));
  assert.ok(named.errors.some((e) => e.includes('workingSets[0].rir: expected a whole number 0–5, got 7')));
  assert.ok(named.errors.some((e) => e.includes('workingSets[0].cluster')));
  assert.ok(named.problems!.every((p) => p.path.startsWith('$.')));
  assert.match(bad({}, [{ id: 'x', date: '2030-13-45', type: 'rest' }]).errors[0], /date/);
  assert.match(parseTrainingFile('{"format":"beyond-training","version":2', all, empty).errors[0], /not valid JSON/);
});

test('A07/A08: back-off from the top set’s actual weight; references to itself, a later set or another exercise refused', () => {
  const r = parseTrainingFile(v2(), all, empty);
  const press = r.sessions[0].plan[0];
  // Planned from the top set's weight until it is done (provisional), then from what was lifted.
  assert.deepEqual(plannedLoad(press, 1, [], 24), { kg: 21.6, provisional: true, note: '90% of set 1 (as planned; it follows what you lift)' });
  assert.equal(plannedLoad(press, 1, [set(7, 22)], 24).kg, 19.8);
  assert.equal(plannedLoad(press, 1, [set(7, 22)], 24).provisional, false);
  const refTo = (ref: string, where = 1) => {
    const sets = [{ id: 't', type: 'topSet', load: { mode: 'auto' }, minReps: 6, maxReps: 8, rir: 1, restSeconds: 180 }, { id: 'b', type: 'backOff', load: { mode: 'auto' }, minReps: 8, maxReps: 12, rir: 2, restSeconds: 150 }];
    (sets[where] as any).load = { mode: 'relative', referenceSetId: ref, percent: 90 };
    return parseTrainingFile(v2({}, [{ id: 'x', date: '2030-01-07', type: 'strength', exercises: [
      { id: 'press', name: 'Incline Dumbbell Press', workingSets: sets },
      { id: 'curl', name: 'Incline Dumbbell Curl', workingSets: [{ id: 'c1', type: 'working', load: { mode: 'auto' }, minReps: 10, maxReps: 15, rir: 2, restSeconds: 90 }] },
    ] }]), all, empty).errors.join(' ');
  };
  assert.match(refTo('b'), /not the set itself/);
  assert.match(refTo('b', 0), /points to a later set/);
  assert.match(refTo('c1'), /earlier working set of this same exercise/);
});

test('A14/A15: a drop rounds to the equipment, never repeats the same weight, and says when there is no lighter one', () => {
  const snap = (kg: number) => Math.round(kg / 2.5) * 2.5;
  assert.equal(dropTo(8, 75, (kg) => Math.round(kg), 1), 6);
  assert.equal(dropTo(10, 90, snap, 2.5), 7.5); // 9 rounds to 10: the next lighter step
  assert.equal(dropTo(2.5, 75, snap, 2.5), null); // nothing lighter: choose or skip
});

test('A19: uneven groups, members in two groups and non-adjacent members are refused', () => {
  const ex = (id: string, name: string, n: number) => ({ id, name, workingSets: Array.from({ length: n }, (_, k) => ({ id: `${id}${k}`, type: 'working', load: { mode: 'auto' }, minReps: 10, maxReps: 15, rir: 2, restSeconds: 90 })) });
  const entry = (exercises: unknown[], groups: unknown[]) => [{ id: 'x', date: '2030-01-07', type: 'strength', exercises, groups }];
  const g = (id: string, members: string[], rounds = 2) => ({ id, type: 'superset', members, rounds, transitionSeconds: 15, restBetweenRoundsSeconds: 120 });
  const uneven = parseTrainingFile(v2({}, entry([ex('a', 'Incline Dumbbell Curl', 2), ex('b', 'Cable Tricep Pushdown', 3)], [g('g', ['a', 'b'])])), all, empty);
  assert.ok(uneven.errors.some((e) => e.includes('uneven rounds are not supported')));
  const twice = parseTrainingFile(v2({}, entry([ex('a', 'Incline Dumbbell Curl', 2), ex('b', 'Cable Tricep Pushdown', 2), ex('c', 'Leg Extension', 2)], [g('g', ['a', 'b']), g('h', ['b', 'c'])])), all, empty);
  assert.ok(twice.errors.some((e) => e.includes('already in group "g"')));
  const apart = parseTrainingFile(v2({}, entry([ex('a', 'Incline Dumbbell Curl', 2), ex('c', 'Leg Extension', 2), ex('b', 'Cable Tricep Pushdown', 2)], [g('g', ['a', 'b'])])), all, empty);
  assert.ok(apart.errors.some((e) => e.includes('one after another')));
});

test('revisions: an older revision, or the same revision with other content, is refused', () => {
  const a = parseTrainingFile(v2({ revision: 3 }), all, empty);
  const files = { p: { ...a.source!, at: '' } };
  assert.match(parseTrainingFile(v2({ revision: 2 }), all, { sessions: a.sessions, cardio: [], planFiles: files }).errors[0], /revision 3 of this plan is already imported/);
  assert.match(parseTrainingFile(v2({ revision: 3, name: 'Changed' }), all, { sessions: a.sessions, cardio: [], planFiles: files }).errors[0], /Set "revision" to 4/);
  assert.deepEqual(parseTrainingFile(v2({ revision: 4, name: 'Changed' }), all, { sessions: a.sessions, cardio: [], planFiles: files }).errors, []);
});

test('A10/A11/A46: patches apply all or nothing, to plans not started, once per revision', () => {
  const r = parseTrainingFile(fixture('plan-v2-demo.json'), all, empty);
  const planFiles = { 'synthetic-demo': { ...r.source!, at: '' } };
  const p = readPatch(fixture('patch-demo.json'), all, { sessions: r.sessions, planFiles });
  assert.deepEqual(p.errors, []);
  assert.equal(p.to, 2);
  assert.deepEqual(p.changes.map((x) => x.title), ['Cable Lateral Raise → Dumbbell Lateral Raise', 'Seated Leg Curl · set 1']);
  const upper = p.sessions.find((x) => x.id.endsWith('upper-2027-01-04'))!;
  assert.equal(upper.plan[1].exerciseId, 'lateral-raise');
  assert.equal(upper.plan[1].setPlan![1].extensions![0].kind, 'drop');
  // The original sessions are untouched until the preview is applied.
  assert.equal(r.sessions.find((x) => x.id.endsWith('upper-2027-01-04'))!.plan[1].exerciseId, 'cable-lateral-raise');
  // Stale after it was applied (revision 2 now): refused whole.
  const stale = readPatch(fixture('patch-demo.json'), all, { sessions: p.sessions, planFiles: { 'synthetic-demo': { ...r.source!, revision: 2, at: '' } } });
  assert.match(stale.errors[0], /stale or already applied/);
  // One bad operation: nothing at all.
  const bad = JSON.parse(fixture('patch-demo.json'));
  bad.operations.push({ operation: 'removeExtension', entryId: 'lower-2027-01-05', exerciseId: 'legcurl', setId: 'curl1', extensionId: 'nope' });
  const none = readPatch(JSON.stringify(bad), all, { sessions: r.sessions, planFiles });
  assert.equal(none.sessions.length, 0);
  assert.match(none.errors[0], /operations\[2\]\.extensionId/);
  // A workout already started (history) is never patched.
  const started = r.sessions.map((x) => (x.id.endsWith('lower-2027-01-05') ? { ...x, startedAt: '2027-01-05T10:00:00Z' } : x));
  assert.match(readPatch(fixture('patch-demo.json'), all, { sessions: started, planFiles }).errors[0], /history is never patched/);
});

test('A04: replacing a period with a v2 file keeps logged history and asks before touching it', () => {
  const first = parseTrainingFile(v2(), all, empty);
  const trained = first.sessions.map((x) => ({ ...x, startedAt: '2030-01-07T10:00:00Z', finishedAt: '2030-01-07T11:00:00Z', sets: [set(7, 22)] }));
  const again = parseTrainingFile(v2({ revision: 2, name: 'Rev 2' }), all, { sessions: trained, cardio: [] });
  assert.equal(logsAtRisk(applyChoices(again, {}, 'replace'), { sessions: trained, cardio: [] }).length, 1);
});

test('A36/A37: coach rules only suggest, skip missing metrics, fire once, and refuse anything unbounded', () => {
  const rules = [{ id: 'harder', when: { metric: 'rirBelowTarget', op: '>=', value: 2 }, then: { action: 'addRestSeconds', amount: 30 } }];
  const r = parseTrainingFile(v2({ rules }), all, empty);
  assert.deepEqual(r.errors, []);
  const kept = r.sessions[0].rules!;
  const target = targetAt(r.sessions[0].plan[0], 0);
  assert.equal(suggest(kept, metricsOf({ reps: 7, rir: null }, target), { exerciseId: 'incline-db-press' }, new Set()).length, 0);
  const s = suggest(kept, metricsOf({ reps: 7, rir: 0 }, { ...target, rir: 2 }), { exerciseId: 'incline-db-press' }, new Set());
  assert.equal(s[0].text, 'Rest 30 s longer before the next set');
  assert.equal(suggest(kept, metricsOf({ reps: 7, rir: 0 }, { ...target, rir: 2 }), { exerciseId: 'incline-db-press' }, new Set(['harder:incline-db-press'])).length, 0);
  const evil = parseTrainingFile(v2({ rules: [{ id: 'x', when: { metric: 'eval', op: '>', value: 1 }, then: { action: 'run', amount: 1e9, script: 'rm -rf /' } }] }), all, empty);
  assert.equal(evil.sessions.length, 0);
  assert.ok(evil.errors.some((e) => e.includes('when.metric')) && evil.errors.some((e) => e.includes('then.action')) && evil.errors.some((e) => e.includes('then.script')));
});

test('the published schemas accept the fixtures and the app’s own v2 example (Ajv, JSON Schema 2020-12)', () => {
  const require = createRequire(import.meta.url);
  const Ajv2020 = require('ajv/dist/2020').default;
  const ajv = new Ajv2020({ allErrors: true, strict: false });
  const schema = (name: string) => JSON.parse(readFileSync(new URL(`../../docs/beyond-v2/schemas/${name}`, import.meta.url), 'utf8'));
  const plan = ajv.compile(schema('plan-v2.schema.json'));
  assert.ok(plan(JSON.parse(fixture('plan-v2-demo.json'))), JSON.stringify(plan.errors));
  assert.ok(plan(JSON.parse(v2({ rules: [{ id: 'harder', when: { metric: 'rirBelowTarget', op: '>=', value: 2 }, then: { action: 'addRestSeconds', amount: 30 } }] }))), JSON.stringify(plan.errors));
  const patch = ajv.compile(schema('patch-v1.schema.json'));
  assert.ok(patch(JSON.parse(fixture('patch-demo.json'))), JSON.stringify(patch.errors));
});

test('A28–A32: muscle counts: working sets once, direct and secondary apart, parents once per set, unknowns kept', async () => {
  const { coverage, fractional, muscleMap } = await import('./taxonomy.ts');
  const byId = Object.fromEntries(all.map((e) => [e.id, e]));
  const press = all.find((e) => e.name === 'Barbell Bench Press') ?? all.find((e) => e.id === 'bench-press')!;
  const day = (sets: WorkoutSet[]) => ({ id: 'd', programId: null, dayId: null, name: 'D', date: '2030-01-07', plan: [], sets, startedAt: '2030-01-07T10:00:00Z', finishedAt: '2030-01-07T11:00:00Z', sessionRpe: null, notes: '' }) as Session;
  // A28: 3 working, 1 warm-up, 1 drop.
  const sets = [set(8, 60, { exerciseId: press.id, warmup: true }), set(8, 80, { exerciseId: press.id }), set(8, 80, { exerciseId: press.id }), set(7, 80, { exerciseId: press.id }), set(6, 60, { exerciseId: press.id, technique: 'drop' })];
  const c = coverage([day(sets)], [], '2030-01-06', '2030-01-12', byId);
  assert.equal(c.workingSets, 3);
  assert.equal(c.extensionSets, 1);
  assert.equal(c.byRegion.chest!.direct, 3);
  assert.equal(c.byRegion.chest!.extensions, 1);
  assert.equal(c.byRegion.triceps!.secondary, 3);
  assert.equal(fractional(c.byRegion.triceps, 0.5), 1.5);
  // A29: an incline press works two chest regions; the chest still counts once per set.
  const incline = byId['incline-db-press'];
  const m = muscleMap(incline)!;
  assert.ok(m.roles.some((r) => r.muscle === 'chest-clavicular' && r.role === 'primary'));
  const c2 = coverage([day([set(10, 24, { exerciseId: incline.id })])], [], '2030-01-06', '2030-01-12', byId);
  assert.equal(c2.byRegion.chest!.direct, 1);
  assert.equal(c2.days.chest![0], 2);
  // Overhead triceps work counts for the long head directly; pushdowns for the lateral and medial heads.
  assert.equal(muscleMap(byId['cable-overhead-tricep-extension'])!.roles.find((r) => r.muscle === 'triceps-long')!.role, 'primary');
  // An overhead press is a press: its triceps work is the lateral and medial heads'.
  const press2 = muscleMap(byId['bodyweight-overhead-press'])!.roles.find((r) => r.muscle.startsWith('triceps'));
  if (press2) assert.notEqual(press2.muscle === 'triceps-long' && press2.role === 'primary', true);
  assert.equal(muscleMap(byId['tricep-pushdown'])!.roles.find((r) => r.muscle === 'triceps-lateral-medial')!.role, 'primary');
  // A30: an exercise with nothing mapped is counted as unknown; missing RIR is "unrated", not easy.
  const c3 = coverage([day([set(10, 20, { exerciseId: 'not-in-catalog', rir: null })])], [], '2030-01-06', '2030-01-12', byId);
  assert.deepEqual(c3.unknown, { sets: 1, exercises: ['not-in-catalog'] });
  assert.equal(c3.unrated, 1);
  // A32: a one-sided set with left and right counts once.
  const c4 = coverage([day([set(10, 12, { exerciseId: incline.id, sides: { l: { kg: 12, reps: 10 }, r: { kg: 12, reps: 9 } } })])], [], '2030-01-06', '2030-01-12', byId);
  assert.equal(c4.workingSets, 1);
});

test('A34: the coach export has stable ids, targets next to actuals, provenance, no photo or name, and passes its schema', async () => {
  const { buildCoachExport } = await import('./coachExport.ts');
  const r = parseTrainingFile(v2(), all, empty);
  const planFiles = { p: { ...r.source!, at: '' } };
  const done: Session = { ...r.sessions[0], id: r.sessions[0].id, date: '2030-01-07', startedAt: '2030-01-07T10:00:00Z', finishedAt: '2030-01-07T11:00:00Z', sets: [
    set(7, 22, { target: { setId: 't', kind: 'topSet', minReps: 6, maxReps: 8, rir: 1, kg: null } }),
    set(10, 20, { rir: null, target: { setId: 'b', kind: 'backOff', minReps: 8, maxReps: 12, rir: 2, kg: 19.8 } }),
  ] };
  const plan2 = { ...r.sessions[0], id: 'imp-p-later', date: '2030-01-09' };
  const profile = { name: 'Someone', unit: 'kg', goal: 'hypertrophy', experience: 'intermediate', days: 4, minutes: 60, equipment: ['dumbbell'], sex: null, birthYear: null, heightCm: null, onboarded: true } as any;
  const x = buildCoachExport({ profile, sessions: [done, plan2], cardio: [], body: [{ id: 'b', date: '2030-01-08', weightKg: 80, waistCm: null, chestCm: null, armCm: null, thighCm: null, photo: 'file:///private.jpg' }], checks: [], entries: [], planFiles, exercises: all },
    '2030-01-06', '2030-01-12', ['plans', 'workouts', 'body', 'coverage'], new Date('2030-01-12T20:00:00Z')) as any;
  assert.equal(x.sessions[0].entryId, 'mon');
  assert.equal(x.sessions[0].programId, 'p');
  assert.equal(x.sessions[0].sets[1].rir, null);
  assert.deepEqual(x.sessions[0].sets[1].target, { minReps: 8, maxReps: 12, rir: 2, kg: 19.8 });
  assert.equal(x.sessions[0].sets[0].role, 'topSet');
  assert.equal(x.planSnapshots[0].entries.length, 1);
  assert.equal(x.planSnapshots[0].entries[0].exercises[0].workingSets[1].load.referenceSetId, 't');
  const text = JSON.stringify(x);
  assert.ok(!text.includes('private.jpg') && !text.includes('Someone'));
  // The plan snapshot reads back as a valid version 2 plan.
  assert.deepEqual(parseTrainingFile(JSON.stringify(x.planSnapshots[0]), all, empty).errors, []);
  const require = createRequire(import.meta.url);
  const Ajv2020 = require('ajv/dist/2020').default;
  const ajv = new Ajv2020({ allErrors: true, strict: false });
  const validate = ajv.compile(JSON.parse(readFileSync(new URL('../../docs/beyond-v2/schemas/coach-export-v1.schema.json', import.meta.url), 'utf8')));
  assert.ok(validate(x), JSON.stringify(validate.errors?.slice(0, 3)));
});

test('a lift going down: two matched sessions two reps under the median of three; one bad day, another weight or effort is not', async () => {
  const { liftsDown, fatigueReport } = await import('./calc.ts');
  const day = (n: number, reps: number, x: { kg?: number; rir?: number } = {}) => { const date = `2030-01-${String(n).padStart(2, '0')}`; return { id: date, programId: null, dayId: null, name: 'S', date, plan: [], sets: [set(reps, x.kg ?? 80, { rir: x.rir ?? 2 })], startedAt: `${date}T10:00:00Z`, finishedAt: `${date}T11:00:00Z`, sessionRpe: null, notes: '' } as unknown as Session; };
  const down = (...d: Session[]) => liftsDown(d, '2030-01-20');
  // At 80 kg, 10, 9 and 10 reps give 10; two sets of 8 on separate days prompt a question.
  assert.deepEqual(down(day(1, 10), day(4, 9), day(7, 10), day(10, 8), day(13, 8)).map((d) => [d.base, d.last]), [[10, [8, 8]]]);
  assert.equal(down(day(1, 10), day(4, 9), day(7, 10), day(10, 8), day(13, 10)).length, 0);
  assert.equal(down(day(1, 10), day(4, 9), day(7, 10), day(10, 9), day(13, 9)).length, 0);
  assert.equal(down(day(1, 10), day(4, 9), day(7, 10), day(10, 8, { kg: 82.5 }), day(13, 8, { kg: 82.5 })).length, 0);
  assert.equal(down(day(1, 10), day(4, 9), day(7, 10), day(10, 8, { rir: 4 }), day(13, 8, { rir: 4 })).length, 0);
  assert.equal(down(day(1, 4), day(4, 4), day(7, 4), day(10, 2), day(13, 2)).length, 0, 'very low reps');
  const r = fatigueReport([day(1, 10), day(4, 9), day(7, 10), day(10, 8), day(13, 8)], [], Date.parse('2030-01-14T12:00:00Z'));
  assert.match(r.review[0], /what changed/);
});

test('A40/A41: corrected girth for matching sites only, medians of repeat readings, error only from enough pairs', async () => {
  const { correctedGirth, corrected, repeatability, readReadings, median } = await import('./body.ts');
  assert.equal(Math.round(correctedGirth(34, 10) * 10000) / 10000, 30.8584);
  assert.deepEqual(readReadings('34,2 34.0 / 34.1 999', 5, 200), [34.2, 34, 34.1]);
  assert.equal(median([34.2, 34, 34.1]), 34.1);
  const e = (date: string, a: number[], f: number[]) => ({ id: date, date, weightKg: null, waistCm: null, chestCm: null, armCm: null, thighCm: null, photo: null,
    sites: [{ site: 'arm' as const, side: 'left' as const, values: a }, { site: 'sf-triceps' as const, side: 'left' as const, values: f }, { site: 'sf-biceps' as const, side: 'right' as const, values: [5] }] });
  assert.deepEqual(corrected(e('2030-01-01', [34, 34.2], [10])), [{ site: 'arm', side: 'left', cm: 30.96 }]);
  assert.equal(repeatability([e('a', [34, 34.2], [10])], 'arm').tem, null);
  const many = [0.2, -0.1, 0.1, 0.0, -0.2].map((d, i) => e(`d${i}`, [34, 34 - d], [10]));
  const r = repeatability(many, 'arm');
  assert.equal(r.pairs, 5);
  assert.equal(r.tem, 0.1); // √(0.10 / 10)
  assert.equal(r.change, 0.28); // 1.96 × √2 × 0.1
});
