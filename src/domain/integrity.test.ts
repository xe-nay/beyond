// P0 of the final specification: state migrations that keep ids and leave unknowns unknown, and an export
// that withholds private data by default and says so (acceptance ARCH-02, ARCH-03, ARCH-05, AI-01).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { migrate, relativePhotoPath, STATE_VERSION } from './migrate.ts';
import { buildCoachExport } from './coachExport.ts';
import { allViews, viewsOf } from './bodyStudio.ts';
import type { BodyEntry, Exercise, Profile, RecoveryCheck, Session, WorkoutSet } from './types.ts';

const all: Exercise[] = JSON.parse(readFileSync(new URL('../data/exercises.json', import.meta.url), 'utf8'));

const legacy = () => ({
  version: 1 as const,
  body: [
    { id: 'b1', date: '2030-01-05', weightKg: 80.4, waistCm: null, chestCm: null, armCm: 35, thighCm: null, photo: 'file:///var/mobile/Containers/Data/Application/AAA/Documents/beyond/photos/b1.jpg' },
    { id: 'b2', date: '2030-01-12', weightKg: null, waistCm: 80, chestCm: null, armCm: null, thighCm: null, photo: null },
    { id: 'b3', date: '2030-01-19', weightKg: 81, waistCm: null, chestCm: null, armCm: null, thighCm: null, photo: 'ph://library-asset' },
  ] as BodyEntry[],
  sessions: [],
});

test('ARCH-02: version 1 → 2 moves each single photo into a session, ids stable, nothing guessed', () => {
  const m = migrate(legacy());
  assert.equal(m.from, 1);
  assert.equal(m.changed, true);
  assert.equal(m.state.version, STATE_VERSION);
  const s = m.state;
  assert.equal(s.photoSessions!.length, 2);
  assert.equal(s.photoAssets!.length, 2);
  const first = s.photoSessions!.find((x) => x.entryId === 'b1')!;
  assert.equal(first.id, 'legacy-b1');
  assert.equal(first.source, 'legacy');
  assert.deepEqual(first.views, [{ id: 'legacy-b1-v1', pose: 'unknown', assetId: 'legacy-b1', capturedAt: null, standardized: false, mirrored: false, quality: null }]);
  // The app folder moves between updates: the path is kept relative to it. A file elsewhere keeps its URI.
  assert.equal(s.photoAssets!.find((a) => a.id === 'legacy-b1')!.path, 'photos/b1.jpg');
  assert.equal(s.photoAssets!.find((a) => a.id === 'legacy-b3')!.path, 'ph://library-asset');
  assert.equal(s.photoAssets!.find((a) => a.id === 'legacy-b1')!.createdAt, null);
  // The single photo field is gone; weight, girths without a side and everything else are unchanged.
  for (const b of s.body!) assert.ok(!('photo' in b));
  assert.equal(s.body![0].weightKg, 80.4);
  assert.equal(s.body![0].armCm, 35);
  assert.equal(s.body![0].sites, undefined);
  assert.equal(s.body![1].weightKg, null, 'a missing weight stays missing');
});

test('ARCH-02/03: migrating twice (an interrupted run, started again) gives the same result; newer files are left alone', () => {
  const once = migrate(legacy()).state;
  const again = migrate(legacy()).state;
  assert.deepEqual(again, once, 'same ids and values from the same input');
  const rerun = migrate(once);
  assert.equal(rerun.changed, false);
  assert.deepEqual(rerun.state, once);
  // A version 1 file that already holds some migrated sessions (a half-applied state) gains no duplicates.
  const half = { ...legacy(), photoSessions: once.photoSessions!.slice(0, 1), photoAssets: once.photoAssets!.slice(0, 1) };
  const fixed = migrate(half).state;
  assert.equal(fixed.photoSessions!.length, 2);
  assert.equal(fixed.photoAssets!.length, 2);
  const newer = { version: STATE_VERSION + 1, body: [], unknownField: true };
  assert.deepEqual(migrate(newer), { state: newer, from: STATE_VERSION + 1, changed: false });
  assert.equal(relativePhotoPath('file:///x/Documents/beyond/photos/a%20b.jpg'), 'photos/a%20b.jpg');
});

test('photo views: newest first, grouped by check; views without an asset record are left out', () => {
  const s = migrate(legacy()).state;
  const v = allViews(s.body!, s.photoSessions!, s.photoAssets!);
  assert.deepEqual(v.map((x) => x.view.id), ['legacy-b3-v1', 'legacy-b1-v1']);
  assert.deepEqual(viewsOf('b1', s.body!, s.photoSessions!, s.photoAssets!).map((x) => x.asset.path), ['photos/b1.jpg']);
  assert.equal(allViews(s.body!, s.photoSessions!, []).length, 0);
});

const profile: Profile = { name: 'Private Person', unit: 'kg', goal: 'hypertrophy', experience: 'intermediate', days: 4, minutes: 60, equipment: ['dumbbell'], sex: null, birthYear: null, heightCm: null, onboarded: true };
const checks: RecoveryCheck[] = [
  { date: '2030-01-08', energy: 4, soreness: 2, sleepHours: 7.5, stress: 2, pain: 'sharp pain left shoulder' },
  { date: '2030-01-09', energy: 3, soreness: null, sleepHours: null, painLevel: 'sharp', painNew: true, painWorse: false }, // a level, no note
];

test('AI-01: by default no photo, name or pain note leaves the phone, and the file lists what was withheld', () => {
  const x = buildCoachExport({ profile, sessions: [], cardio: [], body: [{ id: 'b', date: '2030-01-08', weightKg: 80, waistCm: null, chestCm: null, armCm: null, thighCm: null, photo: 'file:///private.jpg' }], checks, entries: [], planFiles: {}, exercises: all },
    '2030-01-06', '2030-01-12', ['body', 'readiness'], new Date('2030-01-12T20:00:00Z')) as any;
  const text = JSON.stringify(x);
  assert.ok(!text.includes('private.jpg') && !text.includes('Private Person') && !text.includes('shoulder'));
  assert.ok(!/painLevel|painNew|painWorse|sharp/.test(JSON.stringify(x.readiness)), 'no pain field of any kind without consent');
  assert.deepEqual(x.privacy.withheld, ['photos', 'profileName', 'painNotes']);
  assert.equal(x.readiness[0].energy, 4);
  // Chosen for this file: the note is included and no longer listed as withheld.
  const y = buildCoachExport({ profile, sessions: [], cardio: [], body: [], checks, entries: [], planFiles: {}, exercises: all },
    '2030-01-06', '2030-01-12', ['readiness'], new Date('2030-01-12T20:00:00Z'), { painNotes: true }) as any;
  assert.equal(y.readiness[0].pain, 'sharp pain left shoulder');
  assert.equal(y.readiness[1].painLevel, 'sharp');
  assert.deepEqual(y.privacy.withheld, ['photos', 'profileName']);
  const require = createRequire(import.meta.url);
  const Ajv2020 = require('ajv/dist/2020').default;
  const validate = new Ajv2020({ allErrors: true, strict: false }).compile(JSON.parse(readFileSync(new URL('../../docs/beyond-v2/schemas/coach-export-v1.schema.json', import.meta.url), 'utf8')));
  assert.ok(validate(x), JSON.stringify(validate.errors?.slice(0, 3)));
  assert.ok(validate(y), JSON.stringify(validate.errors?.slice(0, 3)));
});

test('ARCH-05: a repeated exercise, one-sided sets, unknown RIR, actual rest and a skipped step are all kept', () => {
  const press = all.find((e) => e.name === 'Dumbbell Bench Press') ?? all.find((e) => e.equipment === 'dumbbell')!;
  const set = (id: string, extra: Partial<WorkoutSet>): WorkoutSet => ({ id, exerciseId: press.id, reps: 10, loadKg: 24, rir: 2, warmup: false, completedAt: '2030-01-07T10:00:00Z', restSeconds: 95.4, ...extra });
  const s: Session = {
    id: 's1', programId: null, dayId: null, name: 'Upper', date: '2030-01-07', plan: [], startedAt: '2030-01-07T10:00:00Z', finishedAt: '2030-01-07T11:00:00Z', sessionRpe: 8, notes: '',
    sets: [
      set('a', { instanceId: 'press-1' }),
      set('b', { instanceId: 'press-2', rir: null, rirUnknown: true, restSeconds: null }),
      set('c', { instanceId: 'press-2', sides: { l: { kg: 12, reps: 10 }, r: { kg: 12, reps: 9 } } }),
    ],
    skipped: [{ setId: 'press-2-s2-d1', reason: 'optional' }] as any,
  };
  const x = buildCoachExport({ profile, sessions: [s], cardio: [], body: [], checks: [], entries: [], planFiles: {}, exercises: all }, '2030-01-06', '2030-01-12', ['workouts']) as any;
  const sets = x.sessions[0].sets;
  assert.deepEqual(sets.map((y: any) => y.exerciseInstanceId), ['press-1', 'press-2', 'press-2']);
  assert.equal(sets[0].actualRestSeconds, 95);
  assert.equal(sets[1].rir, null);
  assert.equal(sets[1].rirStatus, 'notAssessed');
  assert.equal(sets[1].actualRestSeconds, null);
  assert.deepEqual(sets[2].sides, { left: { kg: 12, reps: 10 }, right: { kg: 12, reps: 9 } });
  assert.deepEqual(x.sessions[0].skipped, [{ setId: 'press-2-s2-d1', reason: 'optional' }]);
});

test('a missed workout is exported as missed (history), never as planned', () => {
  const press = all.find((e) => e.equipment === 'dumbbell')!;
  const planned: Session = { id: 'push', programId: null, dayId: null, name: 'Push', date: '2030-01-08', plan: [{ exerciseId: press.id, sets: 3, minReps: 8, maxReps: 12, rir: 2, restSeconds: 90, loadKg: null }], sets: [], startedAt: null, finishedAt: null, sessionRpe: null, notes: '', source: 'import', missed: '2030-01-09T08:00:00.000Z' };
  const x = buildCoachExport({ profile, sessions: [planned], cardio: [], body: [], checks: [], entries: [], planFiles: {}, exercises: all }, '2030-01-06', '2030-01-12', ['workouts', 'plans']) as any;
  assert.deepEqual(x.missedWorkouts, [{ id: 'push', date: '2030-01-08', name: 'Push', missedAt: '2030-01-09T08:00:00.000Z', plannedSets: 3 }]);
  assert.equal(x.planSnapshots.length, 0, 'nothing left to plan: no snapshot');
  const require = createRequire(import.meta.url);
  const Ajv2020 = require('ajv/dist/2020').default;
  const validate = new Ajv2020({ allErrors: true, strict: false }).compile(JSON.parse(readFileSync(new URL('../../docs/beyond-v2/schemas/coach-export-v1.schema.json', import.meta.url), 'utf8')));
  assert.ok(validate(x), JSON.stringify(validate.errors?.slice(0, 3)));
});

test('the published decision schema accepts a valid decision and refuses unknown fields', () => {
  const require = createRequire(import.meta.url);
  const Ajv2020 = require('ajv/dist/2020').default;
  const validate = new Ajv2020({ allErrors: true, strict: false }).compile(JSON.parse(readFileSync(new URL('../../docs/beyond-v2/schemas/decision-v1.schema.json', import.meta.url), 'utf8')));
  const ok = { format: 'beyond-decision', version: 1, id: 'd1', createdAt: '2030-01-07T10:00:00Z', basedOn: '2030-01-07T09:00:00.000Z', rationale: 'Why',
    training: { format: 'beyond-training-patch', version: 1, programId: 'p', baseRevision: 1, operations: [{ operation: 'removeExtension', entryId: 'e', exerciseId: 'x', setId: 's', extensionId: 'd' }] },
    nutrition: { expectCurrent: { kcal: 3000, protein: 170, carbs: 380, fat: 85 }, kcal: 3100, protein: 170, carbs: 405, fat: 85, why: 'Band' }, reminders: [{ kind: 'checkIn', text: 'Morning' }] };
  assert.ok(validate(ok), JSON.stringify(validate.errors?.slice(0, 3)));
  assert.equal(validate({ ...ok, extra: 1 }), false);
  assert.equal(validate({ ...ok, reminders: [{ kind: 'weighIn', text: 'x' }] }), false, 'no observations, only reminders');
});

test('the weekly review counts against its denominators and reads missing data as missing (P5)', async () => {
  const { completeness } = await import('./coach.ts');
  const s = (date: string, done: boolean) => ({ id: date, date, name: 'W', plan: [], sets: [], startedAt: done ? `${date}T10:00:00Z` : null, finishedAt: done ? `${date}T11:00:00Z` : null }) as unknown as Session;
  const week = { from: '2030-01-07', to: '2030-01-13' };
  const c = completeness({ sessions: [s('2030-01-07', true), s('2030-01-09', false)], checks: [], body: [], foodDays: { '2030-01-07': true, '2030-01-08': false } }, week, 3, '2030-01-09');
  const by = Object.fromEntries(c.map((x) => [x.key, x]));
  assert.deepEqual([by.training.done, by.training.of], [1, 3]);
  assert.deepEqual([by.food.done, by.food.of], [1, 3], 'three days so far, one confirmed');
  assert.equal(by.body.done, 0);
  assert.match(by.recovery.detail, /0 of 3 days/);
});
