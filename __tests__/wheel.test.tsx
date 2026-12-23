// A wheel spun fast (up to 1.0.82 it lagged on an iPhone: the weight changed on the way, and each change put the
// wheel back where it had been told of, so it could also stop between two numbers).
import { act, render, screen } from '@testing-library/react-native';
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
const onPick = jest.fn();
const items = Array.from({ length: 100 }, (_, i) => String(i * 2.5));
const at = (index: number, of = 'set 1') => <Wheel label="Weight" heading="kg" items={items} index={index} tint="#40E0F0" height={150} onPick={onPick} onHold={() => {}} of={of} />;
let view: Awaited<ReturnType<typeof render>>;
beforeEach(async () => { jest.useFakeTimers(); onPick.mockClear(); view = await render(at(0)); });
afterEach(() => jest.useRealTimers());

const wheel = () => screen.UNSAFE_getByType(ScrollView);
const to = (y: number) => act(async () => { wheel().props.onScroll({ nativeEvent: { contentOffset: { y } } }); jest.advanceTimersByTime(10); });
const hold = () => act(async () => { wheel().props.onScrollBeginDrag(); });
const letGo = (rolls: boolean) => act(async () => { wheel().props.onScrollEndDrag({ nativeEvent: {} }); if (rolls) wheel().props.onMomentumScrollBegin({ nativeEvent: {} }); });
const stopped = (y: number) => act(async () => { wheel().props.onMomentumScrollEnd({ nativeEvent: { contentOffset: { y } } }); });
const wait = (ms: number) => act(async () => { jest.advanceTimersByTime(ms); });

test('nothing is told while it rolls; the value it stops on is, once', async () => {
  await hold();
  for (let i = 1; i <= 20; i++) await to(i * STEP);
  await letGo(true);
  for (let i = 21; i <= 60; i++) await to(i * STEP);
  expect(onPick).not.toHaveBeenCalled();
  await stopped(60 * STEP);
  expect(onPick.mock.calls).toEqual([[60]]);
  await wait(3000);
  expect(onPick).toHaveBeenCalledTimes(1);
  expect(screen.getByText('150')).toBeTruthy();
});

test('the place given to iOS never changes, whatever the weight becomes: a change moves the wheel mid-roll', async () => {
  const first = wheel().props.contentOffset;
  await view.rerender(at(12));
  expect(wheel().props.contentOffset).toBe(first);
});

test('stopped between two numbers, it goes to the nearest and tells that one', async () => {
  const scrollTo = wheel().instance.scrollTo as jest.Mock;
  scrollTo.mockClear();
  await hold(); await to(30 * STEP); await letGo(true); await to(41 * STEP);
  await stopped(41.4 * STEP);
  expect(scrollTo).toHaveBeenCalledWith(expect.objectContaining({ y: 41 * STEP }));
  expect(onPick.mock.calls).toEqual([[41]]);
});

test('caught without a word from iOS, it still ends the turn', async () => {
  await hold(); await to(3 * STEP); await letGo(false); await wait(400);
  expect(onPick.mock.calls).toEqual([[3]]);
  await hold(); await to(8 * STEP); await letGo(true); await to(9 * STEP); await wait(1200);
  expect(onPick.mock.calls).toEqual([[3], [9]]);
});

test('a button pressed while it rolls stops it on the value it shows', async () => {
  await hold(); await to(3 * STEP); await letGo(true); await to(7 * STEP);
  await act(async () => { stopWheels(); });
  expect(onPick.mock.calls).toEqual([[7]]);
  await stopped(7 * STEP); await wait(2000);
  expect(onPick).toHaveBeenCalledTimes(1);
});

test('another set opened under a finger: let go, the wheel goes to that set’s value, and tells nothing', async () => {
  const scrollTo = wheel().instance.scrollTo as jest.Mock;
  await hold(); await to(7 * STEP);
  await view.rerender(at(4, 'set 2'));
  scrollTo.mockClear();
  await letGo(false); await wait(400);
  expect(scrollTo).toHaveBeenLastCalledWith(expect.objectContaining({ y: 4 * STEP }));
  expect(onPick).not.toHaveBeenCalled();
});

test('another set opened while it rolls: its value is not given to that one', async () => {
  await hold(); await to(3 * STEP); await letGo(true); await to(7 * STEP);
  await view.rerender(at(0, 'set 2'));
  await stopped(7 * STEP); await wait(2000);
  expect(onPick).not.toHaveBeenCalled();
});
