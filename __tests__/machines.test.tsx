/// <reference types="jest" />
// A machine made for an exercise that already has sets: they are given to it as it is made, or later, and back.
import { fireEvent, render, screen } from '@testing-library/react-native';

import { machineDays } from '../src/domain/calc';
import { comparable } from '../src/domain/equipment';
import type { Session, WorkoutSet } from '../src/domain/types';
import { useStore } from '../src/store';

jest.mock('react-native-reanimated', () => ({ ...require('react-native-reanimated/mock'), cubicBezier: () => 'ease', useReducedMotion: () => true }));
let mockParams: { exercise?: string } = {};
const mockBack = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn(), back: mockBack }), useLocalSearchParams: () => mockParams }));

const S = () => useStore.getState();
const EX = 'leg-press';
const set = (id: string, loadKg: number, profileId?: string): WorkoutSet => ({ id, exerciseId: EX, reps: 10, loadKg, rir: 2, warmup: false, completedAt: '2030-01-01T10:00:00.000Z', restSeconds: null, ...(profileId ? { profileId } : {}) });
const day = (date: string, sets: WorkoutSet[]) => ({ id: date, programId: null, dayId: null, name: 'Legs', date, plan: [], sets, startedAt: null, finishedAt: `${date}T11:00:00.000Z`, sessionRpe: null, notes: '', source: 'app' }) as unknown as Session;
const on = () => S().sessions.flatMap((x) => x.sets).filter((x) => comparable(x, S().profileUse[EX])).map((x) => x.id);
const machine = (id: string, name: string) => S().saveProfile({ id, name, exercises: [EX], kind: 'stack', weights: { from: 5, to: 200, step: 5 }, createdAt: '2030-01-01' });
const show = (exercise?: string) => { mockParams = { exercise }; render(<>{require('react').createElement(require('../app/equipment').default)}</>); };

beforeEach(() => { S().reset(); mockBack.mockClear(); useStore.setState({ sessions: [day('2030-01-01', [set('a', 100), set('b', 110)]), day('2030-01-05', [set('c', 120, 'old')])] }); });

test('the days of an exercise by machine, the latest first, with the best set of each', () => {
  expect(machineDays(S().sessions, EX).map((d) => [d.date, d.profileId, d.count, d.best.loadKg])).toEqual([['2030-01-05', 'old', 1, 120], ['2030-01-01', undefined, 2, 110]]);
});

test('the best set counts the body weight moved', () => {
  const x = [{ ...set('x', 20), bodyKg: 60 }, { ...set('y', 10), bodyKg: 80 }];
  expect(machineDays([day('2030-01-01', x)], EX)[0].best.id).toBe('y');
});

test('a warm-up is the best set only while there is no other', () => {
  const heavy = { ...set('w', 130), warmup: true };
  for (const x of [[heavy, set('x', 60)], [set('x', 60), heavy]]) expect(machineDays([day('2030-01-01', x)], EX)[0]).toMatchObject({ count: 1, best: { id: 'x' } });
  expect(machineDays([day('2030-01-01', [heavy])], EX)[0]).toMatchObject({ count: 0, best: { id: 'w' } });
});

test('a day put on one machine stays on it when another is picked', () => {
  machine('m1', 'Assisted'); machine('m2', 'Free'); S().useProfile(EX, { profileId: 'm1' });
  show(EX);
  fireEvent.press(screen.getByLabelText(/110 kg × 10, 2 sets, No machine/));
  expect(on()).toEqual(['a', 'b']);
  fireEvent.press(screen.getByLabelText('Use Free'));
  expect(on()).toEqual([]);
  expect(screen.getByLabelText(/110 kg × 10, 2 sets, Assisted\. Tap to put it on this machine/)).toBeTruthy();
  fireEvent.press(screen.getByLabelText('Use Assisted'));
  expect(on()).toEqual(['a', 'b']);
});

test('taken off again, a day goes back to where it was; all of them go at once', () => {
  machine('old', 'Old press'); machine('new', 'New press'); S().useProfile(EX, { profileId: 'new' });
  show(EX);
  fireEvent.press(screen.getByLabelText(/120 kg × 10, 1 set, Old press/));
  expect(on()).toEqual(['c']);
  fireEvent.press(screen.getByLabelText(/120 kg × 10, 1 set, New press\. On this machine/));
  expect(S().sessions[1].sets[0].profileId).toBe('old');
  fireEvent.press(screen.getByLabelText('All 2'));
  expect(on()).toEqual(['a', 'b', 'c']);
  expect(S().sessions.flatMap((x) => x.sets).map((x) => x.loadKg)).toEqual([100, 110, 120]); // only the machine changes
});

test('only the machines of this exercise are shown', () => {
  machine('mine', 'Press');
  S().saveProfile({ id: 'other', name: 'Pushdown', exercises: ['cable-pushdown'], kind: 'stack', weights: { from: 5, to: 50, step: 5 }, createdAt: '2030-01-01' });
  show(EX);
  expect(screen.getByLabelText('Use Press')).toBeTruthy();
  expect(screen.queryByText(/Pushdown|Other machines/)).toBeNull();
});

test('the first machine of an exercise takes the days on no machine, and goes straight back to the workout', () => {
  show(EX);
  fireEvent.press(screen.getByText('New machine'));
  expect(screen.getByLabelText(/110 kg × 10, 2 sets, No machine\. On this machine/)).toBeTruthy();
  fireEvent.press(screen.getByLabelText('Save'));
  expect(on()).toEqual(['a', 'b']);
  expect(mockBack).toHaveBeenCalled();
});

test('a new machine for an exercise that already uses one: it is the one used, with only the days ticked', () => {
  machine('old', 'Old press'); S().useProfile(EX, { profileId: 'old' });
  show(EX);
  fireEvent.press(screen.getByText('New machine'));
  fireEvent.press(screen.getByLabelText(/120 kg × 10, 1 set, Old press/));
  fireEvent.press(screen.getByLabelText('Save'));
  expect(S().profileUse[EX].profileId).not.toBe('old');
  expect(on()).toEqual(['c']);
});

test('a deleted machine leaves its sets on no machine, still counted', () => {
  machine('old', 'Old press'); S().useProfile(EX, { profileId: 'old' });
  S().deleteProfile('old');
  expect(on()).toEqual(['a', 'b', 'c']);
});

test('made from the machines page, a machine given an exercise takes its days too', () => {
  show();
  fireEvent.press(screen.getByText('New machine'));
  fireEvent.changeText(screen.getByLabelText('Name'), 'Press by the window');
  fireEvent.changeText(screen.getByLabelText('Find the exercise'), 'Leg Press');
  fireEvent.press(screen.getByLabelText('Add Leg Press'));
  fireEvent.press(screen.getByLabelText('Save'));
  expect(on()).toEqual(['a', 'b']);
});
