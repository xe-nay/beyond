/// <reference types="jest" />
// Regression test with the plan file imported on the phone: the exact file when it is on this machine
// (fixtures/BEYOND_*.json, never published), else a synthetic fixture with the same entries, exercises,
// sets and steps for 11 and 14 December (fixtures/lower-b-upper-v2.json). Version 2 revision 2, the same
// file id as a version 1 plan imported before it: import → validation →
// replacing the version 1 plan → saved and loaded again → the planned card before starting → the
// workout screen running the steps → what is logged.
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { exercises } from '../src/catalog';
import { PlanCard } from '../src/components/WorkoutCard';
import { applyChoices, parseTrainingFile } from '../src/domain/importer';
import '../src/domain/planV2';
import type { Session } from '../src/domain/types';
import { restLeft, useStore } from '../src/store';

jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('react-native-reanimated', () => ({ ...require('react-native-reanimated/mock'), cubicBezier: () => 'ease', useReducedMotion: () => true }));
jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn(), back: jest.fn(), replace: jest.fn(), canGoBack: () => true }), useLocalSearchParams: () => ({}) }));
jest.mock('react-native-gesture-handler', () => ({ ...jest.requireActual('react-native-gesture-handler'), GestureDetector: ({ children }: { children: unknown }) => children }));

const EXACT = './fixtures/BEYOND_Dec11-27_V2_Performance_Based.json';
const FILE = JSON.stringify(require('fs').existsSync(require('path').join(__dirname, EXACT)) ? require(EXACT) : require('./fixtures/lower-b-upper-v2.json'));
const FILE_ID: string = JSON.parse(FILE).id;
const S = () => useStore.getState();
const tick = (ms = 800) => act(() => { jest.advanceTimersByTime(ms); });
/** The rest covers the workout: it is put aside, and goes on. */
const aside = () => screen.queryAllByLabelText(/^Back to the workout/).forEach((x) => fireEvent.press(x));
const tap = (text: RegExp | string) => { fireEvent.press(screen.getAllByText(text)[0]); aside(); };
const on = (date: string) => S().sessions.filter((x) => x.date === date && !x.finishedAt);
const active = (): Session => S().sessions.find((x) => x.id === S().activeSession)!;
const enter = (key: string, patch: Record<string, unknown>) => act(() => {
  S().patchSession(active().id, { drafts: { ...active().drafts, [key]: { ...(active().drafts?.[key] ?? {}), ...patch, auto: undefined } as never } });
});

function importFile(text: string) {
  const s = S();
  const r = parseTrainingFile(text, exercises, { sessions: s.sessions, cardio: s.cardio, planFiles: s.planFiles });
  expect(r.errors).toEqual([]);
  const a = applyChoices(r, {}, 'replace');
  s.importData(a.sessions, a.cardio, a.remove, a.rest, r.source);
  return r;
}

beforeEach(() => {
  jest.useFakeTimers({ now: new Date('2026-12-10T20:00:00') });
  S().reset();
  S().setTimer({ autoStart: true });
  // The version 1 plan imported before, with the same file id and entry ids.
  importFile(JSON.stringify({ format: 'beyond-training', version: 1, id: FILE_ID, entries: [
    { id: 'lower-b-2026-12-11', date: '2026-12-11', type: 'strength', name: 'Lower B', exercises: [{ name: 'Seated Leg Curl', sets: 2, minReps: 10, maxReps: 15, rir: 2, restSeconds: 120 }, { name: 'Leg Extension', sets: 2, minReps: 12, maxReps: 18, rir: 2, restSeconds: 120 }] },
    { id: 'upper-a-2026-12-14', date: '2026-12-14', type: 'strength', name: 'Upper', exercises: [{ name: 'Incline Dumbbell Press', sets: 3, minReps: 6, maxReps: 10, rir: 2, restSeconds: 180 }] },
  ] }));
  // Then the version 2 revision, and the app closed and opened again (saved state read back).
  importFile(FILE);
  const saved = JSON.parse(JSON.stringify(S()));
  S().reset();
  S().replaceAll(saved);
});
afterEach(() => jest.useRealTimers());

test('the file imports as version 2 and replaces the version 1 plan: one workout a day, every set and step kept', () => {
  expect(S().planFiles[FILE_ID]).toMatchObject({ version: 2, revision: 2 });
  const lower = on('2026-12-11');
  expect(lower).toHaveLength(1);
  expect(lower[0].name).toMatch(/^Lower B/);
  const curl = lower[0].plan.find((p) => p.occurrence === 'seated-leg-curl')!;
  expect(curl.setPlan!.map((t) => t.extensions?.map((e) => [e.kind, e.restBeforeSeconds, e.maxReps, e.rir]) ?? null)).toEqual([null, [['restPause', 20, 6, 1]]]);
  const ext = lower[0].plan.find((p) => p.occurrence === 'leg-extension')!;
  expect(ext.setPlan![1].extensions!.map((e) => [e.kind, e.loadPercent, e.restBeforeSeconds, e.maxReps, e.rir])).toEqual([['drop', 75, 0, 15, 1]]);
  const press = on('2026-12-14')[0].plan.find((p) => p.occurrence === 'incline-db-press')!;
  expect(press.setPlan!.map((t) => [t.kind, t.load])).toEqual([
    ['topSet', { mode: 'auto' }],
    ['backOff', { mode: 'relative', ref: 'incline-db-press-s1', percent: 90 }],
    ['backOff', { mode: 'relative', ref: 'incline-db-press-s1', percent: 90 }],
  ]);
});

test('before starting: the planned card shows each set as a tile, its type, the 90% back-offs, and the steps connected to their set', () => {
  const lower = on('2026-12-11')[0];
  render(<PlanCard title={lower.name} label="Planned" plan={lower.plan} unit="kg" />);
  // Each set is a tile; the steps chained to it are chips under it, which say them in full (tapped or spoken).
  expect(screen.getAllByLabelText(/^Steps after this set: • Rest-pause · 20 s pause · same weight · up to 6 reps · RIR 1/).length).toBe(1);
  expect(screen.getAllByLabelText(/^Steps after this set: • Drop set −25% \(75% of the weight before\) · no rest · up to 15 reps · RIR 1/).length).toBe(1);
  expect(screen.getAllByText('RP').length).toBe(1);
  const upper = on('2026-12-14')[0];
  render(<PlanCard title={upper.name} label="Planned" plan={upper.plan} unit="kg" />);
  // The top set, then the two back-offs that ask the same thing as one tile ×2 at 90% of it.
  expect(screen.getAllByText('TOP').length).toBe(1);
  expect(screen.getAllByLabelText(/^Top set: /).length).toBe(1);
  expect(screen.getAllByLabelText(/^2 back-offs: .*90% of the top set/).length).toBe(1);
  expect(screen.getAllByText('×2').length).toBeGreaterThan(0);
});

test('Lower B on the workout screen: the steps are shown before, run after their set, and the normal rest waits for them', () => {
  act(() => { jest.setSystemTime(new Date('2026-12-11T07:00:00')); });
  S().startSession({ sessionId: on('2026-12-11')[0].id });
  const Workout = require('../app/workout').default;
  render(<Workout />);

  // Seated Leg Curl: the rest-pause is visible under set 2 from the start, locked until set 2 is done.
  tap(/Seated Leg Curl/);
  expect(screen.getAllByText(/^RP1$/).length).toBe(1);
  // Its tile says it whole: the weight, the cap, the RIR and the pause before it.
  expect(screen.getAllByLabelText(/^Rest-pause 1: .*up to 6 reps, RIR 1, same weight, after 20 s, (optional, )?provisional, to do$/).length).toBe(1);
  enter('seated-leg-curl', { kg: 45, reps: 12, rir: 2, warmup: false });
  tap(/Complete set 1/);
  expect(Math.round(restLeft())).toBe(120);
  tick();
  enter('seated-leg-curl', { kg: 45, reps: 11, rir: 1 });
  tap(/Complete set 2/);
  // Straight into the rest-pause: its 20 s pause runs, not the 2 minutes.
  expect(active().drafts!['seated-leg-curl'].technique).toBe('restPause');
  expect(Math.round(restLeft())).toBe(20);
  expect(active().drafts!['seated-leg-curl'].kg).toBe(45);
  tick(20_000);
  enter('seated-leg-curl', { reps: 4, rir: 1 });
  tap(/Log mini-set 1 of 1/);
  // The chain is done: now the set's 2 minutes.
  expect(Math.round(restLeft())).toBe(120);
  const curl = active().sets.filter((x) => x.exerciseId === 'seated-leg-curl');
  expect(curl.map((x) => [x.technique ?? 'set', x.loadKg, x.reps])).toEqual([['set', 45, 12], ['set', 45, 11], ['restPause', 45, 4]]);
  expect(curl[2].target).toMatchObject({ kind: 'extension', extensionId: 'seated-leg-curl-s2-rp', maxReps: 6, rir: 1 });
  tick();

  // Leg Extension: the drop is visible under set 2 with its provisional weight, then live after set 2.
  tap(/Leg Extension/);
  expect(screen.getAllByText(/^D1$/).length).toBe(1);
  expect(screen.getAllByLabelText(/^Drop set 1: .*up to 15 reps, RIR 1, −25%, no pause, (optional, )?provisional, to do$/).length).toBe(1);
  enter('leg-extension', { kg: 67.5, reps: 18, rir: 2, warmup: false });
  tap(/Complete set 1/);
  tick();
  enter('leg-extension', { kg: 67.5, reps: 17, rir: 1 });
  tap(/Complete set 2/);
  // No rest before a drop; the weight is 75% of 67.5 = 50.6, rounded to the machine's 2.5 kg steps: 50.
  expect(restLeft()).toBe(0);
  expect(active().drafts!['leg-extension']).toMatchObject({ technique: 'drop', kg: 50 });
  tick();
  enter('leg-extension', { reps: 9, rir: 1 });
  tap(/Log drop 1 of 1/);
  // The set's 2 minutes after the chain, unless nothing is left in the workout (no needless timer).
  const moreAfter = active().plan.findIndex((p) => p.occurrence === 'leg-extension') < active().plan.length - 1;
  expect(Math.round(restLeft())).toBe(moreAfter ? 120 : 0);
  expect(active().sets.filter((x) => x.exerciseId === 'leg-extension').map((x) => [x.technique ?? 'set', x.loadKg])).toEqual([['set', 67.5], ['set', 67.5], ['drop', 50]]);
});

test('Upper on 14 December: the back-offs follow the top set actually lifted (90%)', () => {
  act(() => { jest.setSystemTime(new Date('2026-12-14T07:00:00')); });
  S().startSession({ sessionId: on('2026-12-14')[0].id });
  const Workout = require('../app/workout').default;
  render(<Workout />);
  expect(screen.getAllByLabelText(/^Top set · 6–10 reps · target RIR 2: .*(now|to do)$/).length).toBe(1);
  expect(screen.getAllByLabelText(/^Back-off 1 · 8–12 reps · target RIR 2 · 90% of the top set \(provisional\): /).length).toBe(1);
  enter('incline-db-press', { kg: 20, reps: 9, rir: 2, warmup: false });
  tap(/Complete set 1/);
  // 90% of the 20 kg lifted = 18 kg.
  expect(active().drafts!['incline-db-press'].kg).toBe(18);
  expect(screen.getAllByLabelText(/^Back-off 1 · 8–12 reps · target RIR 2 · 90% of the top set: 18 kg, now$/).length).toBe(1);
  expect(Math.round(restLeft())).toBe(180);
});
