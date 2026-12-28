import { proverbAt, PROVERBS } from '../src/domain/proverbs';
import { proverbLine } from '../src/domain/yond';
import { useStore } from '../src/store';

const N = PROVERBS.length;
test('one rest after the other he says them all before one comes back, and never two on the same subject in a row', () => {
  const said = Array.from({ length: N * 2 }, (_, i) => proverbAt(i + 1));
  for (const from of [0, 1, N - 1, N]) expect(new Set(said.slice(from, from + N).map((p) => p.text)).size).toBe(N);
  for (let i = 1; i < said.length; i++) expect(said[i].about).not.toBe(said[i - 1].about);
});
test('there are enough of them for a month and more with one in every rest, and each fits beside him', () => {
  expect(new Set(PROVERBS.map((p) => p.text)).size).toBe(N);
  expect(N).toBeGreaterThanOrEqual(600);
  for (const p of PROVERBS) { expect(p.text.length).toBeLessThanOrEqual(104); expect(p.text).not.toMatch(/["']|—/); expect(proverbLine(p).title).toBeTruthy(); }
});
test('every rest that starts brings the next one; 15 seconds more is the same rest, and the pauses inside a set keep the last one', () => {
  const s = useStore.getState(), rests = () => useStore.getState().yond?.rests ?? 0, before = rests();
  s.startRest(60, null, null); s.addRest(15); s.pauseRest(); s.resumeRest(); s.stopRest();
  expect(rests()).toBe(before + 1);
  s.startRest(60, null, null); s.stopRest();
  expect(rests()).toBe(before + 2);
  for (let i = 0; i < 3; i++) { s.startRest(15, null, null, true); s.stopRest(); }
  expect(rests()).toBe(before + 2);
});
