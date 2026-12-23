/// <reference types="jest" />
// The rest's countdown as the app runs it: asked for ahead of its first beep, for the exact end of the rest, and
// dropped when the rest is moved.
import { act, render } from '@testing-library/react-native';

import { RestEngine } from '../src/components/RestEngine';
import * as sound from '../src/sound';
import { useStore } from '../src/store';

jest.mock('../src/sound', () => ({ ...jest.requireActual('../src/sound'), countdownTo: jest.fn(), playCountdown: jest.fn(), stopCue: jest.fn(), awake: () => true }));
const to = sound.countdownTo as jest.Mock, stop = sound.stopCue as jest.Mock;
const pass = (ms: number) => act(() => { jest.advanceTimersByTime(ms); });

beforeEach(() => { jest.useFakeTimers({ now: new Date('2030-01-01T10:00:00Z') }); useStore.setState({ ready: true }); useStore.getState().setTimer({ countdown: 5, cue: 'beeps', sound: true }); });
afterEach(() => { act(() => useStore.getState().stopRest()); jest.useRealTimers(); });

test('asked for once, a second before the first beep, to end with the rest', () => {
  render(<RestEngine />);
  act(() => useStore.getState().startRest(60, null, null));
  const end = useStore.getState().rest.endsAt!;
  pass(53_900);
  expect(to).not.toHaveBeenCalled();
  pass(200);
  expect(to.mock.calls).toEqual([[end, 5, 'end']]);
  pass(5_000);
  expect(to).toHaveBeenCalledTimes(1);
  stop.mockClear();
  pass(1_000); // over: the closing tone rings on
  expect(useStore.getState().rest.endsAt).toBeNull();
  expect(stop).not.toHaveBeenCalled();
  expect(sound.playCountdown).not.toHaveBeenCalled();
});

test('15 seconds more during the countdown stops its beeps; a new one comes for the new end', () => {
  render(<RestEngine />);
  act(() => useStore.getState().startRest(10, null, null));
  pass(7_000);
  expect(to).toHaveBeenCalledTimes(1);
  stop.mockClear();
  act(() => useStore.getState().addRest(15));
  expect(stop).toHaveBeenCalledTimes(1);
  pass(1_000);
  expect(to).toHaveBeenCalledTimes(1);
  pass(12_000);
  expect(to.mock.calls.at(-1)).toEqual([useStore.getState().rest.endsAt, 5, 'end']);
});
