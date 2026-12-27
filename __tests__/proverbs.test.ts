import { proverbAfter, PROVERBS } from '../src/domain/proverbs';

test('Yond has a proverb after the first finished exercise of every workout, three at most, and says them all before one comes back', () => {
  const said: string[] = [];
  for (let n = 0; n < 60; n++) {
    const lines = Array.from({ length: 8 }, (_, k) => proverbAfter(n, k + 1)).map((p) => p?.text);
    expect(lines[0]).toBeTruthy();
    const day = lines.filter((x) => x !== undefined);
    expect(day.length).toBe(3);
    said.push(...day);
  }
  for (let i = 0; i + 48 <= said.length; i++) expect(new Set(said.slice(i, i + 48)).size).toBe(48);
  expect(new Set(PROVERBS.map((p) => p.text)).size).toBe(48);
});
