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
