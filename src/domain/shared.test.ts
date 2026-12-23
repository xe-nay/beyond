// The small rules several screens share, each with one owner: dates, typed text, supplements running low.
// Checked in a zone with a daylight-saving change (Europe moves clocks on 2030-03-31).
process.env.TZ = 'Europe/Paris';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addDays, dayOf, daysBetween, mondayOf, weekdayOf } from './dates.ts';
import { runningLow } from './supplements.ts';
import { plain, wordsOf } from './text.ts';
import type { Supplement } from './types.ts';

test('days between dates are whole, forward and back, across a clock change and a leap day', () => {
  assert.equal(daysBetween('2030-03-30', '2030-04-01'), 2);
  assert.equal(daysBetween('2030-04-01', '2030-03-30'), -2);
  assert.equal(daysBetween('2028-02-28', '2028-03-01'), 2);
  for (const n of [-400, -1, 0, 1, 7, 400]) assert.equal(daysBetween('2030-03-31', addDays('2030-03-31', n)), n);
});

test('the calendar day of a moment is the local one, just after and just before midnight', () => {
  assert.equal(dayOf(new Date(2030, 2, 31, 0, 1)), '2030-03-31');
  assert.equal(dayOf(new Date(2030, 2, 31, 23, 59)), '2030-03-31');
});

test('weeks start on Monday', () => {
  assert.equal(weekdayOf('2030-04-01'), 0);
  assert.equal(weekdayOf('2030-03-31'), 6);
  assert.equal(mondayOf('2030-03-31'), '2030-03-25');
  assert.equal(mondayOf('2030-04-01'), '2030-04-01');
});

test('search reads accents as plain letters and other signs as spaces', () => {
  assert.equal(plain('Crème brûlée'), 'creme brulee');
  assert.deepEqual(wordsOf('  Jalapeño, dried (10 g) '), ['jalapeno', 'dried', '10', 'g']);
});

test('a supplement runs low with three daily doses left, never while paused or without a pack', () => {
  const x = (left: number | null, paused = false) => ({ id: 'x', name: 'X', paused, dose: 1, unit: 'capsule', ...(left === null ? {} : { stock: { left, unit: 'capsule', total: 60, at: '2030-01-01T00:00:00Z' } }) }) as unknown as Supplement;
  assert.equal(runningLow(x(3), []), true);
  assert.equal(runningLow(x(4), []), false);
  assert.equal(runningLow(x(1, true), []), false);
  assert.equal(runningLow(x(null), []), false);
});
