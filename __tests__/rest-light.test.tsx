/// <reference types="jest" />
// The light of the rest: its gradients are painted by the phone's processor, a whole screen at a time, so not one of them may
// change while the rest runs, and the clock is drawn once a second. (Both made the rest stutter each time its colour moved.)
import { act, render } from '@testing-library/react-native';

import { RestLevel } from '../src/components/deck/RestLevel';
import { useStore } from '../src/store';

const mockPainted: string[] = [];
let mockDrawn = 0;
jest.mock('expo-linear-gradient', () => ({ LinearGradient: (p: { colors: string[] }) => { mockPainted.push(p.colors.join()); return null; } }));
jest.mock('../src/components/YondHead', () => ({ YondMark: () => null, YondHead: () => null }));
jest.mock('react-native-reanimated', () => ({ ...require('react-native-reanimated/mock'), cubicBezier: () => 'ease', useReducedMotion: () => true }));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
function Drawn() { mockDrawn++; return null; }

test('from the first second to the last its gradients keep their colours, and it is drawn once a second', () => {
  jest.useFakeTimers({ now: new Date('2030-01-01T10:00:00Z') });
  render(<RestLevel name="Bench Press" next={null} folded={false} onFold={() => {}} onHurt={() => {}} />);
  act(() => useStore.getState().startRest(60, null, null));
  const first = new Set(mockPainted);
  expect(first.size).toBe(3);
  for (let i = 0; i < 590; i++) act(() => { jest.advanceTimersByTime(100); });
  expect(new Set(mockPainted)).toEqual(first);
  act(() => useStore.getState().stopRest());
  jest.useRealTimers();
});
test('nothing is drawn between two seconds', () => {
  jest.useFakeTimers({ now: new Date('2030-01-01T10:00:00Z') });
  const { useRestClock } = require('../src/components/deck/restClock');
  function Clock() { useRestClock(); return <Drawn />; }
  render(<Clock />);
  act(() => useStore.getState().startRest(60, null, null));
  const before = mockDrawn;
  for (let i = 0; i < 100; i++) act(() => { jest.advanceTimersByTime(100); });
  expect(mockDrawn - before).toBeLessThanOrEqual(11);
  act(() => useStore.getState().stopRest());
  jest.useRealTimers();
});
