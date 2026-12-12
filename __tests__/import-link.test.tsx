/// <reference types="jest" />
// A plan shared to Beyond while the import screen is already open is read too (it used to keep showing the
// previous link's result: found by the simulator walkthrough of 11 December 2026).
import { render, screen } from '@testing-library/react-native';

import ImportScreen from '../app/import';
import '../src/domain/planV2';

let mockParams: Record<string, string> = {};
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('react-native-reanimated', () => ({ ...require('react-native-reanimated/mock'), cubicBezier: () => 'ease', useReducedMotion: () => true }));
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), back: jest.fn(), replace: jest.fn(), canGoBack: () => true }),
  useLocalSearchParams: () => mockParams,
  Stack: { Screen: () => null },
}));

const plan = (name: string, rir: number) => JSON.stringify({ format: 'beyond-training', version: 2, id: 'check', revision: 1, entries: [{ id: 'mon', date: '2030-01-07', type: 'strength', exercises: [{ id: 'raise', name, workingSets: [{ id: 's1', type: 'working', load: { mode: 'auto' }, minReps: 12, maxReps: 15, rir, restSeconds: 90 }] }] }] });

test('a second link while the screen is open replaces the first result', () => {
  mockParams = { text: '{"format"' };
  const view = render(<ImportScreen />);
  expect(screen.getAllByText(/not valid JSON/).length).toBeGreaterThan(0);
  // "Side Raises" is not a catalog name or alias: refused with a suggestion; RIR 7 is out of range.
  mockParams = { text: plan('Side Raises', 7) };
  view.rerender(<ImportScreen />);
  expect(screen.queryAllByText(/not valid JSON/).length).toBe(0);
  expect(screen.getAllByText(/Use "Side Lateral Raise" if that is the exercise/).length).toBeGreaterThan(0);
  expect(screen.getAllByText(/rir: expected a whole number 0–5, got 7/).length).toBeGreaterThan(0);
});
