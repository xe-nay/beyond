/// <reference types="jest" />
// A machine made for an exercise that already has sets: they are given to it as it is made, or later, and back.
import { fireEvent, render, screen } from '@testing-library/react-native';

import { setsByMachine } from '../src/domain/calc';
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

test('sets by machine: how many, the best and the last, the latest machine first', () => {
  expect(setsByMachine(S().sessions, EX).map((g) => [g.profileId, g.count, g.best.loadKg, g.last])).toEqual([['old', 1, 120, '2030-01-05'], [undefined, 2, 110, '2030-01-01']]);
});

test('the best set counts the body weight moved', () => {
  const x = [{ ...set('x', 20), bodyKg: 60 }, { ...set('y', 10), bodyKg: 80 }];
  expect(setsByMachine([day('2030-01-01', x)], EX)[0].best.id).toBe('y');
});

test('a warm-up is the best set only while there is no other', () => {
  const heavy = { ...set('w', 130), warmup: true };
  for (const x of [[heavy, set('x', 60)], [set('x', 60), heavy]]) expect(setsByMachine([day('2030-01-01', x)], EX)[0]).toMatchObject({ count: 1, best: { id: 'x' } });
  expect(setsByMachine([day('2030-01-01', [heavy])], EX)[0]).toMatchObject({ count: 0, best: { id: 'w' } });
});

test('sets given to one machine are not offered as given to it once they went to another', () => {
  machine('m1', 'One'); machine('m2', 'Two'); S().useProfile(EX, { profileId: 'm1', includesEarlier: false });
  show(EX);
  fireEvent.press(screen.getByLabelText(/^A deleted machine, 1 set/));
  fireEvent.press(screen.getByLabelText('Use Two'));
  fireEvent.press(screen.getByLabelText(/^One, 1 set .* Tap to put them on this machine/));
  fireEvent.press(screen.getByLabelText('Use One'));
  expect(screen.queryByLabelText(/^A deleted machine/)).toBeNull();
  expect(S().sessions[1].sets[0].profileId).toBe('m2');
});

test('the first machine of an exercise takes the sets logged before it, and goes straight back to the workout', () => {
  show(EX);
  fireEvent.press(screen.getByText('New machine'));
  expect(screen.getByLabelText(/^No machine set, 2 sets · best 110 kg × 10 .* On this machine/)).toBeTruthy();
  fireEvent.press(screen.getByLabelText('Save'));
  expect(on()).toEqual(['a', 'b']);
  expect(mockBack).toHaveBeenCalled();
});

test('a new machine for an exercise that already uses one: it is the one used, with the old one\'s sets if ticked', () => {
  machine('old', 'Old press'); S().useProfile(EX, { profileId: 'old', includesEarlier: true });
  show(EX);
  fireEvent.press(screen.getByText('New machine'));
  fireEvent.press(screen.getByLabelText(/^Old press, 1 set .* Tap to put them on this machine/));
  fireEvent.press(screen.getByLabelText('Save'));
  expect(S().profileUse[EX].profileId).not.toBe('old');
  expect(on()).toEqual(['a', 'b', 'c']);
  expect(S().sessions.flatMap((x) => x.sets).map((x) => x.loadKg)).toEqual([100, 110, 120]); // only the machine changes
});

test('sets of a deleted machine can be given to the one in use, and taken back', () => {
  machine('new', 'New press'); S().useProfile(EX, { profileId: 'new', includesEarlier: false });
  show(EX);
  expect(on()).toEqual([]);
  fireEvent.press(screen.getByLabelText(/^A deleted machine, 1 set/));
  expect(on()).toEqual(['c']);
  fireEvent.press(screen.getByLabelText(/^A deleted machine, 1 set .* On this machine/));
  expect(on()).toEqual([]);
  expect(S().sessions[1].sets[0].profileId).toBe('old');
  fireEvent.press(screen.getByLabelText(/^No machine set/));
  expect(on()).toEqual(['a', 'b']);
});

test('made from the machines page, a machine given an exercise takes its sets too', () => {
  show();
  fireEvent.press(screen.getByText('New machine'));
  fireEvent.changeText(screen.getByLabelText('Name'), 'Press by the window');
  fireEvent.changeText(screen.getByLabelText('Add an exercise'), 'Leg Press');
  fireEvent.press(screen.getByLabelText('Add Leg Press'));
  fireEvent.press(screen.getByLabelText('Save'));
  expect(on()).toEqual(['a', 'b']);
});
