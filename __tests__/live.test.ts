/// <reference types="jest" />
// The Lock Screen / Dynamic Island follows the workout: what it is sent, in what order.
import { startLive, updateLive } from '../modules/live-activity';
import { currentExercise } from '../src/components/WorkoutDock';
import { stepNow } from '../src/domain/steps';
import '../src/live';
import { today, useStore } from '../src/store';

const flush = () => new Promise((r) => setTimeout(r, 50));

beforeEach(() => {
  jest.clearAllMocks();
  useStore.getState().reset();
});

test('logging the last set then resting ends on the rest, even when updates are slow', async () => {
  // Every native update takes a while, as it does on the phone.
  (updateLive as jest.Mock).mockImplementation(() => new Promise((r) => setTimeout(r, 30)));
  const s = useStore.getState();
  s.set({ ready: true } as any);
  const id = s.startSession({ empty: true });
  await flush();
  expect(startLive).toHaveBeenCalled();
  useStore.getState().logSet(id, { exerciseId: 'bench-press', loadKg: 60, reps: 8, rir: 2, warmup: false });
  useStore.getState().startRest(150, 'bench-press', id);
  await flush();
  await flush();
  const calls = (updateLive as jest.Mock).mock.calls;
  expect(calls[calls.length - 1][0].mode).toBe('rest');
  // The rest goes stale at its end, so the island can show "rest over" without another update.
  expect(calls[calls.length - 1][0].staleAt).toBe(useStore.getState().rest.endsAt);
  expect(today()).toMatch(/\d{4}-\d{2}-\d{2}/);
});

test('a drop or rest-pause step on the Lock Screen shows its weight, reps and RIR', () => {
  const { nextSetText } = require('../src/live');
  const plan = [{ exerciseId: 'bench-press', sets: 3, minReps: 8, maxReps: 12, rir: 2, restSeconds: 120, loadKg: null, technique: { kind: 'drop', count: 2, on: 'all', dropPercent: 20 } }];
  const set = { id: 'a', exerciseId: 'bench-press', loadKg: 60, reps: 10, rir: 1, warmup: false, completedAt: '2030-01-07T10:00:00Z', restSeconds: null };
  const draft = (technique: string, kg: number, reps: number) => ({ kg, reps, rir: null, warmup: false, implements: 1, technique, step: 1, count: 2 });
  const session = (d: object) => ({ id: 's', programId: null, dayId: null, name: 'Push', date: '2030-01-07', plan, sets: [set], drafts: { 'bench-press': d }, startedAt: '2030-01-07T09:50:00Z', finishedAt: null, sessionRpe: null, notes: '' });
  expect(nextSetText(session(draft('drop', 48, 12)), 'kg')).toBe('D1 · Drop set 1 of 2 · 48 kg × 12 (up to 30) · RIR 0');
  const rp = { ...plan[0], technique: { kind: 'restPause', count: 2, on: 'all', restSeconds: 15 } };
  expect(nextSetText({ ...session(draft('restPause', 60, 15)), plan: [rp] }, 'kg')).toBe('RP1 · Rest-pause 1 of 2 · 60 kg × 15 · RIR 0');
});

test('a drop started by hand on a set planned with a rest-pause does not borrow its cap; no weight says reps', () => {
  const { nextSetText } = require('../src/live');
  const rp = { exerciseId: 'push-up', sets: 2, minReps: 8, maxReps: 12, rir: 2, restSeconds: 90, loadKg: null, technique: { kind: 'restPause', count: 1, on: 'all', restSeconds: 15 } };
  const set = { id: 'a', exerciseId: 'push-up', loadKg: 0, reps: 10, rir: 1, warmup: false, completedAt: '2030-01-07T10:00:00Z', restSeconds: null };
  const session = { id: 's', programId: null, dayId: null, name: 'Push', date: '2030-01-07', plan: [rp], sets: [set], drafts: { 'push-up': { kg: 0, reps: 8, rir: null, warmup: false, implements: 1, technique: 'drop', step: 1, count: 1 } }, startedAt: '2030-01-07T09:50:00Z', finishedAt: null, sessionRpe: null, notes: '' };
  expect(nextSetText(session, 'kg')).toBe('D1 · Drop set 1 of 1 · 8 reps');
});

test('the Lock Screen follows the exercise that is open, and shows the next set as tiles (W1 for a warm-up, 2/3 for a working set)', () => {
  const { liveState } = require('../src/live');
  const ex = (exerciseId: string) => ({ exerciseId, sets: 3, minReps: 12, maxReps: 18, rir: 2, restSeconds: 90, loadKg: null });
  const set = { id: 'a', exerciseId: 'tricep-pushdown', loadKg: 15, reps: 15, rir: 2, warmup: false, completedAt: '2030-01-07T10:00:00Z', restSeconds: null };
  const session = {
    id: 's', programId: null, dayId: null, name: 'Shoulders & Arms', date: '2030-01-07', plan: [ex('incline-db-curl'), ex('tricep-pushdown')], sets: [set],
    drafts: { 'tricep-pushdown': { kg: 15, reps: 14, rir: null, warmup: false, implements: 1 } },
    current: 'tricep-pushdown', startedAt: '2030-01-07T09:00:00Z', finishedAt: null, sessionRpe: null, notes: '',
  };
  const state = (x: object) => liveState({ ...useStore.getState(), sessions: [x], activeSession: 's', rest: { endsAt: null, paused: null, total: 0 }, cardioRun: null }).state;
  // The pushdown is open (the curl, first in the list, is not started): the island shows the pushdown.
  const lift = state(session);
  expect(lift.subtitle).toBe('Cable Tricep Pushdown');
  expect([lift.setTag, lift.warm, lift.setLoad, lift.loadLabel, lift.setReps, lift.setRir]).toEqual(['2/3', false, '15', 'KG', '12–18', '2']);
  // A warm-up: W and its number, no "Warm-up" spelled out.
  const warm = state({ ...session, sets: [], drafts: { 'tricep-pushdown': { kg: 10, reps: 5, rir: 5, warmup: true, implements: 1 } } });
  expect([warm.setTag, warm.warm, warm.setReps, warm.setRir]).toEqual(['W1', true, '5', '5+']);
  // Nothing open yet: the first exercise with sets left.
  expect(state({ ...session, current: undefined }).subtitle).toBe('Incline Dumbbell Curl');
  // The open one finished: the next one after it.
  const done = { ...set, id: 'b' }, done2 = { ...set, id: 'c' };
  expect(state({ ...session, plan: [ex('incline-db-curl'), ex('tricep-pushdown'), ex('cable-lateral-raise')], sets: [set, done, done2] }).subtitle).toBe('Cable Lateral Raise');
  // Its last set is done but its small sets are not: it is still the one being worked on.
  const small = { kg: 15, reps: 4, rir: null, warmup: false, implements: 1, technique: 'cluster', step: 1, count: 3, chainOf: 2 };
  const chain = { ...session, plan: [ex('incline-db-curl'), ex('tricep-pushdown'), ex('cable-lateral-raise')], sets: [set, done, done2] };
  const mid = state({ ...chain, drafts: { 'tricep-pushdown': small } });
  expect([mid.subtitle, mid.setReps]).toEqual(['Cable Tricep Pushdown', '4']);
  expect(currentExercise({ ...chain, drafts: { 'tricep-pushdown': small } } as any)).toMatchObject({ index: 1, set: 3, of: 3 });
  // The strip and the Lock Screen name the small set the same way.
  expect(mid.setTag).toBe(stepNow(chain.plan[1] as any, small as any)!.tag);
  expect(stepNow(chain.plan[1] as any, small as any)).toMatchObject({ tag: 'C1', words: 'Cluster 1 of 3' });
});
