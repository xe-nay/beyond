/// <reference types="jest" />
// What must never happen to workout history: a set logged twice, a save interrupted losing the last
// state, a restart losing the session or its rest timer, an import, patch or training block changing
// what was already done. Storage runs on an in-memory file system with the same calls as the phone's.
import { applyChoices, keepLogs, logsAtRisk, parseTrainingFile } from '../src/domain/importer';
import '../src/domain/planV2';
import { newBlock } from '../src/domain/mesocycle';
import { syntheticPlan } from '../src/domain/syntheticPlan';
import { exercises } from '../src/catalog';

// An in-memory stand-in for expo-file-system (the calls storage.ts makes), able to fail on cue.
const mockDisk = new Map<string, string>();
const mockFail = { copy: false };
jest.mock('expo-file-system', () => {
  class Directory {
    uri: string;
    constructor(parent: { uri: string } | string, name?: string) { this.uri = `${typeof parent === 'string' ? parent : parent.uri}/${name ?? ''}`; }
    get exists() { return true; }
    create() { /* folders always exist here */ }
    // eslint-disable-next-line @typescript-eslint/no-use-before-define
    list() { return [...mockDisk.keys()].filter((k) => k.startsWith(`${this.uri}/`) && !k.slice(this.uri.length + 1).includes('/')).map((k) => new File(k)); }
  }
  class File {
    uri: string;
    constructor(parent: { uri: string } | string, name?: string) { this.uri = name === undefined ? String(parent) : `${typeof parent === 'string' ? parent : parent.uri}/${name}`; }
    get exists() { return mockDisk.has(this.uri); }
    create() { mockDisk.set(this.uri, ''); }
    write(text: string) { mockDisk.set(this.uri, text); }
    textSync() { return mockDisk.get(this.uri) ?? ''; }
    delete() { mockDisk.delete(this.uri); }
    copySync(to: { uri: string }) { if (mockFail.copy) throw new Error('killed mid-write'); mockDisk.set(to.uri, mockDisk.get(this.uri) ?? ''); }
    moveSync(to: { uri: string }) { mockDisk.set(to.uri, mockDisk.get(this.uri) ?? ''); mockDisk.delete(this.uri); }
  }
  return { Directory, File, Paths: { document: 'doc', cache: 'cache' } };
});

const storage = () => require('../src/storage') as typeof import('../src/storage');
const day = '2030-01-07';
const store = () => (require('../src/store') as typeof import('../src/store')).useStore;

beforeEach(() => {
  mockDisk.clear();
  mockFail.copy = false;
  jest.useFakeTimers({ now: new Date(`${day}T10:00:00`) });
  store().getState().reset();
});
afterEach(() => jest.useRealTimers());

test('a save killed half-way keeps the newest complete state (A12)', () => {
  const { saveJson, loadJson } = storage();
  saveJson('state.json', { n: 1 });
  expect(loadJson('state.json')).toEqual({ n: 1 });
  // Killed after writing the temp file, during the copy over the old one: the old file is already
  // deleted, the new state is whole in the temp file and is read from there.
  mockFail.copy = true;
  expect(() => saveJson('state.json', { n: 2 })).toThrow('killed mid-write');
  expect(loadJson('state.json')).toEqual({ n: 2 });
  // A corrupt file (cut short) is never read as state: the temp copy is used instead.
  mockFail.copy = false;
  mockDisk.set('doc/beyond/state.json', '{"n":');
  mockDisk.set('doc/beyond/state.json.tmp', '{"n":3}');
  expect(loadJson('state.json')).toEqual({ n: 3 });
});

test('restart: the session, its drafts and the rest deadline come back from the saved file', () => {
  const S = store();
  S.getState().set({ ready: true } as never);
  const id = S.getState().startSession({ empty: true });
  S.getState().addPlanExercise(id, 'lateral-raise');
  S.getState().logSet(id, { exerciseId: 'lateral-raise', loadKg: 10, reps: 12, rir: 2, warmup: false });
  S.getState().patchSession(id, { drafts: { 'lateral-raise': { kg: 10, reps: 11, rir: null, warmup: false, implements: 2, technique: 'drop', step: 1, count: 2, pct: 20 } } });
  S.getState().startRest(90, 'lateral-raise', id);
  const deadline = S.getState().rest.endsAt;
  jest.advanceTimersByTime(400); // the debounced save
  // The process ends; a new one starts and reads the file.
  jest.resetModules();
  const fresh = store();
  expect(fresh.getState().sessions).toEqual([]);
  fresh.getState().hydrate();
  const back = fresh.getState();
  expect(back.activeSession).toBe(id);
  expect(back.sessions[0].sets.map((x) => [x.loadKg, x.reps])).toEqual([[10, 12]]);
  expect(back.sessions[0].drafts!['lateral-raise'].technique).toBe('drop');
  expect(back.rest.endsAt).toBe(deadline);
});

test('an older state file is migrated once, after a copy of it is kept (ARCH-02, ARCH-03)', () => {
  const v1 = { version: 1, body: [{ id: 'b1', date: day, weightKg: 80, waistCm: null, chestCm: null, armCm: null, thighCm: null, photo: 'file:///x/Documents/beyond/photos/b1.jpg' }], sessions: [] };
  mockDisk.set('doc/beyond/state.json', JSON.stringify(v1));
  mockDisk.set('doc/beyond/private/photos/staging/left-over.jpg', 'x'); // a capture never saved
  mockDisk.set('doc/beyond/photos/b1.jpg', 'jpg'); // where earlier versions kept photos (shown in the Files app)
  jest.resetModules();
  const S = store();
  S.getState().hydrate();
  expect(JSON.parse(mockDisk.get('doc/beyond/state.v1.backup.json')!)).toEqual(v1);
  const saved = JSON.parse(mockDisk.get('doc/beyond/state.json')!);
  expect(saved.version).toBe(2);
  expect(saved.photoSessions.map((x: { id: string }) => x.id)).toEqual(['legacy-b1']);
  expect(S.getState().photoAssets[0].path).toBe('photos/b1.jpg');
  expect(mockDisk.has('doc/beyond/private/photos/staging/left-over.jpg')).toBe(false);
  // Moved out of Documents into the private folder, same relative path.
  expect(mockDisk.has('doc/beyond/photos/b1.jpg')).toBe(false);
  expect(mockDisk.get('doc/beyond/private/photos/b1.jpg')).toBe('jpg');
  expect(S.getState().unlinked).toEqual([]);
  // Started again: nothing migrates twice, the kept copy is the original one.
  jest.resetModules();
  const again = store();
  again.getState().hydrate();
  expect(again.getState().photoSessions).toHaveLength(1);
  expect(JSON.parse(mockDisk.get('doc/beyond/state.v1.backup.json')!)).toEqual(v1);
});

test('deleting one photo keeps the check, its weight and readings; its file goes only after the state is saved (BODY-10)', () => {
  const S = store();
  S.getState().set({ ready: true } as never);
  S.getState().saveBody({ id: 'c', date: day, weightKg: 81, waistCm: null, chestCm: null, armCm: null, thighCm: null, sites: [{ site: 'forearm', side: 'left', values: [28.8, 29] }] });
  mockDisk.set('doc/beyond/private/photos/a1.jpg', 'jpg');
  mockDisk.set('doc/beyond/private/photos/a2.jpg', 'jpg');
  const view = (id: string) => ({ id: `${id}-v`, pose: 'front-relaxed' as const, assetId: id, capturedAt: null, standardized: true, mirrored: false, quality: null });
  S.getState().savePhotoSession({ id: 'ps', entryId: 'c', protocol: 'relaxed-v1', source: 'camera', capturedAt: null, setup: null, views: [view('a1'), view('a2')] },
    ['a1', 'a2'].map((id) => ({ id, path: `photos/${id}.jpg`, sha256: null, width: null, height: null, createdAt: null })));
  // Saved at once (not after the usual short delay): the files are already in place.
  expect(JSON.parse(mockDisk.get('doc/beyond/state.json')!).photoSessions.map((x: { id: string }) => x.id)).toEqual(['ps']);
  S.getState().setBodyPrefs({ baselineSessionId: 'ps' });
  // If the state cannot be saved, the photo file is not deleted: never a saved record without its file.
  mockFail.copy = true;
  expect(() => S.getState().deletePhotoView('ps', 'a1-v')).toThrow('killed mid-write');
  expect(mockDisk.has('doc/beyond/private/photos/a1.jpg')).toBe(true);
  mockFail.copy = false;
  // The write was cut after the new state reached its temporary file: that is what is read back.
  expect(storage().loadJson<{ photoAssets: { id: string }[] }>('state.json')!.photoAssets.map((x) => x.id)).toEqual(['a2']);
  expect(mockDisk.has('doc/beyond/private/photos/a2.jpg')).toBe(true);
  // The file left behind is found at the next start and offered back (keep or delete), not lost or kept silently.
  jest.resetModules();
  const again = store();
  again.getState().hydrate();
  expect(again.getState().unlinked).toEqual(['photos/a1.jpg']);
  again.getState().discardUnlinked();
  expect(mockDisk.has('doc/beyond/private/photos/a1.jpg')).toBe(false);
  // The last photo gone, the session goes too; the check stays; the chosen baseline is cleared and said.
  again.getState().deletePhotoView('ps', 'a2-v');
  expect(mockDisk.has('doc/beyond/private/photos/a2.jpg')).toBe(false);
  expect(again.getState().photoSessions).toEqual([]);
  expect(again.getState().body).toHaveLength(1);
  expect(again.getState().body[0]).toMatchObject({ weightKg: 81, sites: [{ site: 'forearm', side: 'left', values: [28.8, 29] }] });
  expect(again.getState().bodyPrefs).toMatchObject({ baselineSessionId: null, baselineDeleted: true });
});

test('one check a day: photos, a weigh-in and readings join it; readings measured again are added, never dropped (BODY-02)', () => {
  const S = store();
  S.getState().set({ ready: true } as never);
  const id = S.getState().bodyCheckFor(day); // photos first: a check without a weight
  expect(S.getState().body).toEqual([{ id, date: day, weightKg: null, waistCm: null, chestCm: null, armCm: null, thighCm: null }]);
  expect(S.getState().bodyCheckFor(day)).toBe(id);
  S.getState().saveReadings(day, [{ site: 'forearm', side: 'left', values: [28.8, 29] }, { site: 'forearm', side: 'right', values: [29.1, 29.1] }], 'Before training');
  S.getState().saveReadings(day, [{ site: 'forearm', side: 'left', values: [28.9, 29] }], null);
  S.getState().saveReadings(day, [{ site: 'forearm', side: 'left', values: [29.2], instrument: 'Tape B' }], null);
  const e = S.getState().body[0];
  expect(S.getState().body).toHaveLength(1);
  expect(e.weightKg).toBeNull(); // nothing fabricated
  expect(e.sites).toEqual([
    { site: 'forearm', side: 'left', values: [28.8, 29, 28.9, 29] }, // the same way again: added
    { site: 'forearm', side: 'right', values: [29.1, 29.1] },
    { site: 'forearm', side: 'left', values: [29.2], instrument: 'Tape B' }, // another tape: kept apart
  ]);
  expect(e.conditions).toBe('Before training');
});

test('a restored older file goes through the migration; photo files it does not list are offered back, not deleted', () => {
  const S = store();
  mockDisk.set('doc/beyond/private/photos/kept.jpg', 'jpg');
  S.getState().replaceAll({ version: 1, body: [{ id: 'b', date: day, weightKg: 80, waistCm: null, chestCm: null, armCm: null, thighCm: null, photo: 'file:///x/Documents/beyond/photos/b.jpg' }] } as never);
  expect(S.getState().photoSessions.map((x) => x.id)).toEqual(['legacy-b']);
  expect(S.getState().body[0]).not.toHaveProperty('photo');
  expect(S.getState().unlinked).toEqual(['photos/kept.jpg']);
  S.getState().adoptUnlinked(day);
  expect(S.getState().unlinked).toEqual([]);
  expect(S.getState().photoSessions.find((x) => x.source === 'import')!.views[0]).toMatchObject({ pose: 'unknown', standardized: false });
  expect(mockDisk.has('doc/beyond/private/photos/kept.jpg')).toBe(true);
});

test('a missed-workout change applies atomically, refuses a stale preview, and undoes only before anything starts (TRAIN-02)', () => {
  const { options } = require('../src/domain/reschedule') as typeof import('../src/domain/reschedule');
  const { byId } = require('../src/catalog') as typeof import('../src/catalog');
  const S = store();
  S.getState().set({ ready: true } as never);
  const rx = { exerciseId: 'lateral-raise', sets: 3, minReps: 10, maxReps: 15, rir: 2, restSeconds: 90, loadKg: null };
  const mk = (id: string, date: string) => ({ id, programId: null, dayId: null, name: id, date, plan: [rx], sets: [], startedAt: null, finishedAt: null, sessionRpe: null, notes: '', source: 'import' as const });
  S.getState().set({ sessions: [mk('push', '2030-01-05'), mk('later', '2030-01-09')] } as never);
  const seen = S.getState().sessions;
  const o = options(seen[0], seen, day, byId, { weekdays: [0, 1, 2, 3, 4, 5, 6], maxMinutes: 120, restDays: [] }, []);
  const skip = o.find((x) => x.kind === 'skip')!;
  // Edited meanwhile (another screen): the stale preview is refused and nothing changes.
  S.getState().patchSession('push', { notes: 'edited' });
  expect(S.getState().applyReschedule(skip, seen)).toBe(false);
  expect(S.getState().sessions.find((x) => x.id === 'push')!.missed).toBeUndefined();
  // Previewed again: applied.
  expect(S.getState().applyReschedule(skip, S.getState().sessions)).toBe(true);
  expect(S.getState().sessions.find((x) => x.id === 'push')!.missed).toBeTruthy();
  expect(S.getState().undoReschedule()).toBe(true);
  expect(S.getState().sessions.find((x) => x.id === 'push')!.missed).toBeUndefined();
  // Applied, then the affected workout starts: undo is refused.
  expect(S.getState().applyReschedule(skip, S.getState().sessions)).toBe(true);
  S.getState().startSession({ sessionId: 'push' });
  expect(S.getState().undoReschedule()).toBe(false);
});

test('a missed program workout is found, written down once, and its day counts as busy for moves (TRAIN-01)', () => {
  const { missedProgramDays, busyDates } = require('../src/schedule') as typeof import('../src/schedule');
  const S = store();
  S.getState().set({ ready: true } as never);
  S.getState().generate();
  const p = S.getState().programs[0];
  // As if the program had started two weeks ago.
  S.getState().set({ programs: [{ ...p, createdAt: '2029-12-20T10:00:00.000Z' }] } as never);
  const missed = missedProgramDays(S.getState(), day);
  expect(missed.length).toBeGreaterThan(0);
  expect(missed.every((m) => m.date < day && m.date >= '2029-12-31')).toBe(true);
  const id = S.getState().holdProgramDay(missed[0].date, missed[0].dayId)!;
  expect(S.getState().holdProgramDay(missed[0].date, missed[0].dayId)).toBe(id);
  expect(S.getState().sessions.filter((x) => x.id === id)).toHaveLength(1);
  expect(missedProgramDays(S.getState(), day).some((m) => m.date === missed[0].date)).toBe(false); // now a stored workout
  // Moved to another day since: still handled, not listed as missed again.
  S.getState().patchSession(id, { date: day });
  expect(missedProgramDays(S.getState(), day).some((m) => m.date === missed[0].date)).toBe(false);
  // Program days ahead are busy: nothing is moved onto them.
  const busy = busyDates(S.getState(), day, '2030-01-13', day);
  const programWeekdays = new Set(S.getState().programs[0].days.map((d) => d.weekday));
  for (let i = 0; i < 7; i++) {
    const d = new Date(`${day}T12:00:00`); d.setDate(d.getDate() + i);
    const iso = d.toISOString().slice(0, 10);
    if (programWeekdays.has((d.getDay() + 6) % 7)) expect(busy.has(iso)).toBe(true);
  }
  // Merging into a program workout: the planner sees it as a workout of its date; applying writes it down.
  const { options } = require('../src/domain/reschedule') as typeof import('../src/domain/reschedule');
  const { programSessions } = require('../src/schedule') as typeof import('../src/schedule');
  const { byId } = require('../src/catalog') as typeof import('../src/catalog');
  const ahead = programSessions(S.getState(), day, '2030-01-13', day);
  expect(ahead.length).toBeGreaterThan(0);
  const missedOne = S.getState().sessions.find((x) => x.id === id)!;
  const priorities = (missedOne.plan.flatMap((p) => require('../src/domain/taxonomy').muscleMap(byId[p.exerciseId])?.roles ?? []).filter((r: { role: string }) => r.role === 'primary').map((r: { muscle: string }) => r.muscle)) as never;
  const seen = [...S.getState().sessions, ...ahead];
  const o = options(missedOne, seen, day, byId, { weekdays: [0, 1, 2, 3, 4, 5, 6], maxMinutes: 240, restDays: [] }, priorities);
  const merge = o.find((x) => x.kind === 'merge')!;
  expect(merge.feasible).toBe(true);
  const target = merge.changes.find((c) => c.kind === 'add')!;
  expect(target.sessionId.startsWith('prog-')).toBe(true);
  // A refused change writes nothing down, not even the program workout it would have touched.
  const stale = seen.map((x) => (x.id === missedOne.id ? { ...x, name: 'Changed since' } : x));
  expect(S.getState().applyReschedule(merge, stale)).toBe(false);
  expect(S.getState().sessions.some((x) => x.id === target.sessionId)).toBe(false);
  expect(S.getState().applyReschedule(merge, seen)).toBe(true);
  expect(S.getState().sessions.find((x) => x.id === target.sessionId)!.plan.length).toBeGreaterThan(ahead.find((x) => x.id === target.sessionId)!.plan.length);
  // Undo puts the missed workout back and the program workout back to being the program's own.
  expect(S.getState().undoReschedule()).toBe(true);
  expect(S.getState().sessions.some((x) => x.id === target.sessionId)).toBe(false);
  expect(S.getState().sessions.find((x) => x.id === missedOne.id)).toEqual(missedOne);

  // A program made today has missed nothing.
  S.getState().set({ programs: [{ ...p, createdAt: `${day}T08:00:00.000Z` }], sessions: [] } as never);
  expect(missedProgramDays(S.getState(), day)).toEqual([]);
});

test('a decision file: refused whole when stale, unknown or about history; applied atomically once; undone only while untouched (AI-03, AI-04)', () => {
  const { readDecision, groupsOf } = require('../src/domain/decision') as typeof import('../src/domain/decision');
  const { today } = require('../src/store') as typeof import('../src/store');
  const S = store();
  S.getState().set({ ready: true } as never);
  const file = syntheticPlan(day);
  const r = parseTrainingFile(JSON.stringify(file), exercises, { sessions: [], cardio: [] });
  const a = applyChoices(r, {}, 'replace');
  S.getState().importData(a.sessions, a.cardio, a.remove, a.rest, r.source);
  S.getState().recordExport('2030-01-07T09:00:00.000Z');
  const base = S.getState().targets;
  const patch = { format: 'beyond-training-patch', version: 1, programId: r.source!.id, baseRevision: S.getState().planFiles[r.source!.id].revision,
    operations: [{ operation: 'replaceExercise', entryId: 'upper', exerciseId: 'row', replacement: { name: 'Seated Cable Row' }, preservePrescription: true }] };
  // Consistent macros (4/4/9): 150 g protein and 75 g fat kept, carbohydrate takes the +100 kcal.
  const food = { expectCurrent: base, kcal: base.kcal + 100, protein: base.protein, carbs: Math.round((base.kcal + 100 - base.protein * 4 - base.fat * 9) / 4), fat: base.fat, why: 'Below the band' };
  const decision = (extra: object = {}) => JSON.stringify({ format: 'beyond-decision', version: 1, id: 'd1', createdAt: '2030-01-07T10:00:00Z', basedOn: '2030-01-07T09:00:00.000Z', rationale: 'Test',
    training: patch, nutrition: food, reminders: [{ kind: 'bodyCheck', text: 'Sunday' }], ...extra });
  // Two weeks logged and confirmed, weighed daily: what a food change needs, as for your own review.
  const { addDays } = require('../src/domain/dates') as typeof import('../src/domain/dates');
  const twoWeeks = Array.from({ length: 14 }, (_, i) => addDays(today(), -13 + i));
  const logged = {
    entries: twoWeeks.map((date, i) => ({ id: `f${i}`, date, meal: 'lunch', foodId: 'x', name: 'x', brand: null, image: null, amount: 100, basis: 'g', nutrients: { kcal: 2400, protein: 150, carbs: 260, fat: 75 }, loggedAt: `${date}T12:00:00Z` })) as never[],
    complete: Object.fromEntries(twoWeeks.map((date) => [date, true])),
    body: twoWeeks.map((date) => ({ id: `b${date}`, date, weightKg: 80, waistCm: null, chestCm: null, armCm: null, thighCm: null })) as never[],
    bandPct: [0.25, 0.35] as [number, number],
  };
  const read = (text: string, food = logged) => readDecision(text, exercises, { sessions: S.getState().sessions, planFiles: S.getState().planFiles, targets: S.getState().targets, exports: S.getState().coachExports, receipts: S.getState().decisionIds.map((id) => ({ id })), lastReviewAt: S.getState().nutritionPrefs.lastReviewAt, weightKg: 80, today: today(), food });
  // Without the logged days a coach cannot change the food targets either.
  expect(read(decision(), { ...logged, complete: {}, body: [] }).errors.some((e) => e.includes('complete food days needed'))).toBe(true);
  // Refused whole, with the path: an unknown field, a stale revision, an unknown export, an unsafe change.
  expect(read(decision({ extra: 1 })).errors.some((e) => e.startsWith('$.extra'))).toBe(true);
  expect(read(decision({ training: { ...patch, baseRevision: 99 } })).errors.some((e) => e.includes('baseRevision'))).toBe(true);
  expect(read(decision({ basedOn: 'someone-else' })).errors.some((e) => e.startsWith('$.basedOn'))).toBe(true);
  expect(read(decision({ nutrition: { ...food, kcal: base.kcal + 400, carbs: food.carbs + 75 } })).errors.some((e) => e.includes('at most 150'))).toBe(true);
  expect(read(decision({ nutrition: { ...food, protein: 400 } })).errors.some((e) => e.includes('(4/4/9)'))).toBe(true);
  expect(read(decision({ nutrition: { ...food, expectCurrent: { ...base, protein: base.protein + 1 } } })).errors.some((e) => e.includes('expectCurrent'))).toBe(true);
  expect(groupsOf(read(decision({ extra: 1 })))).toEqual([]);
  // A workout edited by hand after the preview: the patch is refused, the edit kept (one applier, base check).
  const stale = read(decision({ id: 'd0', nutrition: undefined, reminders: undefined }));
  expect(stale.errors).toEqual([]);
  const target = stale.training!.base[0];
  S.getState().set({ sessions: S.getState().sessions.map((x) => (x.id === target.id ? { ...x, name: 'Edited by hand' } : x)) } as never);
  expect(S.getState().applyDecision(stale, ['training'])).toMatch(/edited or started/);
  expect(S.getState().applyPatch(stale.training!)).toMatch(/edited or started/);
  expect(S.getState().sessions.find((x) => x.id === target.id)!.name).toBe('Edited by hand');
  const before = JSON.stringify(S.getState().sessions);
  // Two of three parts ticked: applied at once, the third declined; the decision is answered once.
  const d = read(decision());
  expect(d.errors).toEqual([]);
  expect(S.getState().applyDecision(d, ['nutrition', 'reminders'])).toBeNull();
  expect(S.getState().targets.kcal).toBe(base.kcal + 100);
  expect(S.getState().nutritionPrefs.lastReviewAt).toBe(today()); // a coach's food change is a review
  expect(JSON.stringify(S.getState().sessions)).toBe(before); // training was not ticked
  expect(S.getState().inbox[0].body).toBe('Sunday');
  expect(S.getState().applyDecision(d, ['training'])).toMatch(/already answered/);
  expect(read(decision()).errors.some((e) => e.includes('already applied'))).toBe(true);
  expect(read(decision({ id: 'd9' })).errors.some((e) => e.includes('Next review on'))).toBe(true);
  // Undo while untouched: targets, review date and the reminders it added go back.
  expect(S.getState().undoDecision('d1')).toBe(true);
  expect(S.getState().targets.kcal).toBe(base.kcal);
  expect(S.getState().nutritionPrefs.lastReviewAt).toBeNull();
  expect(S.getState().inbox.some((m) => m.body === 'Sunday')).toBe(false);
  // Refused once the targets were edited since.
  S.getState().set({ sessions: JSON.parse(before) } as never);
  const again = read(decision({ id: 'd2', training: { ...patch, baseRevision: S.getState().planFiles[r.source!.id].revision } }));
  expect(again.errors).toEqual([]);
  expect(S.getState().applyDecision(again, ['training', 'nutrition'])).toBeNull();
  S.getState().set({ targets: { ...S.getState().targets, kcal: 1 } } as never);
  expect(S.getState().undoDecision('d2')).toBe(false);
  // A decision about history: the patched workout started meanwhile, nothing applies.
  const upper = S.getState().sessions.find((x) => x.id.endsWith('-upper'))!;
  S.getState().startSession({ sessionId: upper.id });
  const late = read(decision({ id: 'd3', nutrition: undefined, reminders: undefined, training: { ...patch, baseRevision: S.getState().planFiles[r.source!.id].revision } }));
  expect(late.errors.some((e) => e.includes('not started'))).toBe(true);
});

test('Lock Screen rest presses act once, on the rest they were made on, while it ran (P6 rest controls)', () => {
  const S = store();
  S.getState().set({ ready: true } as never);
  S.getState().startRest(90, null, null);
  const end = S.getState().rest.endsAt!;
  const at = end - 60_000;
  expect(S.getState().restPress({ action: 'minus', token: end, pressedAt: at })).toBe(true);
  expect(S.getState().rest.endsAt).toBe(end - 15_000);
  // The same press delivered again: that rest has moved on, nothing changes.
  expect(S.getState().restPress({ action: 'minus', token: end, pressedAt: at })).toBe(false);
  expect(S.getState().rest.endsAt).toBe(end - 15_000);
  // The next press names the new end; +15 s brings it back.
  expect(S.getState().restPress({ action: 'plus', token: end - 15_000, pressedAt: at + 1000 })).toBe(true);
  expect(S.getState().rest.endsAt).toBe(end);
  // A press made after the rest ended changes nothing; −15 s never goes before the press.
  expect(S.getState().restPress({ action: 'plus', token: end, pressedAt: end + 1 })).toBe(false);
  expect(S.getState().restPress({ action: 'minus', token: end, pressedAt: end - 5000 })).toBe(true);
  expect(S.getState().rest.endsAt).toBe(end - 5000);
  expect(S.getState().restPress({ action: 'skip', token: end - 5000, pressedAt: end - 6000 })).toBe(true);
  expect(S.getState().rest.endsAt).toBeNull();
  expect(S.getState().restPress({ action: 'skip', token: end - 5000, pressedAt: end - 6000 })).toBe(false);
});

test('a set is logged once: double taps and repeated actions within a moment, not real repeats', () => {
  const S = store();
  const id = S.getState().startSession({ empty: true });
  const set = { exerciseId: 'lateral-raise', loadKg: 10, reps: 12, rir: 2, warmup: false };
  const a = S.getState().logSet(id, set);
  const b = S.getState().logSet(id, set);
  expect(b.id).toBe(a.id);
  // Another instance of the same exercise, or other values: a different set.
  S.getState().logSet(id, { ...set, instanceId: 'lateral-raise#2' });
  S.getState().logSet(id, { ...set, reps: 11 });
  // The same values again after a real rest: a new set.
  jest.advanceTimersByTime(60_000);
  S.getState().logSet(id, set);
  expect(S.getState().sessions[0].sets).toHaveLength(4);
});

test('imports, patches and training blocks never change a workout already done or started', () => {
  const S = store();
  const file = syntheticPlan(day);
  const r = parseTrainingFile(JSON.stringify(file), exercises, { sessions: [], cardio: [] });
  const a = applyChoices(r, {}, 'replace');
  S.getState().importData(a.sessions, a.cardio, a.remove, a.rest, r.source);
  const upper = S.getState().sessions.find((x) => x.id.endsWith('-upper'))!;
  // Done: the upper workout, finished with a set.
  S.getState().startSession({ sessionId: upper.id });
  S.getState().logSet(upper.id, { exerciseId: 'seated-cable-row', instanceId: 'row', loadKg: 50, reps: 10, rir: 2, warmup: false });
  S.getState().finishSession(upper.id, 7);
  const done = JSON.stringify(S.getState().sessions.find((x) => x.id === upper.id));
  // A training block over both days, with a deload: only the lower (not started) workout changes.
  const b = { ...newBlock('blk', 'Block', '2030-01-07', 1, true) };
  S.getState().saveBlock(b);
  expect(S.getState().applyBlock('blk', day)).toBe(1);
  expect(JSON.stringify(S.getState().sessions.find((x) => x.id === upper.id))).toBe(done);
  const lower = S.getState().sessions.find((x) => x.id.endsWith('-lower'))!;
  expect(lower.block).toEqual({ id: 'blk', week: 1 });
  expect(lower.plan.some((p) => p.occurrence === 'plank')).toBe(false); // optional, left out in a deload
  // Undo puts the lower plan back.
  S.getState().undoBlock();
  expect(S.getState().sessions.find((x) => x.id === lower.id)!.plan.some((p) => p.occurrence === 'plank')).toBe(true);
  // Importing the plan again (a new revision): the logged workout is named before anything happens.
  const again = parseTrainingFile(JSON.stringify({ ...file, revision: 2, name: 'Second' }), exercises, { sessions: S.getState().sessions, cardio: S.getState().cardio, planFiles: S.getState().planFiles });
  const choice = applyChoices(again, {}, 'replace');
  const risk = logsAtRisk(choice, S.getState());
  expect(risk.map((x) => x.id)).toEqual([upper.id]);
  // "Keep my logs": that day is not imported; the logged workout stays exactly as it was.
  const keep = keepLogs(choice, [upper.id], S.getState());
  S.getState().importData(keep.sessions, keep.cardio, keep.remove, keep.rest, again.source);
  expect(JSON.stringify(S.getState().sessions.find((x) => x.id === upper.id))).toBe(done);
  // "Replace anyway": the logged workout is kept aside and can be brought back.
  const third = parseTrainingFile(JSON.stringify({ ...file, revision: 3, name: 'Third' }), exercises, { sessions: S.getState().sessions, cardio: S.getState().cardio, planFiles: S.getState().planFiles });
  const all3 = applyChoices(third, {}, 'replace');
  S.getState().importData(all3.sessions, all3.cardio, all3.remove, all3.rest, third.source);
  expect(S.getState().importUndo!.sessions.find((x) => x.id === upper.id)!.sets).toHaveLength(1);
  S.getState().undoImport();
  expect(JSON.stringify(S.getState().sessions.find((x) => x.id === upper.id))).toBe(done);
});
