/// <reference types="jest" />
// A live session pulled down is put away. A small pull changes nothing, and it goes only once.
import { act, render } from '@testing-library/react-native';
import { Text } from 'react-native';
import { State } from 'react-native-gesture-handler';
import { fireGestureHandler, getByGestureTestId } from 'react-native-gesture-handler/jest-utils';

import { Pull, Tuck } from '../src/components/Tuck';
import { leave } from '../src/nav';

jest.mock('react-native-reanimated', () => ({ ...require('react-native-reanimated/mock'), cubicBezier: () => 'ease', useReducedMotion: () => true }));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn(), back: jest.fn() }), usePathname: () => '/workout', useIsFocused: () => true }));

const pull = (translationY: number, velocityY: number) => act(async () => {
  fireGestureHandler(getByGestureTestId('tuck-pull'), [{ state: State.BEGAN, translationY: 0 }, { state: State.ACTIVE, translationY: 18 }, { translationY, velocityY }, { state: State.END, translationY, velocityY }]);
  // What the UI thread asks of the app comes a moment later.
  await new Promise((done) => { queueMicrotask(() => done(null)); });
});

test('pulled down far enough it is put away, once', async () => {
  const away = jest.fn();
  render(<Tuck onAway={away}><Pull><Text>Set 1</Text></Pull></Tuck>);
  await pull(60, 100);
  expect(away).not.toHaveBeenCalled();
  await pull(180, 200);
  expect(away).toHaveBeenCalledTimes(1);
  await pull(180, 200);
  expect(away).toHaveBeenCalledTimes(1);
});

test('a flick is enough', async () => {
  const away = jest.fn();
  render(<Tuck onAway={away}><Pull><Text>Set 1</Text></Pull></Tuck>);
  await pull(50, 1200);
  expect(away).toHaveBeenCalledTimes(1);
});

test('while what is in it scrolls, it is not pulled', () => {
  render(<Tuck onAway={jest.fn()}><Pull off><Text>The back of the card</Text></Pull></Tuck>);
  expect((getByGestureTestId('tuck-pull') as { config: { enabled?: boolean } }).config.enabled).toBe(false);
});

test('a session opened with nothing under it closes to Today', () => {
  const router = { canGoBack: () => false, back: jest.fn(), replace: jest.fn() };
  leave(router);
  expect(router.replace).toHaveBeenCalledWith('/today');
  leave({ ...router, canGoBack: () => true });
  expect(router.back).toHaveBeenCalledTimes(1);
});
