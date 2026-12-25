/// <reference types="jest" />
// What the app opens with: once a start, never in the way of a workout or behind a picture that does not come, and its
// sound leaves other apps' music and a phone on silent alone.
import { act, fireEvent, render } from '@testing-library/react-native';
import { setAudioModeAsync, createAudioPlayer } from 'expo-audio';
import * as React from 'react';
import { AppState } from 'react-native';

import type { Opening as OpeningType } from '../src/components/Opening';
import { playOpening } from '../src/sound';
import { useStore } from '../src/store';

const mockHeld = { ready: true };
let mockReduced = false;
const mockPlay = jest.fn();
jest.mock('react-native-reanimated', () => ({ ...require('react-native-reanimated/mock'), useReducedMotion: () => mockReduced }));
jest.mock('../src/components/deck/Picture', () => ({ Picture: () => null, hold: () => () => {}, shown: () => (mockHeld.ready ? 1 : null) }));

/** The opening as it is when the app has just started. */
const fresh = () => {
  let Opening!: typeof OpeningType;
  jest.isolateModules(() => {
    jest.doMock('react', () => React); // the one the test draws with
    jest.doMock('../src/store', () => ({ useStore }));
    jest.doMock('../src/sound', () => ({ buzz: jest.fn(), playOpening: (heard: (seconds: number) => void) => { mockPlay(heard); return () => {}; } })); // not heard: it stays at its first moment
    Opening = require('../src/components/Opening').Opening;
  });
  return Opening;
};
const timer = useStore.getState().timer;
beforeEach(() => { jest.useFakeTimers(); mockHeld.ready = true; mockReduced = false; useStore.setState({ activeSession: null, cardioRun: null, timer }); });
afterEach(() => { jest.runOnlyPendingTimers(); jest.useRealTimers(); jest.clearAllMocks(); });

test('it plays when the app starts, a tap ends it, and it does not come again', () => {
  const Opening = fresh(), ui = render(<Opening />);
  expect(ui.getByTestId('opening')).toBeTruthy();
  fireEvent.press(ui.getByLabelText('Skip'));
  act(() => { jest.advanceTimersByTime(300); });
  expect(ui.queryByTestId('opening')).toBeNull();
  ui.unmount();
  expect(render(<Opening />).queryByTestId('opening')).toBeNull();
});

test('not during a workout or cardio, nor with Reduce Motion', () => {
  const there = () => { const Opening = fresh(); return render(<Opening />).queryByTestId('opening'); };
  expect(there()).toBeTruthy();
  useStore.setState({ activeSession: 's1' });
  expect(there()).toBeNull();
  useStore.setState({ activeSession: null, cardioRun: { id: 'c' } as never });
  expect(there()).toBeNull();
  useStore.setState({ cardioRun: null });
  mockReduced = true;
  expect(there()).toBeNull();
});

test('pictures that never come do not keep the app behind it', () => {
  mockHeld.ready = false;
  const Opening = fresh(), ui = render(<Opening />);
  act(() => { jest.advanceTimersByTime(2000); });
  expect(ui.getByTestId('opening')).toBeTruthy();
  act(() => { jest.advanceTimersByTime(600); });
  expect(ui.queryByTestId('opening')).toBeNull();
});

test('once it has played it leaves the app free, without a tap', () => {
  const Opening = fresh(), ui = render(<Opening />);
  expect(mockPlay).toHaveBeenCalledTimes(1);
  act(() => { mockPlay.mock.calls[0][0](0); jest.advanceTimersByTime(4000); });
  expect(ui.queryByTestId('opening')).toBeNull();
});

test('started behind other apps, it waits to be looked at', () => {
  const was = AppState.currentState, gone = jest.fn(), listen = jest.spyOn(AppState, 'addEventListener').mockReturnValue({ remove: gone } as never);
  AppState.currentState = 'background';
  try {
    const Opening = fresh(), ui = render(<Opening />);
    act(() => { jest.advanceTimersByTime(5000); });
    expect([mockPlay.mock.calls.length, !!ui.queryByTestId('opening')]).toEqual([0, true]);
    act(() => { listen.mock.calls[0][1]('active'); });
    expect([mockPlay.mock.calls.length, gone.mock.calls.length]).toEqual([1, 1]);
  } finally { AppState.currentState = was; listen.mockRestore(); }
});

/** The player made for the sound, and what it tells its listeners. */
const player = () => {
  const p = { play: jest.fn(), pause: jest.fn(), remove: jest.fn(), volume: 1, tell: (_: object) => {}, addListener: jest.fn((_: string, f: (st: object) => void) => { p.tell = f; return { remove: () => { p.tell = () => {}; } }; }) };
  (createAudioPlayer as jest.Mock).mockReturnValueOnce(p);
  return p;
};
const settle = async () => { for (let i = 0; i < 6; i++) await Promise.resolve(); };
const modes = () => (setAudioModeAsync as jest.Mock).mock.calls.map((c) => [c[0].playsInSilentMode, c[0].interruptionMode]);

test('the picture starts with the sound, from where the sound is', async () => {
  const p = player(), heard = jest.fn(), stop = playOpening(heard);
  await settle();
  expect(modes()).toEqual([[false, 'mixWithOthers']]); // silent on silent, and other apps' music as it was
  expect([p.play.mock.calls.length, p.volume]).toEqual([1, timer.volume]);
  p.tell({ playing: false, currentTime: 0 });
  expect(heard).not.toHaveBeenCalled();
  p.tell({ playing: true, currentTime: 0.05 }); p.tell({ playing: true, currentTime: 0.1 });
  expect(heard.mock.calls).toEqual([[0.05]]);
  stop(); stop();
  expect([p.pause.mock.calls.length, p.remove.mock.calls.length]).toEqual([1, 1]);
  expect(modes()[1]).toEqual([true, 'duckOthers']); // the timer's beeps are heard again on silent
});

test('a sound that is late is left out, and the opening goes on', async () => {
  const p = player(), heard = jest.fn();
  playOpening(heard);
  await settle();
  jest.advanceTimersByTime(1000);
  expect(heard.mock.calls).toEqual([[0]]);
  expect(p.remove).toHaveBeenCalledTimes(1);
  p.tell({ playing: true, currentTime: 0.9 });
  expect(heard).toHaveBeenCalledTimes(1);
});

test('with sounds off there is none, and one stopped before it began never begins', async () => {
  const heard = jest.fn();
  useStore.setState({ timer: { ...timer, sound: false } });
  playOpening(heard);
  jest.advanceTimersByTime(1); await settle();
  expect([heard.mock.calls, (createAudioPlayer as jest.Mock).mock.calls.length]).toEqual([[[0]], 0]);
  useStore.setState({ timer });
  playOpening(heard)();
  await settle(); jest.advanceTimersByTime(2000);
  expect([heard.mock.calls.length, (createAudioPlayer as jest.Mock).mock.calls.length]).toEqual([1, 0]);
});
