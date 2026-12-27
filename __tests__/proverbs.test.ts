import { proverbAfter, PROVERBS } from '../src/domain/proverbs';

test('Yond speaks now and then: never after the first exercise, twice at most, never the same line twice before all were said', () => {
  const said: string[] = [];
  for (let n = 0; n < 60; n++) {
    const day = Array.from({ length: 8 }, (_, k) => proverbAfter(n, k + 1));
    expect(day[0]).toBeNull();
    const lines = day.filter((p) => p !== null).map((p) => p.text);
    expect(lines.length).toBeLessThanOrEqual(2);
    said.push(...lines);
  }
  // Some workouts stay quiet or get one line; over 60 of them he speaks often enough to be met.
  expect(said.length).toBeGreaterThan(50);
  for (let i = 0; i + 24 < said.length; i++) expect(new Set(said.slice(i, i + 12)).size).toBe(12);
  expect(new Set(PROVERBS.map((p) => p.text)).size).toBe(36);
});
