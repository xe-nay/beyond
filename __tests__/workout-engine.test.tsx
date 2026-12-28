/// <reference types="jest" />
// The workout screen itself, driven through the synthetic plan (scripts/synthetic-plan.mjs) as a
// lifter would: the same buttons, a fake clock. Every technique runs on screen and lands in the store
// as it should; double taps log once; rests and transitions start when they should; closing the app
// and opening it again resumes at the same step with the same rest deadline.
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { AppState, StyleSheet } from 'react-native';

import { exercises } from '../src/catalog';
import { applyChoices, parseTrainingFile } from '../src/domain/importer';
import '../src/domain/planV2';
import { keyOf } from '../src/domain/steps';
import type { Session } from '../src/domain/types';
import { restLeft, today, useStore } from '../src/store';

jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('react-native-reanimated', () => {
  const { useState } = require('react');
  const useSharedValue = (first: unknown) => useState(() => ({ value: first, get() { return this.value; }, set(v: unknown) { this.value = v; } }))[0];
  // A wheel's scroll events reach it, as on the phone.
  return { ...require('react-native-reanimated/mock'), cubicBezier: () => 'ease', useReducedMotion: () => true, useSharedValue, useAnimatedScrollHandler: (on: (e: unknown) => void) => (e: { nativeEvent: unknown }) => on(e.nativeEvent) };
});
jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn(), back: jest.fn(), replace: jest.fn(), canGoBack: () => true }), useLocalSearchParams: () => ({}), usePathname: () => '/workout' }));

// The strike stays: the fake clock of the animations ends it at once.
jest.mock('../src/components/Lightning', () => { const { View } = require('react-native'), real = jest.requireActual('../src/components/Lightning'); return { ...real, Strikes: () => (real.useStrikes((x: { n: number }) => x.n) ? <View testID="lightning" /> : null) }; });
import { RestEngine } from '../src/components/RestEngine';
import { Wheel } from '../src/components/deck/Wheel';
import { PROVERBS } from '../src/domain/proverbs';
import { syntheticPlan } from '../src/domain/syntheticPlan';

const day = today();
const S = () => useStore.getState();
const session = (): Session => S().sessions.find((x) => x.id === S().activeSession)!;
const entry = (key: string) => session().plan.findIndex((p) => keyOf(p) === key);
const setsOf = (key: string) => session().sets.filter((x) => (x.instanceId ?? x.exerciseId) === key || (!x.instanceId && session().plan[entry(key)]?.exerciseId === x.exerciseId && entry(key) === session().plan.findIndex((p) => p.exerciseId === x.exerciseId)));
const draft = (key: string) => session().drafts?.[key];
const tick = (ms = 800) => act(() => { jest.advanceTimersByTime(ms); });
/** The rest covers the workout: it is put aside, and goes on. */
const aside = () => screen.queryAllByLabelText(/^Back to the workout/).forEach((x) => fireEvent.press(x));
const tap = (text: RegExp | string) => { fireEvent.press(screen.getAllByText(text)[0]); aside(); };
/** The same, the rest left open over the workout. */
const tap2 = (text: RegExp | string) => { fireEvent.press(screen.getAllByText(text)[0]); };
const enter = (key: string, patch: Record<string, unknown>) => act(() => {
  S().patchSession(session().id, { drafts: { ...session().drafts, [key]: { ...(draft(key) ?? {}), ...patch, auto: undefined } as never } });
});
const open = (name: RegExp) => { tap(name); };
const press = (label: RegExp | string) => { fireEvent.press(screen.getAllByLabelText(label)[0]); aside(); };
const turn = (wheel: RegExp, action: 'increment' | 'decrement') => fireEvent(screen.getAllByLabelText(wheel)[0], 'accessibilityAction', { nativeEvent: { actionName: action } });
/** The value a wheel stands on. */
const wheelAt = (wheel: RegExp | string) => screen.getAllByLabelText(wheel)[0].props.accessibilityValue.text;

function start(entryId: string) {
  const file = syntheticPlan(day);
  const r = parseTrainingFile(JSON.stringify(file), exercises, { sessions: [], cardio: [] });
  expect(r.errors).toEqual([]);
  const a = applyChoices(r, {}, 'replace');
  S().importData(a.sessions, a.cardio, a.remove, a.rest, r.source);
  const id = S().sessions.find((x) => x.id.endsWith(`-${entryId}`))!.id;
  S().startSession({ sessionId: id });
  const Workout = require('../app/workout').default;
  return render(<Workout />);
}

beforeEach(() => {
  jest.useFakeTimers({ now: new Date(`${day}T10:00:00`) });
  S().reset();
  S().setTimer({ autoStart: true });
});
afterEach(() => jest.useRealTimers());

test('top set and back-offs: warm-ups with their rests, back-off weight from the top set actually lifted, one log per double tap', () => {
  start('upper');
  // Two warm-ups, each followed by its planned rest.
  tap(/Log warm-up/);
  expect(Math.round(restLeft())).toBe(60);
  tick();
  tap(/Log warm-up/);
  expect(Math.round(restLeft())).toBe(90);
  tick();
  // The top set at 30 kg per dumbbell, 7 reps, RIR 1.
  enter('press-heavy', { kg: 30, reps: 7, rir: 1 });
  tap(/Complete set 1/);
  const top = setsOf('press-heavy').filter((x) => !x.warmup);
  expect(top.map((x) => [x.loadKg, x.reps, x.target?.kind, x.instanceId])).toEqual([[30, 7, 'topSet', 'press-heavy']]);
  expect(Math.round(restLeft())).toBe(180);
  // The back-off is 85% of the 30 kg lifted, rounded to the dumbbells (2 kg steps there): 25.5 → 26 kg.
  expect(draft('press-heavy')!.kg).toBe(26);
  tick();
  // A double tap (the same press twice, no time between) logs one set.
  enter('press-heavy', { reps: 9, rir: 2 });
  // The same button pressed twice before the screen settles: the second press lands on what is now
  // "Complete set 3" and must not log it.
  const button = screen.getAllByText(/Complete set 2/)[0];
  fireEvent.press(button);
  fireEvent.press(button);
  expect(setsOf('press-heavy').filter((x) => !x.warmup)).toHaveLength(2);
  const b1 = setsOf('press-heavy').filter((x) => !x.warmup)[1];
  expect([b1.loadKg, b1.target?.kind, b1.target?.tempo]).toEqual([26, 'backOff', '3-1-1-0']);
  // The store refuses the same set again within a moment too (a repeated Lock Screen action).
  const again = S().logSet(session().id, { exerciseId: b1.exerciseId, instanceId: b1.instanceId, loadKg: 26, reps: 9, rir: 2, warmup: false, target: b1.target });
  expect(again.id).toBe(b1.id);
  expect(setsOf('press-heavy').filter((x) => !x.warmup)).toHaveLength(2);
});

test('rest-pause, cluster, myo-reps with their stop rule, mechanical drop, drops with a skipped step, partials', () => {
  start('upper');
  // Rest-pause on the row's last set: the pause first, the normal rest only after the step.
  open(/Seated Cable Row/);
  enter('row', { kg: 50, reps: 10, rir: 2, warmup: false });
  tap(/Complete set 1/);
  tick();
  enter('row', { kg: 50, reps: 10, rir: 1 });
  // The card says what follows the set: its step, then the normal rest.
  expect(screen.getAllByLabelText(/then Rest-pause, then 2:00 rest/).length).toBe(1);
  tap(/Complete set 2/);
  expect(draft('row')!.technique).toBe('restPause');
  expect(Math.round(restLeft())).toBe(20);
  // The step as a tile in the chain, live now: same weight, its pause, its cap, and the rest after the chain.
  expect(screen.getAllByText(/^RP1$/).length).toBeGreaterThan(0);
  expect(screen.getAllByText(/^Rest-pause/).length).toBeGreaterThan(0);
  expect(screen.getAllByLabelText(/^Rest-pause 1: 50 kg, up to 6 reps, RIR 0, same weight, after 20 s, optional, now$/).length).toBe(1);
  enter('row', { reps: 4 });
  tick();
  tap(/Log mini-set 1 of 1/);
  expect(setsOf('row').map((x) => x.technique ?? 'set')).toEqual(['set', 'set', 'restPause']);
  expect(setsOf('row')[2].loadKg).toBe(50);
  expect(Math.round(restLeft())).toBe(120);
  tick();

  // Cluster: the set then three bouts of 3 after 20 s; one set in all.
  open(/^Pull-Up$/);
  enter('pullup', { kg: 0, reps: 3, rir: 2, warmup: false });
  tap(/Complete set 1/);
  for (const n of [1, 2, 3]) {
    expect(Math.round(restLeft())).toBe(20);
    tick();
    tap(new RegExp(`Log cluster ${n} of 3`));
  }
  expect(setsOf('pullup').map((x) => x.technique ?? 'set')).toEqual(['set', 'cluster', 'cluster', 'cluster']);
  expect(Math.round(restLeft())).toBe(180);
  tick();

  // The same exercise again: its own sets; myo-reps stop when a mini-set falls under 3 reps.
  open(/Incline Dumbbell Press/);
  const pump = entry('press-pump');
  act(() => { fireEvent.press(screen.getAllByText(/#2/)[0]); });
  expect(session().plan[pump].occurrence).toBe('press-pump');
  enter('press-pump', { kg: 14, reps: 13, rir: 2, warmup: false });
  tap(/Complete set 1/);
  tick();
  enter('press-pump', { kg: 14, reps: 12, rir: 1 });
  tap(/Complete set 2/);
  expect(draft('press-pump')!.technique).toBe('myoRep');
  tick(6000);
  enter('press-pump', { reps: 4 });
  tap(/Log myo-rep 1 of 4/);
  tick(6000);
  enter('press-pump', { reps: 2 });
  tap(/Log myo-rep 2 of 4/);
  expect(setsOf('press-pump').map((x) => x.technique ?? 'set')).toEqual(['set', 'set', 'myoRep', 'myoRep']);
  expect(setsOf('press-heavy')).toEqual([]); // the first instance kept none of these
  expect((session().skipped ?? []).filter((x) => x.reason === 'reps under 3').map((x) => x.id)).toEqual(['pump-myo-3', 'pump-myo-4']);
  expect(draft('press-pump')!.technique).toBeUndefined();
  expect(Math.round(restLeft())).toBe(90);
  tick();

  // Mechanical drop: straight on with the easier variation, kept with the set.
  open(/Machine Chest Press/);
  enter('chest-machine', { kg: 60, reps: 10, rir: 1, warmup: false });
  tap(/Complete set 1/);
  expect(draft('chest-machine')!.technique).toBe('mechanicalDrop');
  tick();
  tap(/Log easier variation 1 of 1/);
  const mech = setsOf('chest-machine')[1];
  expect([mech.technique, mech.variant, mech.loadKg]).toEqual(['mechanicalDrop', 'close grip', 60]);
  tick();

  // Drops: 75% of the step before, rounded; the second (optional) skipped on purpose; then partials.
  open(/Dumbbell Lateral Raise/);
  enter('raise', { kg: 12, reps: 14, rir: 1, warmup: false });
  tap(/Complete set 1/);
  tick();
  enter('raise', { kg: 12, reps: 12, rir: 0 });
  tap(/Complete set 2/);
  expect(draft('raise')!.kg).toBe(9); // 12 × 75% = 9
  tick();
  tap(/Log drop 1 of 3/);
  tick();
  tap(/Skip step/);
  expect((session().skipped ?? []).some((x) => x.id === 'raise-d2' && x.reason === 'skipped')).toBe(true);
  expect(draft('raise')!.technique).toBe('partials');
  tap(/Log partials 3 of 3/);
  expect(setsOf('raise').map((x) => x.technique ?? 'set')).toEqual(['set', 'set', 'drop', 'partials']);
  expect(Math.round(restLeft())).toBe(90);
});

test('superset: the transition after the first member, the round rest after the last', () => {
  start('upper');
  open(/Incline Dumbbell Curl/);
  // The group shows as one strip: its members in order, the round, the transition and the round rest.
  expect(screen.getAllByText(/^Superset \w+ · round 1 of \d+$/).length).toBe(1);
  expect(screen.getAllByText(/15 s between · 1:30 after the round/).length).toBe(1);
  // No NaN anywhere on screen (a colour or size with NaN stops the screen on the phone, not here).
  expect(JSON.stringify(screen.toJSON())).not.toMatch(/NaN/);
  enter('curl', { kg: 10, reps: 11, rir: 1, warmup: false });
  tap(/Complete set 1/);
  // On to the pushdown after its 15 s transition.
  expect(Math.round(restLeft())).toBe(15);
  expect(S().rest.exerciseId).toBe('tricep-pushdown');
  tick();
  enter('pushdown', { kg: 25, reps: 11, rir: 1, warmup: false });
  tap(/Complete set 1/);
  expect(Math.round(restLeft())).toBe(90);
});

const said = () => PROVERBS.filter((x) => screen.queryAllByText(x.text, { includeHiddenElements: true }).length).map((x) => x.text);
test('a proverb in every rest, another one each time, also in a superset, after a warm-up and in a pause between small sets; none without a rest or once he is quiet', () => {
  start('upper');
  tap2(/Log warm-up/);
  const first = said();
  expect(first).toHaveLength(1);
  act(() => S().addRest(15));
  expect(said()).toEqual(first);
  aside();
  expect(said()).toEqual([]);
  tick();
  open(/Incline Dumbbell Curl/);
  enter('curl', { kg: 10, reps: 11, rir: 1, warmup: false });
  tap2(/Complete set 1/);
  const second = said();
  expect(second).toHaveLength(1);
  expect(second).not.toEqual(first);
  // Sent away: quiet for this rest, and back in the next one.
  fireEvent.press(screen.getByLabelText(/^Yond says: /));
  expect(said()).toEqual([]);
  act(() => S().startRest(60, null, S().activeSession));
  expect(said()).toHaveLength(1);
  act(() => S().setTimer({ proverbs: false }));
  expect(said()).toEqual([]);
});

test('what he asks in a rest comes first, and once it is answered the proverb takes its place', () => {
  start('upper');
  open(/Seated Cable Row/);
  // Far too light: he means another weight for the next set.
  enter('row', { kg: 30, reps: 12, rir: 5, warmup: false });
  tap2(/Complete set 1/);
  expect(said()).toEqual([]);
  fireEvent.press(screen.getAllByLabelText(/^Keep /)[0]);
  tick(2000);
  expect(said()).toHaveLength(1);
});

test('a rest that runs out strikes on the workout itself, which on a phone lies over everything around the screens; a skipped one does not', () => {
  const view = start('upper'), Workout = require('../app/workout').default, strikes = () => view.queryAllByTestId('lightning', { includeHiddenElements: true }).length;
  AppState.currentState = 'active';
  render(<RestEngine />);
  act(() => S().startRest(30, 'row', S().activeSession));
  tick(1000);
  act(() => S().stopRest());
  tick(200);
  view.rerender(<Workout />);
  expect(strikes()).toBe(0);
  act(() => S().startRest(5, 'row', S().activeSession));
  for (let i = 0; i < 52; i++) tick(100);
  expect(S().rest.endsAt).toBeNull();
  view.rerender(<Workout />);
  expect(strikes()).toBe(1);
});

test('unknown RIR is logged as not assessed, never as the plan’s RIR', () => {
  start('upper');
  open(/Seated Cable Row/);
  enter('row', { kg: 50, reps: 10, warmup: false });
  press('Type the numbers');
  press(/^RIR –$/);
  press('Not assessed');
  press('Close');
  expect(draft('row')!.rirUnknown).toBe(true);
  tap(/Complete set 1/);
  const x = setsOf('row')[0];
  expect([x.rir, x.rirUnknown]).toEqual([null, true]);
  // The next set starts unrated again: nothing is carried over or filled in from the plan.
  expect(draft('row')!.rir).toBeNull();
  expect(draft('row')!.rirUnknown).toBeUndefined();
});

test('timed hold and one side at a time', () => {
  start('lower');
  open(/^Plank$/);
  enter('plank', { kg: 0, warmup: false });
  // One button, its timer: stopped, the set is logged, its rest runs, and its seconds are shown to be saved with its effort.
  press('Start');
  tick(41_000);
  press('Stop');
  // A second tap on Stop does not save it unseen.
  press('Save 41 s');
  expect(screen.queryAllByText('Save 41 s').length).toBeGreaterThan(0);
  expect(restLeft()).toBeGreaterThan(0);
  turn(/^Reps in reserve$/, 'increment');
  turn(/^Reps in reserve$/, 'increment');
  tick(500);
  press('Save 41 s');
  expect(screen.queryByText('Save 41 s')).toBeNull();
  const h = setsOf('plank')[0];
  expect(h.rir).toBe(1);
  expect([h.seconds, h.reps, h.target?.holdSeconds]).toEqual([41, 0, [30, 45]]);
  tick();
  open(/Bulgarian Split Squat/);
  expect(screen.getAllByText(/^Start with your left side/).length).toBeGreaterThan(0);
  tap(/^Between sides · 30s$/);
  expect(Math.round(restLeft())).toBe(30);
});

test('a set timer forgotten on stops at the longest hold', () => {
  S().startSession({ empty: true });
  act(() => { S().addPlanExercise(session().id, 'plank'); });
  const Workout = require('../app/workout').default;
  render(<Workout />);
  press('Start');
  tick(25 * 60_000);
  press('Stop');
  expect(session().sets[0].seconds).toBe(600);
});

test('the beeps of a timed set are made ready before its target, once, and stop with it', () => {
  const sound = require('../src/sound'), asked = jest.spyOn(sound, 'countdownTo'), cut = jest.spyOn(sound, 'stopCue');
  S().startSession({ empty: true });
  act(() => { S().addPlanExercise(session().id, 'plank'); });
  const Workout = require('../app/workout').default;
  render(<Workout />);
  press('Start');
  const from = Date.now();
  // A double tap starts it and does not stop it.
  tick(100);
  press('Stop');
  expect(session().sets).toHaveLength(0);
  tick(23_800);
  expect(asked).not.toHaveBeenCalled();
  // Five beeps, and a second before them to load the sound and lower the music.
  tick(200);
  expect(asked.mock.calls).toEqual([[from + 30_000, 5, 'end']]);
  cut.mockClear();
  tick(2000);
  press('Stop');
  expect(cut).toHaveBeenCalled();
  tick(60_000);
  expect(asked).toHaveBeenCalledTimes(1);
});

test('an exercise that is done for time counts time without a plan saying so', () => {
  S().startSession({ empty: true });
  act(() => { S().addPlanExercise(session().id, 'plank'); });
  const Workout = require('../app/workout').default;
  render(<Workout />);
  expect(session().plan[0].hold).toEqual({ minSeconds: 30, maxSeconds: 60 });
  expect(screen.getAllByText('30–60').length).toBeGreaterThan(0);
  expect(screen.queryAllByLabelText('Reps')).toEqual([]);
  // Effort is the time itself: no reps in reserve on the card or the wheels.
  expect(screen.queryAllByLabelText('Reps in reserve')).toEqual([]);
  // The wheel is the target: turned, the button is still Start, and nothing is logged.
  expect(wheelAt('Seconds to go for')).toBe('30');
  for (let i = 0; i < 15; i++) turn(/^Seconds to go for$/, 'increment');
  expect(wheelAt('Seconds to go for')).toBe('45');
  expect(screen.queryAllByText(/Complete set/)).toEqual([]);
  expect(session().sets).toEqual([]);
  press('Start');
  expect(screen.queryAllByLabelText('Type the numbers')).toEqual([]);
  tick(20_000);
  // The target stays while it runs.
  expect(wheelAt('Seconds to go for')).toBe('45');
  press('Stop');
  expect(screen.getAllByText('of 45 s').length).toBeGreaterThan(0);
  // Not good enough: thrown away, its rest with it, and done again to the same target.
  tick(500);
  press(/time it again$/);
  expect(session().sets).toEqual([]);
  expect(restLeft()).toBe(0);
  expect(wheelAt('Seconds to go for')).toBe('45');
  press('Start');
  tick(52_000);
  press('Stop');
  // The rest runs already; getting up to the phone took two seconds.
  expect(restLeft()).toBeGreaterThan(0);
  expect(screen.getAllByText('+7 s').length).toBeGreaterThan(0);
  tick(500);
  turn(/^Seconds done$/, 'decrement');
  turn(/^Seconds done$/, 'decrement');
  press('Save 50 s');
  expect(session().sets.map((x) => [x.seconds, x.reps, x.rir])).toEqual([[50, 0, null]]);
  tick();
  // The rest is beside the button, as for every exercise; the next set starts from the same target.
  expect(screen.getAllByLabelText(/^Rest, .* left\. Open it$/)).toHaveLength(1);
  expect(wheelAt('Seconds to go for')).toBe('45');
  // Without the timer: logged as it is set.
  press('More options');
  press(/^Log it without the timer/);
  tick(500);
  press('Save 45 s');
  expect(session().sets[1].seconds).toBe(45);
  // Chosen in reps, it is counted.
  act(() => { S().patchPlan(session().id, 0, { hold: null }); });
  expect(screen.getAllByLabelText('Reps').length).toBeGreaterThan(0);
});

test('closed mid-workout and opened again: the same step, the same sets, the same rest deadline', () => {
  const first = start('upper');
  open(/Seated Cable Row/);
  enter('row', { kg: 50, reps: 10, rir: 2, warmup: false });
  tap(/Complete set 1/);
  tick();
  enter('row', { kg: 50, reps: 10, rir: 1 });
  tap(/Complete set 2/);
  const deadline = S().rest.endsAt;
  const saved = JSON.parse(JSON.stringify({ ...S() }));
  first.unmount();
  // The app is killed: memory is gone; the saved state comes back.
  act(() => { S().reset(); });
  expect(S().sessions).toEqual([]);
  act(() => { S().replaceAll(saved); });
  tick(5000);
  const Workout = require('../app/workout').default;
  render(<Workout />);
  expect(screen.getByLabelText('Skip rest')).toBeTruthy(); // opened on its rest
  aside();
  open(/Seated Cable Row/);
  expect(S().rest.endsAt).toBe(deadline);
  expect(Math.round(restLeft())).toBe(15);
  expect(setsOf('row')).toHaveLength(2);
  expect(screen.getAllByText(/Log mini-set 1 of 1/).length).toBeGreaterThan(0);
});

test('the suggestion aims at the RIR of the next set, not of the first', () => {
  // The row plans set 1 at RIR 2 and set 2 at RIR 1 (an owner report: set 2 was suggested at RIR 2).
  start('upper');
  open(/Seated Cable Row/);
  enter('row', { kg: 50, reps: 12, rir: 3, warmup: false });
  tap(/Complete set 1/);
  tick();
  // It stays on the card during the rest, when the next weight is put on.
  expect(screen.getAllByLabelText(/^Ask Yond: .* kg for \d+ reps at RIR 1$/).length).toBe(1);
  expect(screen.getAllByLabelText(/RIR 1\b|1 in reserve|1 rep in reserve/).length).toBeGreaterThan(0);
  expect(screen.queryAllByLabelText(/^Ask Yond: .* at RIR 2$/)).toHaveLength(0);
});

test('a machine profile: suggested weights only from what it has; other machines not compared', () => {
  start('upper');
  act(() => {
    S().saveProfile({ id: 'cable-l', name: 'Cable left', kind: 'stack', weights: { from: 5, to: 100, step: 5 }, createdAt: new Date().toISOString() });
    S().useProfile('seated-cable-row', { profileId: 'cable-l' });
  });
  open(/Seated Cable Row/);
  enter('row', { kg: 50, reps: 10, rir: 2, warmup: false });
  tap(/Complete set 1/);
  expect(setsOf('row')[0].profileId).toBe('cable-l');
  expect(screen.getAllByText(/Cable left/).length).toBeGreaterThan(0);
});

test('exercises can be moved and removed during the workout; the open one is kept for the Lock Screen', () => {
  start('upper');
  const plan0 = session().plan.map(keyOf);
  // The same exercise twice is told apart by VoiceOver too.
  expect(screen.getAllByLabelText(/^Incline Dumbbell Press #2, 0 of /).length).toBe(1);
  // Opening an exercise is kept with the session.
  open(/Incline Dumbbell Curl/);
  expect(session().current).toBe('curl');
  // VoiceOver's actions on an exercise (the same as holding it): move it later.
  const chip = () => screen.getAllByLabelText(/^Incline Dumbbell Curl, \d of \d sets/)[0];
  const at = plan0.indexOf('curl');
  fireEvent(chip(), 'accessibilityAction', { nativeEvent: { actionName: 'later' } });
  expect(session().plan.map(keyOf).indexOf('curl')).toBe(at + 1);
  expect(session().current).toBe('curl');
  // Remove it: asked first, then gone with its group.
  const alert = jest.spyOn(require('react-native').Alert, 'alert').mockImplementation((...a: any[]) => a[2].find((b: any) => b.style === 'destructive').onPress());
  fireEvent(chip(), 'accessibilityAction', { nativeEvent: { actionName: 'remove' } });
  expect(alert).toHaveBeenCalled();
  expect(session().plan.map(keyOf)).not.toContain('curl');
  expect(session().plan.some((p) => p.superset)).toBe(false);
  alert.mockRestore();
});

test('superset warm-ups alternate like the sets, and the Lock Screen shows each warm-up with its weight', () => {
  // A superset whose two exercises each have one warm-up (as plans write them).
  const sets = (id: string) => [1, 2].map((n) => ({ id: `${id}-${n}`, type: 'working', load: { mode: 'auto' }, minReps: 10, maxReps: 15, rir: 2, restSeconds: 90 }));
  const ex = (id: string, name: string) => ({ id, name, exerciseId: id, priority: 'high', progression: 'double', warmups: [{ percent: 60, reps: 5, restSeconds: 60 }], workingSets: sets(id) });
  const file = { format: 'beyond-training', version: 2, id: 'ss-warm', revision: 1, name: 'Superset warm-ups', metadata: { timezone: 'UTC', goal: 'hypertrophy' }, rules: [],
    entries: [{ id: 'ss', date: day, type: 'strength', name: 'Superset warm-ups', exercises: [ex('incline-db-curl', 'Incline Dumbbell Curl'), ex('cable-overhead-tricep-extension', 'Cable Overhead Tricep Extension')],
      groups: [{ id: 'arms-pair', type: 'superset', members: ['incline-db-curl', 'cable-overhead-tricep-extension'], rounds: 2, transitionSeconds: 15, restBetweenRoundsSeconds: 90 }] }] };
  const r = parseTrainingFile(JSON.stringify(file), exercises, { sessions: [], cardio: [] });
  expect(r.errors).toEqual([]);
  const a = applyChoices(r, {}, 'replace');
  S().importData(a.sessions, a.cardio, a.remove, a.rest, r.source);
  S().startSession({ sessionId: S().sessions.find((x) => x.date === day)!.id });
  const Workout = require('../app/workout').default;
  render(<Workout />);
  aside();
  const { liveState } = require('../src/live');
  const lock = () => liveState(S()).state;
  // The curl's warm-up: the screen's numbers are saved on opening, so the Lock Screen has its weight.
  expect(session().current).toBe('incline-db-curl');
  expect([lock().setTag, lock().warm, lock().setLoad !== null]).toEqual(['W1', true, true]);
  // Its own rest on the card, not the 15 s and 1:30 of the working sets.
  expect(screen.getAllByText(/1:00 rest after it/).length).toBe(1);
  expect(screen.queryAllByText(/15 s between/)).toEqual([]);
  tap(/^Log warm-up$/);
  expect(Math.round(restLeft())).toBe(60);
  // On to the extension's warm-up, with its weight on the Lock Screen too.
  expect(session().current).toBe('cable-overhead-tricep-extension');
  expect([lock().setTag, lock().warm, lock().setLoad !== null]).toEqual(['W1', true, true]);
  tick();
  tap(/^Log warm-up$/);
  expect(Math.round(restLeft())).toBe(60);
  // Back to the curl for the first working set, with the rests of the sets.
  expect(screen.getAllByText(/15 s between · 1:30 after the round/).length).toBe(1);
  expect(session().current).toBe('incline-db-curl');
  expect(screen.getAllByText(/Complete set 1/).length).toBeGreaterThan(0);
  expect(lock().setTag).toBe('1/2');
});

test('numbers saved on opening stay automatic: a swap recalculates them, a number you set is kept', () => {
  start('upper');
  open(/Incline Dumbbell Curl/);
  const at = entry('curl');
  expect(draft('curl')!.auto).toBe(true);
  const before = draft('curl')!.kg;
  // Swapped to a barbell curl (as the Swap screen does: the entry keeps its key, the exercise changes).
  act(() => { S().patchPlan(session().id, at, { exerciseId: 'barbell-curl' }); });
  tick(1100);
  expect(draft('curl')!.auto).toBe(true);
  expect(draft('curl')!.kg).not.toBe(before);
  // A number you set makes them yours: no longer recalculated.
  press('Type the numbers');
  press(/^RIR –$/);
  press('3 reps in reserve');
  expect(draft('curl')!.auto).toBeUndefined();
  expect(draft('curl')!.rir).toBe(3);
});

test('the wheels change the next set, on the Lock Screen too; a logged set is changed apart from it', () => {
  start('upper');
  const { liveState } = require('../src/live');
  const lock = () => liveState(S()).state;
  open(/Seated Cable Row/);
  enter('row', { kg: 50, reps: 10, rir: null, warmup: false });
  expect([wheelAt(/^Weight, kg/), wheelAt(/^Reps$/), wheelAt(/^Reps in reserve$/)]).toEqual(['50 kg', '10', 'not rated']);
  turn(/^Weight, kg/, 'increment');
  turn(/^Reps$/, 'decrement');
  const next = draft('row')!;
  expect(next.kg).toBeGreaterThan(50);
  expect([next.reps, next.rir]).toEqual([9, null]); // effort is never filled in
  expect(lock().setLoad).toBe(String(next.kg));
  tap(/Complete set 1/);
  tick();
  const [first] = setsOf('row');
  expect([first.loadKg, first.reps, first.rir]).toEqual([next.kg, 9, null]);

  // The logged set opened from its tile: its own numbers, and the Lock Screen still on the next set and its rest.
  const before = JSON.stringify(lock());
  const waiting = JSON.stringify(draft('row'));
  press(/^Set 1 · .*done: .* Tap to change it$/);
  expect(wheelAt(/^Reps$/)).toBe('9');
  turn(/^Reps$/, 'increment');
  turn(/^Reps$/, 'increment');
  expect(setsOf('row')[0].reps).toBe(9); // nothing changes before it is saved
  expect(JSON.stringify(draft('row'))).toBe(waiting);
  expect(JSON.stringify(lock())).toBe(before);
  tap('Cancel');
  expect(setsOf('row')[0].reps).toBe(9);
  press(/^Set 1 · .*done: /);
  turn(/^Reps$/, 'increment');
  tap('Save changes');
  tick();
  expect(setsOf('row').map((x) => [x.id, x.reps, x.loadKg])).toEqual([[first.id, 10, next.kg]]);
  expect(screen.getAllByText(/Complete set 2/).length).toBe(1);
});

test('typing the numbers: any weight, the reps and the RIR, then the set logged from the pad', () => {
  start('upper');
  open(/Seated Cable Row/);
  enter('row', { kg: 50, reps: 10, rir: null, warmup: false });
  press('Type the numbers');
  // On iOS `flex: 1` inside a button that shares a row has no height: the pad's rows were drawn over each other and
  // RIR could not be tapped (1.0.79). A button fills by growing from its content.
  const inside = StyleSheet.flatten((screen.getAllByLabelText(/^RIR –$/)[0].children[0] as unknown as { props: { style: object } }).props.style) as Record<string, unknown>;
  expect([inside.flex, inside.flexGrow, inside.flexShrink]).toEqual([undefined, 1, 1]);
  ['4', '7', 'Point', '5'].forEach((k) => press(k === 'Point' ? k : new RegExp(`^${k}$`)));
  expect(draft('row')!.kg).toBe(47.5);
  press('Next number');
  press(/^1$/); press(/^3$/);
  expect(draft('row')!.reps).toBe(13);
  press('Next number');
  press('1 reps in reserve');
  const buttons = screen.getAllByText(/Complete set 1/);
  fireEvent.press(buttons[buttons.length - 1]);
  expect(setsOf('row').map((x) => [x.loadKg, x.reps, x.rir])).toEqual([[47.5, 13, 1]]);
  expect(screen.queryAllByLabelText('Close the number pad')).toHaveLength(0);
});

test('a weight typed far too heavy is held at the most there is, and one already saved still opens', () => {
  start('upper');
  open(/Seated Cable Row/);
  enter('row', { kg: 50, reps: 10, rir: null, warmup: false });
  press('Type the numbers');
  ['1', '0', '0', '0'].forEach((k) => press(new RegExp(`^${k}$`)));
  expect(draft('row')!.kg).toBe(600);
  press('Close');
  enter('row', { kg: 5000 });
  expect(wheelAt(/^Weight, kg/)).toBe('5000 kg');
  turn(/^Weight, kg/, 'decrement');
  expect(draft('row')!.kg).toBeLessThan(5000);
});

test('from a warm-up to a working set: its RIR is not carried over, by the tile or by the options', () => {
  start('upper');
  const key = keyOf(session().plan[0]);
  expect([draft(key)!.warmup, draft(key)!.rir]).toEqual([true, 5]);
  press(/^Top set/);
  expect([draft(key)!.warmup, draft(key)!.rir]).toEqual([false, null]);
  expect(wheelAt(/^Reps in reserve$/)).toBe('not rated');
  enter(key, { warmup: true, rir: 5 });
  press('More options');
  tap('Make it a working set');
  expect([draft(key)!.warmup, draft(key)!.rir]).toEqual([false, null]);
});

test('last time on the front of the card: the same set with its RIR, and the difference with what is entered', () => {
  start('upper');
  const now = session();
  const old = { ...now, id: 'old', date: '2020-01-06', current: undefined, drafts: undefined, startedAt: '2020-01-06T10:00:00Z', finishedAt: '2020-01-06T11:00:00Z',
    sets: [[50, 12, 2], [45, 10, 0]].map(([loadKg, reps, rir], i) => ({ id: `o${i}`, exerciseId: 'seated-cable-row', instanceId: 'row', loadKg, reps, rir, warmup: false, completedAt: '2020-01-06T10:10:00Z', restSeconds: null })) } as Session;
  act(() => { S().set({ sessions: [old, ...S().sessions] } as never); });
  open(/Seated Cable Row/);
  enter('row', { kg: 55, reps: 11, rir: null, warmup: false });
  expect(screen.getAllByText(/^Last · Mon/).length).toBeGreaterThan(0);
  expect(screen.getAllByLabelText(/Last time · Set 1.*50.*12.*2/).length).toBe(1);
  tap(/Complete set 1/);
  tick();
  // On to set 2: last time's set 2, not its first.
  expect(screen.getAllByLabelText(/Last time · Set 2.*45.*10.*0/).length).toBe(1);
});

test('the rest: over the whole workout with what comes next, paused, put aside and opened again, the workout when it runs out', () => {
  start('upper');
  open(/Seated Cable Row/);
  enter('row', { kg: 50, reps: 10, rir: 2, warmup: false });
  fireEvent.press(screen.getAllByText(/Complete set 1/)[0]);
  const total = restLeft();
  expect(total).toBeGreaterThan(60);
  // Nothing of the workout can be reached under it.
  expect(screen.queryAllByText(/Complete set 2/)).toEqual([]);
  expect(screen.getByLabelText(/^Next: Set 2, .*50.*kg × 8–12\. Change it$/)).toBeTruthy();
  fireEvent.press(screen.getByLabelText('15 seconds more'));
  expect(Math.round(restLeft() - total)).toBe(15);
  fireEvent.press(screen.getByLabelText(/left\. Pause the rest$/));
  expect(S().rest.paused).not.toBeNull();
  fireEvent.press(screen.getByLabelText(/Resume the rest$/));
  expect(S().rest.endsAt).not.toBeNull();
  // Put aside: the workout, with the rest going on in a button that opens it again.
  fireEvent.press(screen.getByLabelText(/^Next: /));
  expect(screen.getAllByText(/Complete set 2/).length).toBeGreaterThan(0);
  fireEvent.press(screen.getByLabelText(/^Rest, \d+:\d\d left\. Open it$/));
  expect(screen.getByLabelText('Skip rest')).toBeTruthy();
  // Run out by itself (RestEngine ends it): the workout is there, with nothing in between.
  act(() => { jest.advanceTimersByTime(restLeft() * 1000); S().stopRest(); });
  expect(screen.queryByText('Go')).toBeNull();
  expect(screen.queryByLabelText('Skip rest')).toBeNull();
  expect(screen.getAllByText(/Complete set 2/).length).toBeGreaterThan(0);
  // Put aside and run out: the next rest is in sight again.
  act(() => { S().startRest(30, 'row', S().activeSession); });
  fireEvent.press(screen.getByLabelText(/^Next: /));
  act(() => { jest.advanceTimersByTime(30_000); S().stopRest(); });
  act(() => { S().startRest(30, 'row', S().activeSession); });
  expect(screen.getByLabelText('Skip rest')).toBeTruthy();
  fireEvent.press(screen.getByLabelText('Skip rest'));
  expect(S().rest.endsAt).toBeNull();
});

test('a tap late for "Skip rest" logs nothing: the button under it is the one that logs the set', () => {
  start('upper');
  open(/Seated Cable Row/);
  enter('row', { kg: 50, reps: 10, rir: 2, warmup: false });
  fireEvent.press(screen.getAllByText(/Complete set 1/)[0]);
  tick();
  // Skipped with a double tap: the second one lands on the workout.
  fireEvent.press(screen.getByLabelText('Skip rest'));
  fireEvent.press(screen.getAllByText(/Complete set 2/)[0]);
  expect(setsOf('row')).toHaveLength(1);
  // Run out by itself just before the tap: the same.
  act(() => { S().startRest(30, 'row', S().activeSession); });
  act(() => { jest.advanceTimersByTime(30_000); S().stopRest(); });
  fireEvent.press(screen.getAllByText(/Complete set 2/)[0]);
  expect(setsOf('row')).toHaveLength(1);
  // The rest put aside, its end changes nothing under the finger: the set is logged at once.
  act(() => { S().startRest(30, 'row', S().activeSession); });
  fireEvent.press(screen.getByLabelText(/^Next: /));
  tick();
  act(() => { S().stopRest(); });
  fireEvent.press(screen.getAllByText(/Complete set 2/)[0]);
  expect(setsOf('row')).toHaveLength(2);
});

test('two wheels rolling when the set is logged: both numbers count, on the next set and on a logged one', () => {
  start('upper');
  open(/Seated Cable Row/);
  enter('row', { kg: 50, reps: 10, rir: null, warmup: false });
  const { ScrollView } = require('react-native');
  const roll = (label: string, by: number) => {
    const w = screen.UNSAFE_getAllByType(Wheel).find((x) => x.props.label.startsWith(label))!;
    const list = w.findAllByType(ScrollView)[0], y = (w.props.index + by) * 36;
    act(() => { list.props.onScrollBeginDrag(); list.props.onScroll({ nativeEvent: { contentOffset: { y } } }); jest.advanceTimersByTime(20); });
    act(() => { list.props.onScrollEndDrag({ nativeEvent: {} }); list.props.onMomentumScrollBegin({ nativeEvent: {} }); });
  };
  roll('Weight', 2); roll('Reps', 3);
  expect(draft('row')).toMatchObject({ kg: 50, reps: 10 }); // nothing changes while they roll
  // A finger on the button stops them, before the press counts.
  fireEvent(screen.getAllByText(/Complete set 1/)[0], 'touchStart');
  const kg = draft('row')!.kg;
  expect(kg).toBeGreaterThan(50);
  expect(draft('row')!.reps).toBe(13);
  tap(/Complete set 1/);
  tick();
  expect(setsOf('row')[0]).toMatchObject({ loadKg: kg, reps: 13 });
  press(/^Set 1 · .*done: /);
  roll('Weight', -1); roll('Reps', -2);
  fireEvent(screen.getAllByText('Save changes')[0], 'touchStart');
  tap('Save changes');
  expect(setsOf('row')[0].reps).toBe(11);
  expect(setsOf('row')[0].loadKg).toBeLessThan(kg);
});
