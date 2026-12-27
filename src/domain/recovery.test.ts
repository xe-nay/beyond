// Recovery (final specification P4): acceptance REC-01 and REC-02. Times are checked in a zone that
// changes clocks (Europe moves forward on 2030-03-31 at 02:00).
process.env.TZ = 'Europe/Paris';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readiness, sleepOf, sleepSpan } from './readiness.ts';
import { fatigueReport } from './calc.ts';
import type { RecoveryCheck, Session } from './types.ts';

test('REC-01: sleep across midnight, and across a clock change, is the time actually slept', () => {
  assert.equal(sleepSpan('23:15', '07:00', '2030-03-10')!.minutes, 465);
  assert.equal(sleepSpan('00:30', '07:00', '2030-03-10')!.minutes, 390, 'after midnight: same date');
  assert.equal(sleepSpan('23:00', '07:00', '2030-03-31')!.minutes, 420, 'the clocks moved forward that night: 7 h, not 8');
  assert.equal(sleepSpan('07:00', '07:00', '2030-03-10'), null);
  assert.equal(sleepSpan('07:00', '06:00', '2030-03-10'), null, 'more than 16 hours is not a night');
});

const check = (extra: Partial<RecoveryCheck>): RecoveryCheck => ({ date: '2030-03-10', energy: null, soreness: null, sleepHours: null, ...extra });
const done: Session = { id: 'd', programId: null, dayId: null, name: 'Lower', date: '2030-03-08', plan: [], sets: [], startedAt: '2030-03-08T10:00:00Z', finishedAt: '2030-03-08T11:00:00Z', sessionRpe: 8, notes: '' };

test('REC-01: no check-in is unknown, never fine; nothing defaults; no percentage', () => {
  const r = readiness([], [done], '2030-03-10');
  assert.ok(r.unknown.some((x) => /No check-in today: not assumed to be fine/.test(x)));
  assert.deepEqual(r.reported, []);
  assert.ok(r.observed.some((x) => /2 days ago/.test(x)));
  assert.equal(r.decision, 'warmup');
  assert.doesNotMatch(JSON.stringify(r), /%/);
  // A check-in with only energy: sleep stays unknown, and no sleep signal is raised from nothing.
  const partial = readiness([check({ energy: 4 })], [done], '2030-03-10');
  assert.ok(partial.unknown.includes('Sleep not entered'));
  assert.equal(sleepOf(check({ energy: 4 })), null);
  assert.ok(!fatigueReport([done], [check({ energy: 4 })], Date.parse('2030-03-10T12:00:00Z')).signals.some((s) => s.label === 'Short sleep'));
});

test('REC-02: new or sharp pain: stop what provokes it, where to go with it; no other exercise, no push-through, no diagnosis', () => {
  const r = readiness([check({ painLevel: 'sharp', painNew: true, soreness: 2 })], [done], '2030-03-10');
  assert.equal(r.decision, 'stop');
  assert.match(r.text, /Stop any movement that brings it on/);
  assert.match(r.text, /doctor today.*emergency care/);
  assert.doesNotMatch(r.text, /alternative|swap|instead/i);
  assert.doesNotMatch(r.text, /push through|keep going/i);
  // Soreness alone is not pain.
  assert.equal(readiness([check({ soreness: 5, painLevel: 'none' })], [done], '2030-03-10').decision, 'warmup');
  assert.equal(readiness([check({ painLevel: 'mild', painWorse: true })], [done], '2030-03-10').decision, 'stop', 'getting worse counts too');
});
