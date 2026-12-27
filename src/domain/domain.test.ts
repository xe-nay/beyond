import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadBarbell, toKg, toDisplay } from './plates.ts';
import { e1rm, rirToRpe, repDrop, progression, fatigueReport, personalRecords } from './calc.ts';
import { timeline, position, beepFor, elapsed, pause, resume, skip, totalSeconds } from './intervals.ts';
import { fromOff, scale, startingTargets } from './nutrition.ts';
import { parseTrainingFile } from './importer.ts';
import type { CardioSession, Exercise, Session, WorkoutSet, Prescription, IntervalPlan } from './types.ts';

const set = (reps: number, loadKg: number, rir: number | null = 2, extra: Partial<WorkoutSet> = {}): WorkoutSet => ({
  id: Math.random().toString(36), exerciseId: 'bench-press', reps, loadKg, rir, warmup: false, completedAt: '2026-10-01T10:00:00Z', restSeconds: null, ...extra,
});
const session = (date: string, sets: WorkoutSet[], extra: Partial<Session> = {}): Session => ({
  id: date, programId: null, dayId: null, name: 'S', date, plan: [], sets, startedAt: `${date}T10:00:00Z`, finishedAt: `${date}T11:00:00Z`, sessionRpe: 7, notes: '', ...extra,
});

test('barbell loads 100 kg as 25+15 per side on a 20 kg bar', () => {
  const l = loadBarbell(100, 'kg');
  assert.deepEqual(l.perSide.map((p) => p.weight), [25, 15]);
  assert.equal(l.loaded, 100);
  assert.equal(l.missing, 0);
});

test('barbell in pounds uses 45s and reports what cannot be loaded', () => {
  const l = loadBarbell(226, 'lb');
  assert.deepEqual(l.perSide.map((p) => p.weight), [45, 45]);
  assert.equal(l.loaded, 225);
  assert.equal(l.missing, 1);
});

test('unit conversion round-trips', () => {
  assert.ok(Math.abs(toKg(toDisplay(80, 'lb'), 'lb') - 80) < 1e-9);
});

test('e1rm and RPE', () => {
  assert.equal(e1rm(100, 1), 100);
  assert.ok(Math.abs(e1rm(100, 5)! - 116.67) < 0.01);
  assert.equal(e1rm(100, 15), null);
  assert.equal(rirToRpe(2), 8);
  assert.equal(rirToRpe(6), null);
});

test('rep drop across sets at the same load', () => {
  assert.deepEqual(repDrop([set(10, 60), set(8, 60), set(6, 60)]), { first: 10, last: 6, percent: -40 });
  assert.equal(repDrop([set(10, 60), set(8, 65)]), null);
});

test('double progression asks for load after two sessions at the top of the range', () => {
  const p: Prescription = { exerciseId: 'bench-press', sets: 3, minReps: 8, maxReps: 12, rir: 2, restSeconds: 120, loadKg: null };
  const top = () => [set(12, 60), set(12, 60), set(12, 60)];
  const history = [session('2026-10-01', top()), session('2026-10-04', top())];
  const a = progression(history, p);
  assert.equal(a.kind, 'increase');
  assert.equal(a.nextKg, 62.5);
  assert.equal(progression([session('2026-10-01', [set(10, 60), set(9, 60), set(8, 60)])], p).kind, 'reps');
  assert.equal(progression([], p).kind, 'start');
});

test('fatigue: sets near failure say nothing by themselves; failure the plan did not ask for, twice, that costs reps does', () => {
  const now = Date.parse('2026-10-10T12:00:00Z');
  const planned = (rir: number, left: number, next = 8) => [set(8, 60, left, { target: { kind: 'working', minReps: 8, maxReps: 10, rir } }), set(next, 60, 1, { target: { kind: 'working', minReps: 8, maxReps: 10, rir } })] as WorkoutSet[];
  const has = (sets: WorkoutSet[]) => fatigueReport([session('2026-10-06', sets), session('2026-10-09', sets)], [], now).signals.some((s) => s.label === 'Failure not planned');
  assert.ok(has(planned(2, 0, 5)));
  assert.ok(!has(planned(2, 0)), 'the next set held');
  assert.ok(!has(planned(1, 1, 5)), 'planned at 1 left');
  assert.ok(!has(planned(0, 0, 5)), 'planned to failure');
  assert.ok(!fatigueReport([session('2026-10-09', planned(2, 0, 5))], [], now).signals.some((s) => s.label === 'Failure not planned'), 'once');
  assert.equal(fatigueReport([], [], now).status, 'Not enough data');
});

test('personal record detected against earlier sessions', () => {
  const a = session('2026-10-01', [set(5, 100)]);
  const b = session('2026-10-05', [set(5, 105)]);
  assert.equal(personalRecords([a, b], b).length, 1);
});

const plan: IntervalPlan = { activity: 'Running', warmupSeconds: 60, workSeconds: 30, recoverySeconds: 60, rounds: 3, cooldownSeconds: 60, workCue: '4:30/km', recoveryCue: 'walk', countdown: 5 };

test('interval timeline has no recovery after the last round', () => {
  const t = timeline(plan);
  assert.deepEqual(t.map((p) => p.kind), ['warmup', 'work', 'recovery', 'work', 'recovery', 'work', 'cooldown']);
  assert.equal(totalSeconds(plan), 60 + 90 + 120 + 60);
  assert.equal(position(t, 65).phase!.kind, 'work');
});

test('countdown beeps 5..1 then the end tone', () => {
  assert.deepEqual([6, 5, 4.2, 1, 0.5, 0].map((s) => beepFor(s, 5)), [null, 'tick', 'tick', 'tick', 'tick', 'end']);
  assert.equal(beepFor(3, 0), null);
});

test('clock pauses, resumes and skips', () => {
  let c = resume({ banked: 0, resumedAt: null }, 0);
  c = pause(c, 10_000);
  assert.equal(elapsed(c, 50_000), 10);
  c = resume(c, 50_000);
  assert.equal(elapsed(c, 55_000), 15);
  c = skip(c, timeline(plan), 55_000);
  assert.equal(elapsed(c, 55_000), 60);
});

test('Open Food Facts product normalisation and portions', () => {
  const f = fromOff({ code: '3017620422003', product_name: 'Nutella', brands: 'Ferrero', nutriments: { 'energy-kcal_100g': 539, proteins_100g: 6.3, carbohydrates_100g: 57.5, fat_100g: 30.9 }, nutriscore_grade: 'e', product_quantity_unit: 'g' })!;
  assert.equal(f.per100.kcal, 539);
  assert.equal(f.brand, 'Ferrero');
  assert.deepEqual(scale(f.per100, 15).kcal, 81);
  assert.equal(fromOff({ product_name: 'X', nutriments: {} }), null);
});

test('starting targets require explicit inputs', () => {
  const base = { name: '', unit: 'kg' as const, goal: 'hypertrophy' as const, experience: 'intermediate' as const, days: 4, minutes: 60, equipment: [], onboarded: true };
  assert.equal(startingTargets({ ...base, sex: null, birthYear: null, heightCm: null }, 80), null);
  const t = startingTargets({ ...base, sex: 'male', birthYear: 1995, heightCm: 180 }, 80)!;
  assert.ok(t.kcal > 2400 && t.kcal < 3400, String(t.kcal));
  assert.equal(t.protein, 144);
});

test('training file: plans and history by date, with unknown exercises rejected', () => {
  const all = [{ id: 'db-bench-press', name: 'DB Bench Press' }, { id: 'f-dumbbell-bench-press', name: 'Dumbbell Bench Press' }] as Exercise[];
  const file = {
    format: 'kinetic-training', version: 1, id: 'w', name: 'Week',
    entries: [
      { id: 'a', date: '2026-10-22', name: 'Past', type: 'strength', exercises: [{ exerciseId: 'Dumbbell_Bench_Press', sets: 2 }], performed: { sets: [{ exerciseId: 'Dumbbell_Bench_Press', reps: 10, loadKg: 20, rir: 2 }] } },
      { id: 'b', date: '2099-10-26', name: 'Next', type: 'strength', exercises: [{ exerciseId: 'db-bench-press', sets: 3 }] },
      { id: 'c', date: '2099-10-27', name: 'Run', type: 'cardio', intervals: { activityType: 'Running', workSeconds: 60, recoverySeconds: 90, rounds: 5, countdownSeconds: 10 } },
    ],
  };
  const r = parseTrainingFile(JSON.stringify(file), all, { sessions: [], cardio: [] });
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.rows.map((x) => x.kind), ['history', 'plan', 'plan']);
  assert.equal(r.sessions[0].sets[0].exerciseId, 'f-dumbbell-bench-press');
  assert.equal(r.cardio[0].plan!.countdown, 10);
  const bad = parseTrainingFile(JSON.stringify({ ...file, entries: [{ id: 'x', date: '2026-10-01', type: 'strength', exercises: [{ exerciseId: 'nope' }] }] }), all, { sessions: [], cardio: [] });
  assert.equal(bad.errors.length, 1);
});

test('two dumbbells count double in volume and e1RM', async () => {
  const { volumeLoad, totalLoad, strengthTrend } = await import('./calc.ts');
  const pair = set(10, 20, 2, { implements: 2 });
  assert.equal(totalLoad(pair), 40);
  assert.equal(volumeLoad([pair]), 400);
  assert.equal(volumeLoad([set(10, 20)]), 200);
  const t = strengthTrend([session('2026-10-01', [pair])], 'bench-press');
  assert.ok(Math.abs(t[0].value - 40 * (1 + 10 / 30)) < 1e-9);
});

test('imports never delete other data and ask about days that already have logs', async () => {
  const { applyChoices, needsChoice } = await import('./importer.ts');
  const all = [{ id: 'bench-press', name: 'Barbell Bench Press' }, { id: 'squat', name: 'Barbell Back Squat' }] as Exercise[];
  const mine = session('2026-09-14', [set(8, 80)], { id: 'mine-1', name: 'My push day' });
  const other = session('2026-09-20', [set(5, 100)], { id: 'mine-2' });
  const text = '```json\n' + JSON.stringify({
    format: 'beyond-training', version: 1, id: 'history',
    entries: [
      { id: 'a', date: '2026-09-14', type: 'strength', name: 'Push', performed: { sets: [{ name: 'Bench Press', reps: 6, loadKg: 85 }] } },
      { id: 'b', date: '2026-09-15', type: 'strength', name: 'Legs', performed: { sets: [{ name: 'squat', reps: 5, loadKg: 100 }] } },
    ],
  }) + '\n```';
  const r = parseTrainingFile(text, all, { sessions: [mine, other], cardio: [] });
  assert.deepEqual(r.errors, []);
  assert.equal(r.sessions[0].sets[0].exerciseId, 'bench-press');
  assert.deepEqual(r.rows.map(needsChoice), [true, false]);
  assert.equal(r.rows[0].clashes[0].id, 'mine-1');
  // Default keeps mine: only the clash-free day comes in, nothing is removed.
  const keep = applyChoices(r, {});
  assert.deepEqual(keep.sessions.map((x) => x.id), ['imp-history-b']);
  assert.deepEqual(keep.remove, []);
  const take = applyChoices(r, { 'imp-history-a': 'import' });
  assert.deepEqual(take.remove, ['mine-1']);
  const both = applyChoices(r, { 'imp-history-a': 'both' });
  assert.equal(both.sessions.length, 2);
  assert.deepEqual(both.remove, []);
});

test('GPS distance ignores jitter and jumps; pace and target parsing', async () => {
  const { step, haversine, rollingPace, targetPace, onPace, formatPace } = await import('./track.ts');
  const at = (m: number, s: number, accuracy = 5) => ({ lat: 48.85 + m / 111195, lon: 2.35, t: s * 1000, accuracy });
  assert.ok(Math.abs(haversine(at(0, 0), at(1000, 0)) - 1000) < 1);
  // 1 km in 5 min of good fixes every 10 s
  let anchor = null as Parameters<typeof step>[0], meters = 0;
  const samples: { t: number; m: number }[] = [];
  for (let s = 0; s <= 300; s += 10) {
    const r = step(anchor, at((s / 300) * 1000, s), 'Running')!;
    anchor = r.anchor; meters += r.add; samples.push({ t: s * 1000, m: meters });
  }
  assert.ok(Math.abs(meters - 1000) < 1);
  assert.equal(step(anchor, at(1001, 301), 'Running')!.add, 0); // 1 m of jitter
  assert.equal(step(anchor, at(1500, 302), 'Running'), null); // 500 m in a second
  assert.equal(step(anchor, at(1010, 305, 80), 'Running'), null); // imprecise fix
  assert.ok(Math.abs(rollingPace(samples, 300000)! - 300) < 1);
  assert.equal(targetPace('4:30 /km'), 270);
  assert.ok(Math.abs(targetPace('8:03/mi')! - 300.1) < 0.5);
  assert.equal(targetPace('Easy jog'), null);
  assert.ok(onPace(275, 270) && !onPace(290, 270));
  assert.equal(formatPace(299.6), '5:00');
});

test('import rules: type, empty workouts, ranges, cardio minutes and dumbbell count', () => {
  const all = [{ id: 'db-press', name: 'Dumbbell Shoulder Press', equipment: 'dumbbell' }, { id: 'goblet', name: 'Goblet Squat', equipment: 'dumbbell' }] as Exercise[];
  const file = (entries: unknown[]) => JSON.stringify({ format: 'beyond-training', version: 1, id: 'r', entries });
  const none = { sessions: [], cardio: [] };
  assert.match(parseTrainingFile(file([{ id: 'a', date: '2026-01-05', type: 'yoga' }]), all, none).errors[0], /type must be/);
  assert.match(parseTrainingFile(file([{ id: 'a', date: '2026-01-05' }]), all, none).errors[0], /needs "exercises"/);
  const r = parseTrainingFile(file([
    { id: 'a', date: '2099-01-05', exercises: [{ name: 'Dumbbell Shoulder Press', sets: 40, minReps: 12, maxReps: 6, rir: 9, warmupSets: 9 }] },
    { id: 'b', date: '2026-01-06', performed: { sets: [{ name: 'Dumbbell Shoulder Press', reps: 8, loadKg: 20 }, { name: 'Goblet Squat', reps: 10, loadKg: 24 }] } },
    { id: 'c', date: '2026-01-07', type: 'cardio', intervals: { workSeconds: 1800 }, performed: { distanceKm: 5 } },
  ]), all, none);
  assert.deepEqual(r.errors, []);
  const p = r.sessions[0].plan[0];
  assert.deepEqual([p.sets, p.minReps, p.maxReps, p.rir, p.warmupSets], [10, 12, 12, 5, 5]);
  assert.deepEqual(r.sessions[1].sets.map((s) => s.implements), [2, 1]);
  assert.equal(r.cardio[0].minutes, 30);
});

test('supplements: label values, dose maths and reminders skip ticked days', async () => {
  const { supplementFromOff, doseNutrients, doseMicros, formatDose, reminderPlan } = await import('./supplements.ts');
  const p = supplementFromOff({ code: '123', product_name: 'Multi', brands: 'Acme', nutriments: { 'vitamin-c_serving': 0.08, 'vitamin-c_unit': 'mg', 'vitamin-d_100g': 0.0005 }, serving_quantity: 1 })!;
  const multi = { ...p, id: 'm', dose: 1, unit: 'tablet' as const, time: '08:00', createdAt: '2026-01-01T00:00:00Z' };
  assert.equal(formatDose(multi), '1 tablet');
  assert.deepEqual(doseMicros(multi), [{ key: 'vitaminC', label: 'Vitamin C', amount: 80, unit: 'mg' }, { key: 'vitaminD', label: 'Vitamin D', amount: 5, unit: 'µg' }]);
  assert.deepEqual(doseNutrients(multi)?.micro, { vitaminC: 80, vitaminD: 5 }); // vitamins count even with no energy
  const creatine = { ...multi, id: 'c', name: 'Creatine Monohydrate', unit: 'g' as const, dose: 3, per100: null, serving: undefined, micros: [] };
  assert.deepEqual(doseNutrients(creatine)?.micro, { creatine: 3 }); // a creatine powder counts its own grams
  const whey = { ...multi, id: 'w', name: 'Whey', unit: 'g' as const, dose: 30, per100: { kcal: 400, protein: 80, carbs: 6, fat: 6 }, micros: [], serving: undefined, time: '08:00' };
  assert.deepEqual(doseNutrients(whey), { kcal: 120, protein: 24, carbs: 1.8, fat: 1.8 });
  const now = new Date(2026, 0, 10, 9, 0);
  const plan = reminderPlan([multi, whey], [], now, 3);
  assert.equal(plan.length, 2); // today's 08:00 has passed; the next two mornings remain
  assert.match(plan[0].body, /Multi · 1 tablet\nWhey · 30 g/);
  const ticked = [{ id: 'i', date: '2026-01-11', supplementId: 'm', name: 'Multi', dose: '1 tablet', takenAt: '', nutrients: null }];
  assert.doesNotMatch(reminderPlan([multi, whey], ticked, now, 3)[0].body, /Multi/);
});

test('records: first time, heavier, more reps above 10, nothing when matched', () => {
  const s1 = session('2026-10-21', [set(12, 35, 4, { exerciseId: 'leg-press' }), set(12, 45, 4, { exerciseId: 'leg-press' })]);
  assert.deepEqual(personalRecords([s1], s1).map((p) => p.kind), ['first']);
  const heavier = session('2026-10-25', [set(12, 50, 4, { exerciseId: 'leg-press' })]);
  assert.deepEqual(personalRecords([s1, heavier], heavier).map((p) => [p.kind, p.value]), [['weight', 50]]);
  const moreReps = session('2026-10-25', [set(15, 45, 3, { exerciseId: 'leg-press' })]);
  // 15 reps is past the 10-rep limit of the strength estimate (the same on every screen), so it is a
  // record for reps at this weight, not an estimated-max record.
  assert.deepEqual(personalRecords([s1, moreReps], moreReps).map((p) => p.kind), ['reps']);
  const same = session('2026-10-25', [set(12, 45, 4, { exerciseId: 'leg-press' })]);
  assert.equal(personalRecords([s1, same], same).length, 0);
});

test('USDA branded food: macros, salt from sodium, vitamins as micronutrients', async () => {
  const { fromFdc } = await import('./fdc.ts');
  const f = fromFdc({
    fdcId: 1, description: 'MULTIVITAMIN DRINK', brandOwner: 'Acme', gtinUpc: '0820213063520', dataType: 'Branded', servingSize: 250, servingSizeUnit: 'ml',
    foodNutrients: [
      { nutrientId: 1008, value: 40 }, { nutrientId: 1003, value: 0 }, { nutrientId: 1005, value: 10 }, { nutrientId: 1004, value: 0 },
      { nutrientId: 1093, value: 20 }, { nutrientId: 1162, value: 24 }, { nutrientId: 1114, value: 1 },
    ],
  })!;
  assert.equal(f.name, 'Multivitamin Drink');
  assert.equal(f.basis, 'ml');
  assert.equal(f.per100.kcal, 40);
  assert.equal(f.per100.salt, 0.05);
  assert.deepEqual(f.per100.micro, { sodium: 20, vitaminC: 24, vitaminD: 1 });
});

test('pace windows: values, ranges, miles, paces inside cues', async () => {
  const { readPace, paceInText, cueWords, paceVerdict, formatPaceRange } = await import('./track.ts');
  assert.deepEqual(readPace('7:30'), { fast: 450, slow: 450 });
  assert.deepEqual(readPace('7:15-8:15 /km'), { fast: 435, slow: 495 });
  assert.deepEqual(readPace('8:15–7:15 min/km'), { fast: 435, slow: 495 });
  assert.deepEqual(readPace({ from: '7:15', to: '8:15' }), { fast: 435, slow: 495 });
  assert.deepEqual(readPace(450), { fast: 450, slow: 450 });
  assert.equal(readPace('fast'), undefined);
  assert.equal(readPace('1:55 /500m'), undefined);
  assert.equal(readPace(undefined), null);
  assert.equal(Math.round(readPace('12:00 /mi')!.fast), 447);
  assert.deepEqual(paceInText('Easy walk 10:00–12:00 min/km'), { fast: 600, slow: 720 });
  assert.equal(paceInText('Easy jog'), null);
  assert.equal(cueWords('Easy walk 10:00–12:00 min/km'), 'Easy walk');
  assert.equal(cueWords('7:30 /km'), '');
  const w = { fast: 435, slow: 495 };
  assert.equal(paceVerdict(470, w), 'on');
  assert.equal(paceVerdict(530, w), 'slow');
  assert.equal(paceVerdict(400, w), 'fast');
  assert.equal(formatPaceRange(w), '7:15–8:15 /km');
  assert.equal(formatPaceRange({ fast: 450, slow: 450 }), '7:30 /km');
});

test('import: a run/walk entry keeps its paces, cues and lengths; bad values are named', async () => {
  const { readIntervals } = await import('./importer.ts');
  const plan = readIntervals({
    activityType: 'Running', warmupSeconds: 300, workSeconds: 90, recoverySeconds: 120, rounds: 6, cooldownSeconds: 300,
    workCue: '7:30 /km', recoveryCue: 'Easy walk 10:00–12:00 min/km', countdownSeconds: 5,
  });
  assert.ok(typeof plan !== 'string');
  assert.deepEqual(plan.workPace, { fast: 450, slow: 450 });
  assert.deepEqual(plan.recoveryPace, { fast: 600, slow: 720 });
  assert.equal(plan.rounds, 6);
  assert.equal(plan.countdown, 5);
  const explicit = readIntervals({ activityType: 'jog', workMinutes: 2, rounds: 3, workPace: '7:15-8:15', warmupPace: '10:30-12:30', warmupMinutes: 5, warmupCue: 'Brisk walk' });
  assert.ok(typeof explicit !== 'string');
  assert.equal(explicit.activity, 'Running');
  assert.equal(explicit.workSeconds, 120);
  assert.equal(explicit.warmupSeconds, 300);
  assert.deepEqual(explicit.warmupPace, { fast: 630, slow: 750 });
  assert.match(readIntervals({ activityType: 'Skating', workSeconds: 60 }) as string, /not one of/);
  assert.match(readIntervals({ workSeconds: 60, workPace: 'quick' }) as string, /workPace "quick" is not a pace/);
  assert.match(readIntervals({ workSeconds: 60, rounds: 0 }) as string, /rounds/);
});

test('voice coach lines: phase, length, round, rounds left, cue and pace', async () => {
  const { announce, timeline } = await import('./intervals.ts');
  const p: IntervalPlan = {
    activity: 'Running', warmupSeconds: 300, workSeconds: 90, recoverySeconds: 120, rounds: 3, cooldownSeconds: 300,
    workCue: 'Jog', recoveryCue: 'Easy walk 10:00–12:00 min/km', countdown: 5, workPace: { fast: 450, slow: 450 },
  };
  const t = timeline(p);
  assert.equal(announce(p, t, 0), 'Warm-up, 5 minutes. Easy.');
  assert.equal(announce(p, t, 1), 'Round 1 of 3. Work, 90 seconds. Jog. Target pace 7 30 per kilometre.');
  assert.equal(announce(p, t, 2), 'Recover, 2 minutes. 2 rounds to go. Easy walk. Pace 10 to 12 minutes per kilometre.');
  assert.equal(announce(p, t, 5), 'Last round, 3 of 3. Work, 90 seconds. Jog. Target pace 7 30 per kilometre.');
  assert.equal(announce(p, t, 6), 'All rounds done. Cool-down, 5 minutes. Ease down.');
  assert.equal(announce(p, t, 7), 'Workout complete. Well done.');
});

test('supplement pack: what is left, days left and when to say buy it again', async () => {
  const { stockLeft, daysLeft, restockAt, doseInUnit, formatAmount } = await import('./supplements.ts');
  const base = { id: 's', name: 'Creatine', brand: null, image: null, barcode: null, time: '08:00', per100: null, micros: [], createdAt: '2026-10-01T00:00:00Z' };
  const caps = { ...base, dose: 2, unit: 'capsule' as const, servingG: 0.5, stock: { total: 60, unit: 'capsule' as const, left: 10, at: '2026-10-20T00:00:00Z' } };
  const tick = (date: string) => ({ id: date, date, supplementId: 's', name: 'Creatine', dose: '2 capsules', takenAt: `${date}T08:05:00Z`, nutrients: null });
  const intakes = [tick('2026-10-19'), tick('2026-10-21'), tick('2026-10-22')];
  assert.equal(stockLeft(caps, intakes), 6); // the tick before the pack was set does not count
  assert.equal(daysLeft(caps, intakes), 3);
  // Three doses left, today's not taken: they last today, tomorrow and the day after, so remind today.
  const now = new Date(2026, 9, 23, 7, 0);
  assert.equal(restockAt(caps, intakes, now)!.getDate(), 23);
  // Today's taken: three doses cover the next three days; remind tomorrow.
  assert.equal(restockAt(caps, [...intakes.slice(0, 2), tick('2026-10-23')], now)!.getDate(), 24);
  // A 5 g dose from a pack weighed in grams; capsules counted from a dose in grams.
  const powder = { ...base, dose: 5, unit: 'g' as const, servingG: null, stock: { total: 500, unit: 'g' as const, left: 500, at: '2026-10-20T00:00:00Z' } };
  assert.equal(daysLeft(powder, []), 100);
  assert.equal(doseInUnit({ dose: 1, unit: 'g', servingG: 0.5 }, 'capsule'), 2);
  assert.equal(doseInUnit({ dose: 2, unit: 'scoop', servingG: null }, 'g'), null);
  assert.equal(formatAmount(6, 'capsule'), '6 capsules');
  assert.equal(formatAmount(380.4, 'g'), '380 g');
});

test('intake reminders come back until answered, and a skip counts as an answer', async () => {
  const { reminderPlan } = await import('./supplements.ts');
  const x = { id: 'c', name: 'Creatine', brand: null, image: null, barcode: null, dose: 5, unit: 'g' as const, time: '08:00', per100: null, servingG: null, micros: [], createdAt: '2026-01-01T00:00:00Z' };
  const now = new Date(2026, 0, 10, 8, 20);
  const plan = reminderPlan([x], [], now, 2, { nags: [15, 30, 60] });
  // Today 08:00 has passed: its 08:30 and 09:00 repeats remain, then tomorrow's reminder and its three repeats.
  assert.deepEqual(plan.map((r) => r.id), ['intake-2026-01-10-0800-n2', 'intake-2026-01-10-0800-n3', 'intake-2026-01-11-0800', 'intake-2026-01-11-0800-n1', 'intake-2026-01-11-0800-n2', 'intake-2026-01-11-0800-n3']);
  const skipped = reminderPlan([x], [], now, 2, { nags: [15, 30, 60], skipped: [{ supplementId: 'c', date: '2026-01-10' }] });
  assert.equal(skipped[0].id, 'intake-2026-01-11-0800');
});

test('pack size from a label quantity', async () => {
  const { packFromText } = await import('./supplements.ts');
  assert.deepEqual(packFromText('120 capsules'), { total: 120, unit: 'capsule' });
  assert.deepEqual(packFromText('1 kg'), { total: 1000, unit: 'g' });
  assert.deepEqual(packFromText('300g'), { total: 300, unit: 'g' });
  assert.deepEqual(packFromText('60 gélules'), { total: 60, unit: 'capsule' });
  assert.deepEqual(packFromText('90 comprimés'), { total: 90, unit: 'tablet' });
  assert.deepEqual(packFromText('0,5 l'), { total: 500, unit: 'ml' });
  assert.equal(packFromText(''), null);
});

test('weight for a target RIR from a set done with its RIR', async () => {
  const { loadForRir } = await import('./calc.ts');
  // 100 kg x 8 with 2 in reserve = 10 possible. 8 reps at RIR 1 wants 9 possible: a little heavier.
  assert.equal(Math.round(loadForRir({ loadKg: 100, reps: 8, rir: 2 }, 8, 1)! * 10) / 10, 102.6);
  // Same reps and RIR: same weight.
  assert.ok(Math.abs(loadForRir({ loadKg: 60, reps: 10, rir: 2 }, 10, 2)! - 60) < 1e-9);
  // Too easy last time (RIR 5 at 10 reps) for 10 at RIR 2: heavier.
  assert.ok(loadForRir({ loadKg: 25, reps: 10, rir: 5 }, 10, 2)! > 25);
  assert.equal(loadForRir({ loadKg: 25, reps: 10, rir: null }, 10, 2), null);
  // High reps: 45 kg x 18 at RIR 3 (21 possible) for 15 at RIR 2 (17): heavier, about 48.8 kg (a cable crunch).
  assert.equal(Math.round(loadForRir({ loadKg: 45, reps: 18, rir: 3 }, 15, 2)! * 10) / 10, 48.8);
  // But not to a target far from the set: 23 possible down to 12 is past what the formulas agree on.
  assert.equal(loadForRir({ loadKg: 25, reps: 20, rir: 3 }, 10, 2), null);
  assert.equal(loadForRir({ loadKg: 25, reps: 30, rir: 3 }, 28, 2), null); // past 30 possible
});

test('import: rest days, the period, and replacing what is planned in it', async () => {
  const { parseTrainingFile, applyChoices } = await import('./importer.ts');
  const all = [{ id: 'bench-press', name: 'Barbell Bench Press', primary: [], secondary: [], equipment: 'barbell' }] as any;
  const file = JSON.stringify({ format: 'beyond-training', version: 1, id: 'f', entries: [
    { id: 'a', date: '2030-01-01', type: 'strength', exercises: [{ name: 'Bench Press' }] },
    { id: 'r', date: '2030-01-02', type: 'rest' },
    { id: 'b', date: '2030-01-04', type: 'strength', exercises: [{ name: 'Bench Press' }] },
  ] });
  const mine = { id: 'm', programId: null, dayId: null, name: 'Mine', date: '2030-01-03', plan: [], sets: [], startedAt: null, finishedAt: null, sessionRpe: null, notes: '' };
  const r = parseTrainingFile(file, all, { sessions: [mine], cardio: [] });
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.period, { from: '2030-01-01', until: '2030-01-04' });
  assert.deepEqual(r.rest, ['2030-01-02']);
  assert.deepEqual(r.plannedInPeriod.map((x) => x.id), ['m']);
  const keep = applyChoices(r, {});
  assert.deepEqual(keep.remove, []);
  assert.deepEqual(keep.rest.days, ['2030-01-02']);
  const replace = applyChoices(r, {}, 'replace');
  assert.deepEqual(replace.remove, ['m']);
  assert.deepEqual(replace.rest.days, ['2030-01-02', '2030-01-03']); // the empty day becomes rest too
  assert.equal(replace.sessions.length, 2);
});

test('cardio: WHO minutes, VDOT, Riegel, load ratio', async () => {
  const { guidelineMinutes, vdot, riegel, fitness, loadReport } = await import('./cardioStats.ts');
  const c = (date: string, minutes: number, rpe: number | null, extra: Partial<CardioSession> = {}): CardioSession =>
    ({ id: date + minutes, date, activity: 'Running', minutes, distanceKm: null, rpe, avgHr: null, plan: null, completed: true, notes: '', ...extra });
  const week = guidelineMinutes([c('2026-10-20', 30, 5), c('2026-10-22', 20, 8)], Date.parse('2026-10-19T00:00:00'), Date.parse('2026-10-26T00:00:00'));
  assert.deepEqual(week, { moderate: 30, vigorous: 20, equivalent: 70 });
  // A 20:00 5 km is VDOT ~49.8 on the Daniels tables.
  assert.ok(Math.abs(vdot(5, 20)! - 49.8) < 0.5);
  assert.ok(Math.abs(riegel(5, 20, 10) - 41.7) < 0.1);
  // Intervals and easy runs do not count as a race effort.
  assert.equal(fitness([c('2026-10-20', 30, 5, { distanceKm: 5 })]), null);
  assert.equal(fitness([c('2026-10-20', 25, 8, { distanceKm: 5, plan: { activity: 'Running', warmupSeconds: 0, workSeconds: 60, recoverySeconds: 60, rounds: 6, cooldownSeconds: 0, workCue: '', recoveryCue: '', countdown: 5 } })]), null);
  assert.equal(Math.round(fitness([c('2026-10-20', 20, 8, { distanceKm: 5 })])!.vdot), 50);
  const days = [
    ...[1, 2, 3, 4].map((w) => ({ date: new Date(2026, 9, 25 - 7 * w).toISOString().slice(0, 10), load: 300 })),
    { date: '2026-10-24', load: 600 },
  ];
  const r = loadReport(days, new Date(2026, 9, 25, 12));
  assert.equal(r.ratio, 2);
});

test('planned sets: warm-up ramp up to the weight that should leave the target RIR', async () => {
  const { planSets } = await import('./calc.ts');
  const p: Prescription = { exerciseId: 'bench-press', sets: 3, minReps: 8, maxReps: 12, rir: 2, restSeconds: 150, loadKg: null, warmupSets: 2 };
  const done = session('2026-10-20', [set(10, 60, 4, { exerciseId: 'bench-press' })]);
  const r = planSets(p, [done], (kg) => Math.round(kg / 2.5) * 2.5);
  // 60 × 10 with 4 left: easy, but the top of the range (12) was not reached by every planned set, so the weight stays.
  assert.equal(r.workKg, 60);
  assert.deepEqual(r.warmups.map((w) => [w.kg, w.reps]), [[25, 6], [47.5, 4]]);
  assert.equal(r.working.length, 3);
  assert.equal(r.working[0].reps, '8–12');
  assert.equal(planSets({ ...p, loadKg: 70 }, [done], (kg) => kg).workKg, 70);
  assert.equal(planSets(p, [], (kg) => kg).workKg, null);
});

test('import: warm-ups written out per exercise replace the default ramp', async () => {
  const { parseTrainingFile } = await import('./importer.ts');
  const { planSets } = await import('./calc.ts');
  const all = [{ id: 'bench-press', name: 'Barbell Bench Press', primary: [], secondary: [], equipment: 'barbell' }] as any;
  const file = JSON.stringify({ format: 'beyond-training', version: 1, id: 'w', entries: [
    { id: 'a', date: '2030-01-01', type: 'strength', exercises: [{ name: 'Bench Press', sets: 3, minReps: 6, maxReps: 10, loadKg: 80, warmups: [{ percent: 40, reps: 10 }, { percent: 60, reps: 6 }, { percent: 80, reps: 3 }] }] },
  ] });
  const r = parseTrainingFile(file, all, { sessions: [], cardio: [] });
  const p = r.sessions[0].plan[0];
  assert.equal(p.warmupSets, 3);
  assert.deepEqual(planSets(p, [], (kg) => kg).warmups.map((w) => [w.kg, w.reps]), [[32, 10], [48, 6], [64, 3]]);
});

test('bodyweight exercises move their share of body weight, holds and bands none', async () => {
  const { bodyShare, bodyKg, bodyWeightOn, fillBodyKg } = await import('./bodyweight.ts');
  const ex = (name: string, extra: Partial<Exercise> = {}) => ({ id: name, name, equipment: 'bodyweight', category: 'strength', force: 'push', ...extra }) as Exercise;
  assert.equal(bodyShare(ex('Push-Up'))?.share, 0.66);
  assert.equal(bodyShare(ex('Knee Push Ups'))?.share, 0.52);
  assert.equal(bodyShare(ex('Decline Push-Up'))?.share, 0.72);
  assert.equal(bodyShare(ex('Archer Pull Ups', { force: 'pull' }))?.share, 0.96);
  assert.equal(bodyShare(ex('Behind-the-Neck Pull-Up', { force: 'pull' }))?.share, 0.96);
  assert.equal(bodyShare(ex('Step-up with Knee Raise'))?.share, 0.89);
  assert.equal(bodyShare(ex('Hanging Leg Raise', { force: 'pull' }))?.share, 0.41);
  assert.equal(bodyShare(ex('Bodyweight Squat'))?.share, 0.77);
  assert.equal(bodyShare(ex('Plank', { force: 'static' })), null);
  assert.equal(bodyShare(ex('Band Pull Apart', { equipment: 'band' })), null);
  assert.equal(bodyKg(ex('Push-Up'), 80), 52.8);
  const body = [{ date: '2026-09-01', weightKg: 80 }, { date: '2026-10-01', weightKg: 78 }];
  assert.equal(bodyWeightOn(body, '2026-09-20T10:00:00Z'), 80);
  assert.equal(bodyWeightOn(body, '2026-08-01T10:00:00Z'), 80);
  const byId = { 'Pull-Up': ex('Pull-Up', { force: 'pull' }), 'bench-press': ex('Bench', { equipment: 'barbell' }) };
  const old = [session('2026-10-02', [set(10, 0, 2, { exerciseId: 'Pull-Up', completedAt: '2026-10-02T10:00:00Z' }), set(8, 60)])];
  const filled = fillBodyKg(old, body, byId);
  assert.equal(filled[0].sets[0].bodyKg, 74.9);
  assert.equal(filled[0].sets[1].bodyKg, undefined);
  assert.equal(fillBodyKg(filled, body, byId), filled);
});

test('body weight counts in load, volume and records', async () => {
  const { totalLoad, volumeLoad, setKg } = await import('./calc.ts');
  const pull = set(10, 5, 2, { exerciseId: 'Pull-Up', bodyKg: 76.8 });
  assert.equal(setKg(pull), 81.8);
  assert.equal(totalLoad(pull), 81.8);
  assert.equal(Math.round(volumeLoad([pull])), 818);
  assert.equal(progression([], { exerciseId: 'Pull-Up', sets: 3, minReps: 6, maxReps: 10, rir: 2, restSeconds: 120, loadKg: null } as Prescription, 2.5, true).title, 'Find your reps');
});

test('one live load suggestion: today first (warm-ups count), a 5+ warm-up only raises', async () => {
  const { liveAim } = await import('./calc.ts');
  const last = [set(10, 60, 2), set(9, 60, 1)];
  // Nothing today: from last time's latest rated working set.
  const a = liveAim([], last, 10, 2)!;
  assert.equal(a.when, 'last');
  assert.equal(Math.round(a.kg * 10) / 10, Math.round(((60 * (1 + 10 / 30)) / (1 + 12 / 30)) * 10) / 10);
  // A warm-up rated 3 just now drives it.
  const warm = set(5, 70, 3, { warmup: true });
  const b = liveAim([warm], last, 10, 2)!;
  assert.equal(b.when, 'today');
  assert.equal(b.from, warm);
  assert.equal(b.floor, false);
  // Rated 5+ it is only a floor.
  assert.equal(liveAim([set(6, 40, 5, { warmup: true })], [], 10, 2)!.floor, true);
  // No rated set at all: no suggestion (the progression rule speaks instead).
  assert.equal(liveAim([set(8, 50, null)], [], 10, 2), null);
});

test('one-sided sets keep both sides; volume counts each, strength uses the weaker side', async () => {
  const { eachSide, fromSides, repsText } = await import('./sides.ts');
  const { setVolume, volumeLoad } = await import('./calc.ts');
  const ex = (name: string, extra: Partial<Exercise> = {}) => ({ id: name, name, equipment: 'dumbbell', category: 'strength', force: 'pull', ...extra }) as Exercise;
  assert.equal(eachSide(ex('One-Arm Dumbbell Row')), true);
  assert.equal(eachSide(ex('Bulgarian Split Squat', { force: 'push' })), true);
  assert.equal(eachSide(ex('Cable Lateral Raise', { unilateral: true } as any)), true);
  assert.equal(eachSide(ex('Dumbbell Bench Press')), false);
  assert.equal(eachSide(ex('Dumbbell Overhead Carry', { unilateral: true } as any)), false);
  const entered = fromSides({ kg: 12, reps: 10 }, { kg: 14, reps: 8 });
  assert.equal(entered.loadKg, 12);
  assert.equal(entered.reps, 8);
  const s = set(entered.reps, entered.loadKg, 2, { sides: entered.sides });
  assert.equal(setVolume(s), 12 * 10 + 14 * 8);
  assert.equal(volumeLoad([s]), 232);
  assert.equal(repsText(s), '10|8');
});

test('cable attachments: which exercises, defaults and import names', async () => {
  const { takesAttachment, defaultAttachment, parseAttachment } = await import('./attachments.ts');
  const ex = (name: string, equipment = 'cable') => ({ id: name, name, equipment, category: 'strength', force: 'pull' }) as Exercise;
  assert.equal(takesAttachment(ex('Lat Pulldown')), true);
  assert.equal(takesAttachment(ex('Seated Cable Row')), true);
  assert.equal(takesAttachment(ex('One-Arm Lat Pulldown')), false);
  assert.equal(takesAttachment(ex('Straight-Arm Pulldown')), false);
  assert.equal(takesAttachment(ex('Barbell Row', 'barbell')), false);
  assert.equal(defaultAttachment(ex('V-Bar Pulldown')), 'v-handle');
  assert.equal(defaultAttachment(ex('Wide Grip Seated Cable Row')), 'neutral-wide');
  assert.equal(defaultAttachment(ex('Seated Cable Row')), 'v-handle');
  assert.equal(parseAttachment('Medium parallel grip'), 'neutral-medium');
  assert.equal(parseAttachment('lat-bar'), 'lat-bar');
  assert.equal(defaultAttachment(ex('Wide-Grip Lat Pulldown')), 'lat-bar');
  assert.equal(parseAttachment('rope'), undefined);
});

test('back in detail: pulldown grips change little, row grips move lats vs traps', async () => {
  const { backFocus } = await import('./backFocus.ts');
  const ex = (name: string, equipment = 'cable') => ({ id: name, name, equipment, category: 'strength', force: 'pull' }) as Exercise;
  const lead = (b: any) => b.parts.filter(([, l]: any) => l === 3).map(([p]: any) => p).sort();
  // Every pulldown grip: the lats lead (2025, 7 grips; Andersen 2014).
  for (const a of ['neutral-wide', 'v-handle', 'lat-bar']) assert.deepEqual(lead(backFocus(ex('Lat Pulldown'), a)), ['lats']);
  // Rows: close for the lats, wide for the traps and rear delts (Padovan 2025).
  assert.deepEqual(lead(backFocus(ex('Seated Cable Row'), 'v-handle')), ['lats']);
  assert.deepEqual(lead(backFocus(ex('Seated Cable Row'), 'neutral-wide')), ['midTraps', 'rearDelts']);
  assert.deepEqual(lead(backFocus(ex('Wide Grip Seated Cable Row'))), ['midTraps', 'rearDelts']);
  // The bent-over row loads the lower back most (Fenwick 2009).
  assert.ok(backFocus(ex('Bent-Over Barbell Row', 'barbell'))!.parts.some(([p, l]) => p === 'lowerBack' && l === 3));
  // Chin-ups bring in the biceps (Youdas 2010).
  assert.deepEqual(lead(backFocus(ex('Chin-Ups', 'bodyweight'))), ['biceps', 'lats']);
  // Not back exercises.
  for (const n of ['Crow Pose', 'Narrow Stance Squats', 'Barbell Upright Row', 'Medicine Ball Side Throw']) assert.equal(backFocus(ex(n)), null);
});

test('correcting a weigh-in moves the bodyweight sets of its days with it', async () => {
  const { refillBodyKg } = await import('./bodyweight.ts');
  const pull = { id: 'pull-up', name: 'Pull-Up', equipment: 'bodyweight', category: 'strength', force: 'pull' } as Exercise;
  const byId = { 'pull-up': pull };
  const sessions = [
    session('2026-10-02', [set(10, 0, 2, { exerciseId: 'pull-up', completedAt: '2026-10-02T10:00:00Z', bodyKg: 76.8 })]),
    session('2026-10-20', [set(10, 0, 2, { exerciseId: 'pull-up', completedAt: '2026-10-20T10:00:00Z', bodyKg: 74.9 })]),
  ];
  // The first weigh-in (80 kg) was really 82 kg: only the set before the second weigh-in changes.
  const out = refillBodyKg(sessions, [{ date: '2026-10-01', weightKg: 82 }, { date: '2026-10-15', weightKg: 78 }], byId);
  assert.equal(out[0].sets[0].bodyKg, 78.7);
  assert.equal(out[1].sets[0].bodyKg, 74.9);
  assert.equal(out[1], sessions[1]);
});

test('muscle fatigue and strength views from logged sets', async () => {
  const { muscleFatigue, muscleStrength } = await import('./muscles.ts');
  const chest = { id: 'bench', name: 'Bench', equipment: 'barbell', category: 'strength', force: 'push', primary: ['chest'], secondary: ['triceps'], muscles: [] } as unknown as Exercise;
  const byId = { bench: chest };
  const now = Date.parse('2026-11-08T18:00:00Z');
  const at = (h: number) => new Date(now - h * 3600000).toISOString();
  // 6 hard sets yesterday, two at 1 RIR: fatigued for 48 h (Morán-Navarro 2017), triceps half.
  const yesterday = session('2026-11-07', Array.from({ length: 6 }, (_, i) => set(8, 80, i < 2 ? 1 : 2, { exerciseId: 'bench', completedAt: at(20) })));
  const f = muscleFatigue([yesterday], byId as any, now);
  assert.equal(f.chest.hardSets, 6);
  assert.equal(f.chest.nearFailure, 2);
  assert.equal(f.chest.status, 'fatigued');
  assert.equal(Math.round((f.chest.freshAt! - now) / 3600000), 28);
  assert.equal(f.triceps.hardSets, 3);
  assert.equal(f.quadriceps.status, 'fresh');
  assert.equal(f.quadriceps.lastAt, null);
  // Strength: 80 × 8 five weeks ago, 85 × 8 last week at the same RIR: about +6%.
  const old = session('2026-10-04', [set(8, 80, 2, { exerciseId: 'bench', completedAt: at(24 * 35) })]);
  const recent = session('2026-11-01', [set(8, 85, 2, { exerciseId: 'bench', completedAt: at(24 * 7) })]);
  const s = muscleStrength([old, recent], byId as any, now);
  // The same estimate as every screen (Epley, ≤10 reps): 85/80 = +6.25%.
  assert.ok(Math.abs(s.chest.change! - 0.0625) < 1e-9);
  assert.equal(s.chest.lifts.length, 1);
  assert.equal(s.quadriceps.change, null);
});

test('detailed anatomy: parts of a muscle differ by exercise', async () => {
  const { anatomy } = await import('./anatomy.ts');
  const ex = (name: string, primary: string[], secondary: string[] = [], muscles: string[] = []) => ({ id: name, name, equipment: 'cable', category: 'strength', primary, secondary, muscles }) as unknown as Exercise;
  const lead = (name: string, primary: string[], attachment?: string, muscles: string[] = []) => anatomy(ex(name, primary, [], muscles), attachment)!.parts.filter(([, l]) => l === 3).map(([p]) => p).sort();
  // A pulldown and a chest-supported row light different parts of the back.
  assert.deepEqual(lead('Lat Pulldown', ['upper-back']), ['lats']);
  assert.deepEqual(lead('Chest Supported Row', ['upper-back']), ['lats', 'midTraps']);
  assert.deepEqual(lead('Chest Supported Row', ['upper-back'], 'neutral-wide'), ['midTraps', 'rearDelts']);
  // Incline against flat (Rodríguez-Ridao 2020).
  assert.deepEqual(lead('Incline Dumbbell Press', ['chest']), ['upperChest']);
  assert.deepEqual(lead('Barbell Bench Press', ['chest']), ['lowerChest']);
  // Deltoid heads (Campos 2020) and calves (Kinoshita 2023).
  assert.deepEqual(lead('Dumbbell Lateral Raise', ['deltoids']), ['sideDelts']);
  assert.deepEqual(lead('Seated Dumbbell Shoulder Press', ['deltoids']), ['frontDelts']);
  assert.deepEqual(lead('Seated Calf Raise', ['calves']), ['soleus']);
  assert.deepEqual(lead('Standing Calf Raise', ['calves']), ['calves']);
  // Rectus femoris only leads in the leg extension (Ema 2016).
  assert.deepEqual(lead('Leg Extension', ['quadriceps']), ['quads', 'rectusFemoris']);
  assert.ok(!lead('Barbell Back Squat', ['quadriceps', 'gluteal']).includes('rectusFemoris'));
  // Without a rule, the named muscles narrow the group: only the rear delts of "shoulders".
  assert.deepEqual(lead('Band Something', ['deltoids'], undefined, ['posterior deltoid']), ['rearDelts']);
});

test('cardio machines: settings per phase, spoken and shown; indoor means no GPS', async () => {
  const { readIntervals } = await import('./importer.ts');
  const { timeline, announce } = await import('./intervals.ts');
  const { settingsText, usesGps } = await import('./machines.ts');
  const { IMPORT_GUIDE } = await import('../importGuide.ts');
  // Every example in the guide's machine section imports.
  const blocks = IMPORT_GUIDE.split('The machine (optional)')[1].split('Targets for each phase')[0].split('Example:').slice(1)
    .map((b: string) => JSON.parse(b.split('\n').filter((l: string) => l.startsWith('    ')).join('\n')));
  assert.equal(blocks.length, 2);
  for (const b of blocks) assert.equal(typeof readIntervals(b.intervals), 'object', JSON.stringify(b));

  const walk = readIntervals(blocks[0].intervals) as any;
  assert.equal(walk.activity, 'Walking');
  assert.equal(usesGps(walk), false); // a treadmill walk is timed, not measured by GPS
  assert.equal(settingsText(walk.workSettings), '5.2 km/h · 10% incline');
  const t = timeline(walk);
  assert.equal(announce(walk, t, 1), 'Work, 25 minutes. Speed up to 5.2 kilometres an hour. Incline up to 10 percent.');

  // The StepMill sets its own activity; a range reads lowest-highest.
  const stairs = readIntervals({ machine: 'StairMaster', workSeconds: 60, workSettings: { level: 12, stepsPerMin: '95-101' } }) as any;
  assert.equal(stairs.activity, 'Stairs');
  assert.equal(settingsText(stairs.workSettings), 'Level 12 · 95–101 steps/min');
  // Rower split in m:ss, spoken with a pause.
  const row = readIntervals({ machine: 'concept2', workSeconds: 240, workSettings: { damper: 4, split500: '2:00-2:05' } }) as any;
  assert.equal(settingsText(row.workSettings), 'Damper 4 · 2:00–2:05 /500 m');
  assert.match(announce(row, timeline(row), 0), /Damper 4\. Split 2 00 to 2 05 per 500/);
  // A treadmill pace becomes a belt speed: 7:30 per km = 8 km/h.
  const run = readIntervals({ machine: 'treadmill', workSeconds: 600, workPace: '7:30' }) as any;
  assert.equal(settingsText(run.workSettings), '8 km/h');
  // An outdoor bike keeps GPS.
  assert.equal(usesGps(readIntervals({ machine: 'road bike', workSeconds: 600 }) as any), true);

  // Wrong settings stop the import with a sentence saying what is wrong.
  assert.match(readIntervals({ machine: 'treadmill', workSeconds: 60, workSettings: { level: 5 } }) as string, /Treadmill has no level/);
  assert.match(readIntervals({ machine: 'rower', workSeconds: 60, workSettings: { damper: 12 } }) as string, /damper must be from 1 to 10/);
  assert.match(readIntervals({ machine: 'rower', activityType: 'Running', workSeconds: 60 }) as string, /Rower session is Rowing/);
  assert.match(readIntervals({ machine: 'hoverboard', workSeconds: 60 }) as string, /not one of treadmill/);
  assert.match(readIntervals({ workSeconds: 60, workSettings: { level: 5 } }) as string, /needs a "machine"/);
});

test('treadmill distance from the speeds set, for the time done', async () => {
  const { readIntervals } = await import('./importer.ts');
  const { timeline } = await import('./intervals.ts');
  const { machineKm } = await import('./machines.ts');
  const p = readIntervals({ machine: 'treadmill', warmupSeconds: 300, warmupSettings: { speedKmh: 6 }, workSeconds: 1200, workSettings: { speedKmh: '9-11' } }) as any;
  // 5 min at 6 km/h = 0.5 km, then 20 min at 10 km/h = 3.33 km.
  assert.equal(Math.round(machineKm(timeline(p), 1500)! * 100) / 100, 3.83);
  // Stopped after 10 minutes: 0.5 + 5 min at 10 km/h.
  assert.equal(Math.round(machineKm(timeline(p), 600)! * 100) / 100, 1.33);
  assert.equal(machineKm(timeline(readIntervals({ machine: 'rower', workSeconds: 60 }) as any), 60), null);
});

test('cardio segments: changing settings inside one session, on any machine', async () => {
  const { readIntervals } = await import('./importer.ts');
  const { announce, phaseTitle, progressDots, timeline, totalSeconds, upNext } = await import('./intervals.ts');
  const { machineKm, settingsText, usesGps } = await import('./machines.ts');
  const { IMPORT_GUIDE } = await import('../importGuide.ts');
  // Every example in the guide's segments section imports.
  const blocks = IMPORT_GUIDE.split('### segments')[1].split('### What happens')[0].split('Example:').slice(1)
    .map((b: string) => JSON.parse(b.split('\n').filter((l: string) => l.startsWith('    ')).join('\n')));
  assert.equal(blocks.length, 5);
  for (const b of blocks) assert.equal(typeof readIntervals(b.intervals), 'object', JSON.stringify(b));

  // Two hills: 10 minutes at 6% then 10 at 10%, the speed the same.
  const hills = readIntervals(blocks[0].intervals) as any;
  const t = timeline(hills);
  assert.deepEqual(t.map((p) => [p.kind, p.seconds, p.step ?? 0]), [['warmup', 300, 0], ['work', 600, 1], ['work', 600, 2], ['cooldown', 300, 0]]);
  assert.equal(hills.workSeconds, 1200);
  assert.equal(totalSeconds(hills), 1800);
  assert.equal(usesGps(hills), false);
  assert.equal(settingsText(t[2].settings), '5.5 km/h · 10% incline');
  assert.equal(phaseTitle(hills, t[2]), 'Segment 2/2');
  // The voice says what changes, and which way; unchanged speed is left out.
  assert.equal(announce(hills, t, 1), 'Segment 1 of 2, 10 minutes. Hill. Speed up to 5.5 kilometres an hour. Incline up to 6 percent.');
  assert.equal(announce(hills, t, 2), 'Last segment, 10 minutes. Steeper. Incline up to 10 percent.');
  assert.equal(upNext(t, 1), 'Coming up: incline up to 10 percent.');
  assert.equal(upNext(t, 2), 'Coming up: speed down to 4.5 kilometres an hour. Incline down to 0 percent.');
  assert.deepEqual(progressDots(hills, t, 2), { count: 2, current: 2, done: 1 });
  assert.deepEqual(progressDots(hills, t, 3), { count: 2, current: 0, done: 2 });
  // Distance from each segment's own speed: 5 min at 5, 20 at 5.5, 5 at 4.5 km/h.
  assert.equal(Math.round(machineKm(t, 1800)! * 1000) / 1000, 2.625);

  // StepMill ladder twice through, 2 easy minutes between the rounds.
  const ladder = readIntervals(blocks[2].intervals) as any;
  const l = timeline(ladder);
  assert.deepEqual(l.map((p) => (p.step ? `${p.round}.${p.step}` : p.kind)), ['warmup', '1.1', '1.2', '1.3', 'recovery', '2.1', '2.2', '2.3', 'cooldown']);
  assert.equal(announce(ladder, l, 1), 'Round 1 of 2. Segment 1 of 3, 4 minutes. Level up to 6. 59 steps a minute.');
  assert.equal(announce(ladder, l, 2), 'Segment 2 of 3, 4 minutes. Level up to 8. Up to 73 steps a minute.');
  assert.equal(announce(ladder, l, 4), 'Recover, 2 minutes. 1 round to go. Easy. Level down to 4.');
  assert.equal(announce(ladder, l, 5), 'Last round, 2 of 2. Segment 1 of 3, 4 minutes. Level up to 6. 59 steps a minute.');
  assert.equal(phaseTitle(ladder, l[6]), 'Segment 2/3 · round 2/2');
  assert.deepEqual(progressDots(ladder, l, 4), { count: 2, current: 1, done: 1 });
  assert.deepEqual(progressDots(ladder, l, 6), { count: 2, current: 2, done: 1 });
  assert.equal(totalSeconds(ladder), 180 + 2 * 720 + 120 + 180);

  // Bike: easy segments look like recoveries.
  const bike = readIntervals(blocks[3].intervals) as any;
  assert.deepEqual(timeline(bike).filter((p) => p.round === 1).map((p) => p.kind), ['work', 'recovery', 'work', 'recovery']);
  // Outdoors, each segment's pace is coached by GPS.
  const prog = readIntervals(blocks[4].intervals) as any;
  assert.equal(usesGps(prog), true);
  assert.match(announce(prog, timeline(prog), 0), /^Segment 1 of 3, 10 minutes\. Easy\. Pace /);
  assert.equal(announce(prog, timeline(prog), 0, false), 'Segment 1 of 3, 10 minutes. Easy.');

  // A treadmill pace in a segment becomes its belt speed; one segment alone is just "Work".
  const one = readIntervals({ machine: 'treadmill', segments: [{ minutes: 10, pace: '7:30' }] }) as any;
  assert.equal(settingsText(one.segments[0].settings), '8 km/h');
  assert.equal(announce(one, timeline(one), 0), 'Work, 10 minutes. Speed 8 kilometres an hour.');
  assert.equal(progressDots(one, timeline(one), 0).count, 1); // one dot: none are drawn

  // Mistakes say which segment and what is wrong.
  assert.match(readIntervals({ segments: [] }) as string, /segments must be a list/);
  assert.match(readIntervals({ machine: 'treadmill', segments: [{ settings: { inclinePct: 5 } }] }) as string, /segments\[1\] needs "seconds"/);
  assert.match(readIntervals({ segments: [{ minutes: 5, settings: { inclinePct: 5 } }] }) as string, /segments\[1\]: settings need a "machine"/);
  assert.match(readIntervals({ machine: 'treadmill', segments: [{ minutes: 5 }, { minutes: 5, settings: { level: 3 } }] }) as string, /segments\[2\]\.settings: Treadmill has no level/);
  assert.match(readIntervals({ machine: 'treadmill', segments: [{ minutes: 5, kind: 'sprint' }] }) as string, /kind must be "work" or "recovery"/);
  assert.match(readIntervals({}) as string, /or segments/);
});

test('a rest day in an import replaces what was only planned that day, even under a reused id', async () => {
  const { applyChoices, needsChoice } = await import('./importer.ts');
  const all = [{ id: 'squat', name: 'Smith Machine Squat' }] as Exercise[];
  // From the first version of the file: Lower B on the 14th and a run on the 16th, both still planned,
  // and a workout already done on the 22nd.
  const lowerB = { ...session('2030-11-14', []), id: 'imp-plan-lower-b-14', name: 'Lower B', plan: [{ exerciseId: 'squat', sets: 3, minReps: 8, maxReps: 12, rir: 2, restSeconds: 180, loadKg: null }], startedAt: null, finishedAt: null } as Session;
  const run = { id: 'imp-plan-run-16', date: '2030-11-16', activity: 'Running', minutes: 30, distanceKm: null, rpe: null, avgHr: null, plan: null, completed: false, notes: '' } as CardioSession;
  const done = session('2030-11-22', [set(8, 60)], { id: 'logged' });
  // The new version reuses those ids for rest days, and moves Lower B to the 15th.
  const file = {
    format: 'beyond-training', version: 1, id: 'plan',
    entries: [
      { id: 'lower-b-14', date: '2030-11-14', type: 'rest' },
      { id: 'rest-15', date: '2030-11-15', type: 'strength', name: 'Lower B', exercises: [{ name: 'Smith Machine Squat', sets: 3 }] },
      { id: 'run-16', date: '2030-11-16', type: 'rest' },
      { id: 'rest-22', date: '2030-11-22', type: 'rest' },
    ],
  };
  const r = parseTrainingFile(JSON.stringify(file), all, { sessions: [lowerB, done], cardio: [run] });
  assert.deepEqual(r.errors, []);
  const rest = (d: string) => r.rows.find((x) => x.date === d)!;
  assert.deepEqual(rest('2030-11-14').clashes.map((c) => c.id), ['imp-plan-lower-b-14']);
  assert.deepEqual(rest('2030-11-16').clashes.map((c) => c.id), ['imp-plan-run-16']);
  // A day already trained is not something a rest day replaces.
  assert.deepEqual(rest('2030-11-22').clashes, []);
  assert.deepEqual(r.rows.map(needsChoice), [true, false, true, false]);

  // Replace this period: both old plans go, the done workout stays, the rest days are set.
  const replace = applyChoices(r, {}, 'replace');
  assert.deepEqual(replace.remove.sort(), ['imp-plan-lower-b-14', 'imp-plan-run-16']);
  assert.ok(replace.rest.days.includes('2030-11-14') && replace.rest.days.includes('2030-11-16'));
  assert.ok(!replace.rest.days.includes('2030-11-15'));
  // Keep what is there: each rest day asks; "Rest day" removes the plan, "Keep workout" keeps it.
  const keep = applyChoices(r, {});
  assert.deepEqual(keep.remove, []);
  assert.deepEqual(keep.rest.days, ['2030-11-22']);
  const chosen = applyChoices(r, { 'imp-plan-lower-b-14': 'import', 'imp-plan-run-16': 'mine' });
  assert.deepEqual(chosen.remove, ['imp-plan-lower-b-14']);
  assert.deepEqual(chosen.rest.days, ['2030-11-14', '2030-11-22']);
});

test('start weight: from last session sets, reps + RIR, with progression guarantees', async () => {
  const { startWeight, progression: prog } = await import('./calc.ts');
  const p: Prescription = { exerciseId: 'row', sets: 3, minReps: 8, maxReps: 12, rir: 2, restSeconds: 120, loadKg: null };
  const at = (sets: WorkoutSet[]) => [session('2026-11-01', sets.map((x) => ({ ...x, exerciseId: 'row' })))];
  // 40 × 12, 12, 12 at RIR 2: on target, every set at the top: one step up.
  assert.equal(startWeight(p, at([set(12, 40, 2), set(12, 40, 2), set(12, 40, 2)])).kg, 42.5);
  // Easier than planned (RIR 4) at 12 reps: the RIR estimate, more than one step (40 × 16/14.4 ≈ 43.2, capped at +10%).
  assert.equal(startWeight(p, at([set(12, 40, 4), set(12, 40, 4), set(12, 40, 4)])).kg, 42.5);
  // Mid-range, on target RIR: same weight, add reps.
  const mid = startWeight(p, at([set(10, 40, 2), set(10, 40, 2), set(9, 40, 2)]));
  assert.equal(mid.kind, 'reps');
  assert.equal(mid.kg, 40);
  assert.match(mid.basis, /Last time 40 kg × 10 @2, 10 @2, 9 @2/);
  // Harder than planned and under the range: at least a step down.
  assert.equal(startWeight(p, at([set(6, 40, 0), set(6, 40, 0), set(7, 40, 1)])).kind, 'reduce');
  // One odd set (a mis-entry of 1.25 kg × 2) does not move it: under 3 reps and not the usual weight.
  assert.equal(startWeight(p, at([set(2, 1.25, 3), set(10, 40, 2), set(10, 40, 2)])).kg, 40);
  // Drops after the last set are not compared.
  assert.equal(startWeight(p, at([set(10, 40, 2), set(10, 40, 2), set(8, 30, 0, { technique: 'drop' })])).kg, 40);
  // Way over the range at the planned RIR: the reps say 16.5, one step is 17.5, +17%: more than the 10% a
  // step should be, so it is offered, never filled in (27 + 1 and 25 + 1 possible → about 17 reps at 17.5).
  const tri: Prescription = { ...p, minReps: 10, maxReps: 15, rir: 1 };
  const big = startWeight(tri, at([set(27, 15, 1), set(25, 15, 1), set(25, 15, 1)]));
  assert.deepEqual([big.kind, big.kg, big.upKg, big.reps], ['confirm', 15, 17.5, 17]);
  // A cable weight on 1.25 kg plates keeps 1.25 kg steps; 3.75 → 5 kg is +33% and 18 @1 predicts only 5
  // reps there: stay and build to 24 reps first (A35: no impossible step).
  const cable = startWeight({ ...p, minReps: 10, maxReps: 18, rir: 1 }, at([set(18, 3.75, 1), set(18, 3.75, 1), set(18, 3.75, 1)]));
  assert.deepEqual([cable.kind, cable.kg, cable.reps], ['extend', 3.75, 24]);
  assert.match(cable.basis, /33.3% heavier/);
  // No RIR logged: double progression alone.
  assert.equal(startWeight(p, at([set(12, 40, null), set(12, 40, null), set(12, 40, null)])).kg, 42.5);
  // Every planned set, not most of them.
  assert.equal(startWeight(p, at([set(12, 40, 2), set(12, 40, 2)])).kg, 40);
  assert.equal(startWeight(p, at([set(12, 40, 2), set(12, 40, 2), set(12, 40, 1)])).kg, 40);
  assert.equal(startWeight(p, at([set(10, 40, null), set(9, 40, null)])).kg, 40);
  // The advice says the same as the weight it fills in.
  assert.equal(prog(at([set(12, 40, 2), set(12, 40, 2), set(12, 40, 2)]), p).title, 'Go up to 42.5 kg');
});

test('drop sets and rest-pause: import, plan and time left', async () => {
  const { parseTrainingFile, readTechnique } = await import('./importer.ts');
  const { sessionLeft, straight } = await import('./calc.ts');
  assert.deepEqual(readTechnique({ technique: { type: 'dropSet', count: 2, dropPercent: 25 } }), { kind: 'drop', count: 2, dropPercent: 25, on: 'last' });
  assert.deepEqual(readTechnique({ dropSets: 3 }), { kind: 'drop', count: 3, dropPercent: 20, on: 'last' });
  assert.deepEqual(readTechnique({ technique: { type: 'myo-reps', restSeconds: 20, on: 'all' } }), { kind: 'restPause', count: 3, restSeconds: 20, on: 'all' });
  assert.match(readTechnique({ technique: { type: 'cheat' } }) as string, /not "dropSet" or "restPause"/);
  const all = [{ id: 'lat', name: 'Cable Lateral Raise', primary: [], secondary: [], equipment: 'cable' }] as any;
  const r = parseTrainingFile(JSON.stringify({ format: 'beyond-training', version: 1, id: 't', entries: [
    { id: 'p', date: '2030-01-02', type: 'strength', exercises: [{ name: 'Cable Lateral Raise', sets: 3, technique: { type: 'dropSet', count: 2 } }] },
    { id: 'h', date: '2026-01-02', type: 'strength', performed: { sets: [{ name: 'Cable Lateral Raise', reps: 12, loadKg: 10, rir: 1 }, { name: 'Cable Lateral Raise', reps: 8, loadKg: 7.5, type: 'drop' }] } },
  ] }), all, { sessions: [], cardio: [] });
  assert.deepEqual(r.errors, []);
  assert.equal(r.sessions.find((x) => x.id.endsWith('-p'))!.plan[0].technique!.kind, 'drop');
  const hist = r.sessions.find((x) => x.id.endsWith('-h'))!;
  assert.equal(hist.sets[1].technique, 'drop');
  assert.equal(straight(hist.sets).length, 1);
  // Time left: 3 sets × (45 s + 60 s rest) + 2 drops × 25 s on the last set.
  assert.equal(sessionLeft([{ exerciseId: 'lat', sets: 3, minReps: 10, maxReps: 15, rir: 1, restSeconds: 60, loadKg: null, technique: { kind: 'drop', count: 2, dropPercent: 20, on: 'last' } }], []), 3 * 105 + 2 * 25);
  // Two of three sets done: one set and the drops left.
  assert.equal(sessionLeft([{ exerciseId: 'lat', sets: 3, minReps: 10, maxReps: 15, rir: 1, restSeconds: 60, loadKg: null }], [set(12, 10, 1, { exerciseId: 'lat' }), set(12, 10, 1, { exerciseId: 'lat' })]), 105);
});

test('warm-ups ahead of the first set, weights shown as kept, servings and saved meals', async () => {
  const { warmupAhead } = await import('./calc.ts');
  const { formatWeight } = await import('./plates.ts');
  const { servingOf, mealItem, mealTotal } = await import('./nutrition.ts');
  const p: Prescription = { exerciseId: 'crunch', sets: 2, minReps: 12, maxReps: 15, rir: 3, restSeconds: 90, loadKg: null, warmupSets: 1 };
  const live = (sets: WorkoutSet[], drafts?: Session['drafts']) => session('2026-12-09', sets, { plan: [p], finishedAt: null, drafts });
  // Nothing done on the exercise yet: its first set is the warm-up, not "Set 1".
  assert.deepEqual(warmupAhead(live([]), 'crunch', []), { n: 1, of: 1, reps: 5 });
  // Warm-up logged, or switched off on the workout screen, or a working set done: the working sets.
  assert.equal(warmupAhead(live([set(5, 30, 5, { exerciseId: 'crunch', warmup: true })]), 'crunch', []), null);
  assert.equal(warmupAhead(live([], { crunch: { kg: 45, reps: 12, rir: 3, warmup: false, implements: 1 } }), 'crunch', []), null);
  assert.equal(warmupAhead(live([set(12, 45, 3, { exerciseId: 'crunch' })]), 'crunch', []), null);
  // No warm-up planned: none ahead.
  assert.equal(warmupAhead(session('2026-12-09', [], { plan: [{ ...p, warmupSets: 0 }], finishedAt: null }), 'crunch', []), null);
  // 47.25 kg reads 47.25 (it read 47.5 before), whole and half kilograms stay short.
  assert.equal(formatWeight(47.25, 'kg'), '47.25');
  assert.equal(formatWeight(47.5, 'kg'), '47.5');
  assert.equal(formatWeight(40, 'kg'), '40');
  assert.equal(formatWeight(103.37, 'kg'), '103.4');
  // A serving set by hand wins over the label's; a product without one gets one.
  assert.equal(servingOf({ servingSize: null, servingLabel: null }), null);
  assert.deepEqual(servingOf({ servingSize: 30, servingLabel: '1 bar', myServing: { size: 45, label: '1 bowl' } }), { size: 45, label: '1 bowl', mine: true });
  // A saved meal's item keeps the food's values per 100, or works them back from the entry.
  const entry = { id: 'e', date: '2026-12-09', meal: 'breakfast' as const, foodId: 'oats', name: 'Oats', brand: null, image: null, amount: 80, basis: 'g' as const, nutrients: { kcal: 300, protein: 10, carbs: 48, fat: 6 }, loggedAt: '' };
  const item = mealItem(entry);
  assert.equal(item.per100.kcal, 375);
  assert.equal(item.per100.protein, 12.5);
  const total = mealTotal([item, { ...item, amount: 40 }]);
  assert.equal(total.kcal, 450);
  assert.equal(total.protein, 15);
});

test('an import never replaces a logged workout without asking: keep my logs, or replace anyway', async () => {
  const { parseTrainingFile, applyChoices, logsAtRisk, keepLogs } = await import('./importer.ts');
  const all = [{ id: 'bench-press', name: 'Bench Press', primary: [], secondary: [], equipment: 'barbell' }] as any;
  const file = JSON.stringify({ format: 'beyond-training', version: 1, id: 'plan', entries: [
    { id: 'mon', date: '2026-12-07', type: 'strength', name: 'Upper A', exercises: [{ name: 'Bench Press', sets: 3 }] },
    { id: 'wed', date: '2026-12-09', type: 'strength', name: 'Lower A', exercises: [{ name: 'Bench Press', sets: 3 }] },
  ] });
  // First import: the plan. Then Monday is trained in the app, in that same imported session.
  const first = parseTrainingFile(file, all, { sessions: [], cardio: [] });
  const trained = first.sessions.map((x) => (x.date === '2026-12-07' ? { ...x, startedAt: '2026-12-07T18:00:00Z', finishedAt: '2026-12-07T19:00:00Z', sets: [set(8, 60, 2), set(8, 60, 1)] } : x));
  const existing = { sessions: trained, cardio: [] };
  // The same file again (a revised week), period replaced: Monday's logs are in the way and named.
  const again = parseTrainingFile(file, all, existing);
  const plan = applyChoices(again, {}, 'replace');
  const risk = logsAtRisk(plan, existing);
  assert.equal(risk.length, 1);
  assert.equal(risk[0].date, '2026-12-07');
  assert.equal(risk[0].sets, 2);
  // Keep my logs: Monday is not imported or removed, Wednesday still is.
  const kept = keepLogs(plan, [risk[0].id], existing);
  assert.deepEqual(kept.sessions.map((x) => x.date), ['2026-12-09']);
  assert.ok(!kept.remove.includes(risk[0].id));
  assert.ok(!kept.rest.days.includes('2026-12-07'));
  assert.equal(logsAtRisk(kept, existing).length, 0);
  // Replace anyway: as before.
  assert.equal(keepLogs(plan, [], existing), plan);
});
