// A wheel spun fast (1.0.81 lagged for seconds: every value passed was handed on and the screen drawn for it).
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { ScrollView } from 'react-native';

import { stopWheels, Wheel } from '../src/components/deck/Wheel';

jest.mock('react-native-reanimated', () => {
  const { useRef } = require('react');
  const useSharedValue = (first: unknown) => {
    const ref = useRef(null);
    ref.current ??= { value: first, get() { return this.value; }, set(v: unknown) { this.value = v; } };
    return ref.current;
  };
  return {
    ...require('react-native-reanimated/mock'), cubicBezier: () => 'ease', useReducedMotion: () => true, useSharedValue,
    useAnimatedScrollHandler: (on: (e: unknown) => void) => (e: { nativeEvent: unknown }) => on(e.nativeEvent),
  };
});

const STEP = 36;
const onTurn = jest.fn(), onPick = jest.fn();
const items = Array.from({ length: 100 }, (_, i) => String(i * 2.5));
beforeEach(async () => {
  jest.useFakeTimers();
  onTurn.mockClear(); onPick.mockClear();
  await render(<Wheel label="Weight" heading="kg" items={items} index={0} tint="#40E0F0" height={150} onTurn={onTurn} onPick={onPick} onHold={() => {}} of="set 1" />);
});
afterEach(() => jest.useRealTimers());

const wheel = () => screen.UNSAFE_getByType(ScrollView);
/** A finger turns it from value to value, `ms` apart. */
const spin = async (from: number, to: number, ms: number) => {
  await act(async () => { wheel().props.onScrollBeginDrag(); });
  for (let i = from + 1; i <= to; i++) await act(async () => { wheel().props.onScroll({ nativeEvent: { contentOffset: { y: i * STEP } } }); jest.advanceTimersByTime(ms); });
};

test('spun fast it hands on a few values, not each one, and stops on the last', async () => {
  await spin(0, 60, 10);
  expect(onTurn.mock.calls.length).toBeGreaterThan(1);
  expect(onTurn.mock.calls.length).toBeLessThan(8);
  expect(onTurn.mock.calls.slice(1).every(([, fast]) => fast)).toBe(true);
  await act(async () => { wheel().props.onMomentumScrollEnd(); jest.advanceTimersByTime(1000); });
  expect(onPick.mock.calls).toEqual([[60]]);
  // Nothing still waiting is handed on after the stop.
  const n = onTurn.mock.calls.length;
  await act(async () => { jest.advanceTimersByTime(1000); });
  expect(onTurn).toHaveBeenCalledTimes(n);
  expect(screen.getByText('150')).toBeTruthy();
});

test('turned a value at a time, each one is handed on', async () => {
  await spin(0, 5, 300);
  expect(onTurn.mock.calls).toEqual([[1, false], [2, false], [3, false], [4, false], [5, false]]);
});

test('a button pressed while it still rolls stops it on the value it shows', async () => {
  await spin(0, 3, 10);
  await act(async () => { wheel().props.onScrollEndDrag({ nativeEvent: { velocity: { y: 2 } } }); wheel().props.onMomentumScrollBegin(); });
  await act(async () => { wheel().props.onScroll({ nativeEvent: { contentOffset: { y: 7 * STEP } } }); jest.advanceTimersByTime(20); });
  await act(async () => { stopWheels(); });
  expect(onPick.mock.calls).toEqual([[7]]);
  await act(async () => { wheel().props.onScroll({ nativeEvent: { contentOffset: { y: 8 * STEP } } }); wheel().props.onMomentumScrollEnd(); jest.advanceTimersByTime(1000); });
  expect(onPick).toHaveBeenCalledTimes(1);
});

test('let go moving but already on its stop, it still ends the turn', async () => {
  await spin(0, 3, 10);
  await act(async () => { wheel().props.onScrollEndDrag({ nativeEvent: { velocity: { y: 0.3 } } }); jest.advanceTimersByTime(400); });
  expect(onPick.mock.calls).toEqual([[3]]);
});
