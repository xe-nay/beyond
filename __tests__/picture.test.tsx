/// <reference types="jest" />
// The deck's pictures: loaded once however many cards show them, tried again, and let go when nobody has them.
import { hold, shown } from '../src/components/deck/Picture';

const mockLoad = jest.fn();
jest.mock('expo-image', () => ({ Image: { loadAsync: (src: number) => mockLoad(src) } }));

const settle = async () => { for (let i = 0; i < 6; i++) await Promise.resolve(); };
beforeEach(() => { jest.useFakeTimers(); mockLoad.mockReset(); });
afterEach(() => { jest.runOnlyPendingTimers(); jest.useRealTimers(); });

test('two cards share one picture, and the next card has it at once', async () => {
  const image = { release: jest.fn() }, a = jest.fn(), b = jest.fn(); mockLoad.mockResolvedValue(image);
  const offA = hold(1, a), offB = hold(1, b);
  expect(shown(1)).toBeNull();
  await settle();
  expect([mockLoad.mock.calls.length, a.mock.calls.length, b.mock.calls.length]).toEqual([1, 1, 1]);
  expect(shown(1)).toBe(image);
  offA(); offB();
  jest.advanceTimersByTime(10_000);
  const offC = hold(1, a);
  expect(shown(1)).toBe(image);
  jest.advanceTimersByTime(60_000);
  expect(image.release).not.toHaveBeenCalled();
  offC();
  jest.advanceTimersByTime(60_000);
  expect(image.release).toHaveBeenCalledTimes(1);
  expect(shown(1)).toBeNull();
});

test('a picture that fails is tried once more, then its file is given to the view', async () => {
  const image = { release: jest.fn() }; mockLoad.mockRejectedValueOnce(new Error('lost')).mockResolvedValueOnce(image);
  hold(2, jest.fn()); await settle();
  expect(shown(2)).toBe(image);
  mockLoad.mockRejectedValue(new Error('gone'));
  hold(3, jest.fn()); await settle();
  expect(shown(3)).toBe(3);
});

test('a card left before its picture came keeps nothing', async () => {
  const image = { release: jest.fn() }; let come = (_: unknown) => {}; mockLoad.mockReturnValue(new Promise((r) => { come = r; }));
  hold(4, jest.fn())();
  jest.advanceTimersByTime(60_000);
  come(image); await settle();
  expect(image.release).toHaveBeenCalledTimes(1);
  expect(shown(4)).toBeNull();
});

test('a picture about to go stays for the card that has just drawn it', async () => {
  const image = { release: jest.fn() }; mockLoad.mockResolvedValue(image);
  const off = hold(9, jest.fn());
  await settle();
  off();
  jest.advanceTimersByTime(29_999);
  expect(shown(9)).toBe(image); // drawn, not held yet
  jest.advanceTimersByTime(5);
  const again = hold(9, jest.fn());
  jest.advanceTimersByTime(60_000);
  expect(image.release).not.toHaveBeenCalled();
  again();
});
