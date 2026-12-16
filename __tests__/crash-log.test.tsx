/// <reference types="jest" />
// An error on a screen shows its message with Try again instead of closing the app, and is kept; an
// error that closed the app is shown once on the next start.
import { fireEvent, render, screen } from '@testing-library/react-native';

const files: Record<string, unknown> = {};
jest.mock('../src/storage', () => ({ loadJson: (n: string) => files[n] ?? null, saveJson: (n: string, v: unknown) => { files[n] = JSON.parse(JSON.stringify(v)); } }));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('expo-router', () => ({ useRouter: () => ({ back: jest.fn(), replace: jest.fn(), canGoBack: () => true }) }));

import { ErrorScreen } from '../src/components/ErrorScreen';
import { recordError, takeFatal } from '../src/crashLog';

test('a screen error shows its message, offers Try again, and is kept', () => {
  const retry = jest.fn();
  render(<ErrorScreen error={new Error('Cannot read property sets of undefined')} retry={retry} />);
  expect(screen.getAllByText('Cannot read property sets of undefined').length).toBe(1);
  fireEvent.press(screen.getAllByText('Try again')[0]);
  expect(retry).toHaveBeenCalled();
  expect((files['last-screen-error.json'] as { where: string; message: string }).message).toBe('Cannot read property sets of undefined');
  // A screen error is not reported again as a crash on the next start.
  expect(takeFatal()).toBeNull();
});

test('an error that closed the app is shown once on the next start', () => {
  recordError(new TypeError('x is undefined'), 'fatal');
  expect(takeFatal()?.message).toBe('x is undefined');
  expect(takeFatal()).toBeNull();
});
