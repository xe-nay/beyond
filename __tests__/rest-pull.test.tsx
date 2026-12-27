/// <reference types="jest" />
// The rest pulled down: the workout is open again and the rest runs on. A small pull changes nothing.
import { act, render } from '@testing-library/react-native';
import { State } from 'react-native-gesture-handler';
import { fireGestureHandler, getByGestureTestId } from 'react-native-gesture-handler/jest-utils';

import { RestLevel } from '../src/components/deck/RestLevel';
import { useStore } from '../src/store';

jest.mock('react-native-reanimated', () => ({ ...require('react-native-reanimated/mock'), cubicBezier: () => 'ease', useReducedMotion: () => true }));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);

const pull = (translationY: number, velocityY: number) => act(async () => {
  fireGestureHandler(getByGestureTestId('rest-pull'), [{ state: State.BEGAN, translationY: 0 }, { state: State.ACTIVE, translationY: 15 }, { translationY, velocityY }, { state: State.END, translationY, velocityY }]);
  // What the UI thread asks of the app comes a moment later.
  await new Promise((done) => { queueMicrotask(() => done(null)); });
});
const left = () => (useStore.getState().rest.endsAt! - Date.now()) / 1000;

test('pulled down, the rest is put aside and goes on', async () => {
  const fold = jest.fn();
  act(() => { useStore.getState().startRest(90, 'bench-press', null); });
  render(<RestLevel name="Bench Press" next={null} folded={false} onHurt={() => {}} onFold={fold} />);
  await pull(60, 100);
  expect(fold).not.toHaveBeenCalled();
  await pull(180, 200);
  expect(fold).toHaveBeenCalledTimes(1);
  await pull(50, 1200);
  expect(fold).toHaveBeenCalledTimes(2);
  expect(left()).toBeGreaterThan(85);
});
