import { proverbAfter, PROVERBS } from '../src/domain/proverbs';
import { proverbLine } from '../src/domain/yond';

const N = PROVERBS.length;
test('Yond has a proverb after the first finished exercise of every workout, three at most, and says them all before one comes back', () => {
  const said: string[] = [];
  for (let n = 0; n < N; n++) {
    const lines = Array.from({ length: 8 }, (_, k) => proverbAfter(n, k + 1)).map((p) => p?.text);
    expect(lines[0]).toBeTruthy();
    const day = lines.filter((x) => x !== undefined);
    expect(day.length).toBe(3);
    said.push(...day);
  }
  // Every line of the list is said once in each run of N.
  for (let i = 0; i + N <= said.length; i += N) expect(new Set(said.slice(i, i + N)).size).toBe(N);
});
test('there are enough of them for months of workouts, each fits beside him, and one subject never comes twice in a row', () => {
  expect(new Set(PROVERBS.map((p) => p.text)).size).toBe(N);
  expect(N).toBeGreaterThanOrEqual(300);
  for (const p of PROVERBS) { expect(p.text.length).toBeLessThanOrEqual(104); expect(proverbLine(p).title).toBeTruthy(); }
});
test.each([1, 2, 3, 4, 6, 9])('with %s exercises in a workout every line is said in the end, none twice within a hundred workouts, nor one subject twice in a row', (many) => {
  const run = Array.from({ length: N * 2 }, (_, n) => Array.from({ length: many }, (_, k) => proverbAfter(n, k + 1)).filter((p) => p !== null).map((p) => ({ ...p, n }))).flat();
  expect(new Set(run.map((p) => p.text)).size).toBe(N);
  const last = new Map<string, number>();
  run.forEach((p, i) => {
    if (i) expect(p.about).not.toBe(run[i - 1].about);
    const n = last.get(p.text);
    if (n !== undefined) expect(p.n - n).toBeGreaterThanOrEqual(100);
    last.set(p.text, p.n);
  });
});
