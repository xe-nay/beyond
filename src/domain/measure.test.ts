// Anthropometry and body evidence (final specification P2): acceptance MEAS-02 to MEAS-06.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { changeOf, corrected, correctedGirth, median, protocolOf, repeatability, sidesLimit, spreadOf, thirdSuggested } from './body.ts';
import { exposure, regionEvidence } from './evidence.ts';
import type { BodyEntry, Exercise, Session, SiteReading, WorkoutSet } from './types.ts';

const all: Exercise[] = JSON.parse(readFileSync(new URL('../data/exercises.json', import.meta.url), 'utf8'));
const byId = Object.fromEntries(all.map((e) => [e.id, e]));
const ctx = { protocol: protocolOf('forearm').id, instrument: 'Tape A', measurer: 'self' as const };
const reading = (side: SiteReading['side'], values: number[], extra: Partial<SiteReading> = {}): SiteReading => ({ site: 'forearm', side, values, ...ctx, ...extra });
const entry = (date: string, sites: SiteReading[]): BodyEntry => ({ id: date, date, weightKg: null, waistCm: null, chestCm: null, armCm: null, thighCm: null, sites });

// Six measurements, two readings each, differences 0.4, 0.4, 0.2, 0.2, 0.2, 0.2: TEM = √(0.48 / 12) = 0.20 cm.
const series = [['2030-01-01', 28.1, 28.5], ['2030-01-15', 28.2, 28.6], ['2030-01-29', 28.4, 28.6], ['2030-02-05', 28.5, 28.7], ['2030-02-19', 28.7, 28.9], ['2030-02-26', 28.8, 29.0]] as const;
const left = series.map(([d, a, b]) => entry(d, [reading('left', [a, b])]));

test('MEAS-02: median, spread, and a third reading suggested only above the threshold; every reading kept', () => {
  assert.equal(median([28.8, 29.0]), 28.9);
  assert.equal(spreadOf([28.8, 29.0]), 0.2);
  assert.equal(thirdSuggested([28.8, 29.0], 0.5), false);
  assert.equal(thirdSuggested([28.8, 29.4], 0.5), true);
  assert.equal(thirdSuggested([28.8, 29.4, 29.0], 0.5), false, 'once taken, no fourth is asked for');
  assert.equal(spreadOf([29]), null);
});

test('MEAS-03: TEM 0.20 cm gives MDC95 ≈ 0.554 cm; +0.6 cm is just beyond it, labelled as a change in girth, not muscle', () => {
  const r = repeatability(left, 'forearm', { side: 'left', ...ctx });
  assert.equal(r.pairs, 6);
  assert.equal(r.tem, 0.2);
  assert.equal(r.change, 0.55);
  assert.ok(Math.abs(1.96 * Math.SQRT2 * 0.2 - 0.554) < 0.001);
  const c = changeOf(left, left, 'forearm', 'left')!;
  assert.equal(c.delta, 0.6);
  assert.equal(c.verdict, 'beyond');
  assert.match(c.why, /provisional measurement error \(±0.55 cm, from 6 repeat pairs\)/);
  assert.doesNotMatch(c.why, /muscle|growth/i);
  // 0.3 cm with the same error: within it.
  const small = changeOf([left[0], entry('2030-03-05', [reading('left', [28.6, 28.6])])], left, 'forearm', 'left')!;
  assert.equal(small.verdict, 'within');
});

test('MEAS-04: fewer than 5 pairs, or another tape, protocol or measurer: no threshold, no comparison', () => {
  const few = left.slice(0, 4);
  const c = changeOf(few, few, 'forearm', 'left')!;
  assert.equal(c.verdict, 'notEstimated');
  assert.equal(c.limit, null);
  const otherTape = [...left, entry('2030-03-05', [reading('left', [29.5, 29.6], { instrument: 'Tape B' })])];
  const t = changeOf(otherTape, otherTape, 'forearm', 'left')!;
  assert.equal(t.verdict, 'notEstimated', 'the latest reading was taken with another tape');
  assert.match(t.why, /another way/);
  assert.equal(repeatability(otherTape, 'forearm', { side: 'left', ...ctx }).pairs, 6, 'the other tape never joins the pairs');
  // Left and right: both sides' errors count.
  const both = series.map(([d, a, b]) => entry(d, [reading('left', [a, b]), reading('right', [a + 0.2, b + 0.2])]));
  assert.equal(sidesLimit(both, 'forearm', ctx), Math.round(1.96 * Math.sqrt(0.2 ** 2 + 0.2 ** 2) * 100) / 100);
  assert.equal(sidesLimit(left, 'forearm', ctx), null);
});

test('MEAS-05: corrected girth 33.87 cm with an 8 mm same-site skinfold ≈ 31.36 cm', () => {
  assert.equal(Math.round(correctedGirth(33.87, 8) * 100) / 100, 31.36);
  const arm = (sites: SiteReading[]) => entry('2030-01-01', sites);
  assert.deepEqual(corrected(arm([{ site: 'arm', side: 'left', values: [33.87] }])), [], 'no skinfold: no corrected girth');
  assert.deepEqual(corrected(arm([{ site: 'arm', side: 'left', values: [33.87] }, { site: 'sf-triceps', side: 'right', values: [8] }])), [], 'a skinfold on the other side does not count');
  assert.deepEqual(corrected(arm([{ site: 'arm', side: 'left', values: [33.87] }, { site: 'sf-triceps', side: 'left', values: [8] }])), [{ site: 'arm', side: 'left', cm: 31.36 }]);
});

const press = byId['barbell-wrist-curl']; // the forearm is its direct (primary) region
let n = 0;
const set = (kg: number, reps: number, extra: Partial<WorkoutSet> = {}): WorkoutSet => ({ id: `s${n++}`, exerciseId: press.id, reps, loadKg: kg, rir: 2, warmup: false, completedAt: '2030-01-01T10:00:00Z', restSeconds: null, ...extra });
const day = (date: string, sets: WorkoutSet[]): Session => ({ id: date, programId: null, dayId: null, name: 'S', date, plan: [], sets, startedAt: `${date}T10:00:00Z`, finishedAt: `${date}T11:00:00Z`, sessionRpe: null, notes: '' });

test('MEAS-06: a missing photo is missing, not a contradiction; agree only when two measured directions exist', () => {
  const sessions = [day('2030-01-02', [set(14, 10)]), day('2030-02-20', [set(16, 10)])];
  const x = { body: left, sessions, photoSessions: [], byId };
  const e = regionEvidence('forearms', x, '2030-01-01', '2030-02-28');
  assert.equal(e.photos.available, false);
  assert.equal(e.size.direction, 'up');
  assert.equal(e.performance.direction, 'up');
  assert.equal(e.reading, 'agree', 'size and performance both up; the missing photos change nothing');
  // Without readings: one measured direction is not enough to say anything.
  const noTape = regionEvidence('forearms', { ...x, body: [] }, '2030-01-01', '2030-02-28');
  assert.equal(noTape.size.available, false);
  assert.equal(noTape.reading, 'insufficient');
  // A different machine profile is never compared.
  const machines = [day('2030-01-02', [set(14, 10, { profileId: 'old' })]), day('2030-02-20', [set(30, 10, { profileId: 'new' })])];
  assert.equal(regionEvidence('forearms', { ...x, sessions: machines, profileUse: { [press.id]: { profileId: 'new', includesEarlier: false } } }, '2030-01-01', '2030-02-28').performance.available, false);
});

test('exposure counts a working set once, warm-ups and chained steps left out', () => {
  const s = [day('2030-01-02', [set(14, 10), set(14, 10), set(10, 12, { warmup: true }), set(10, 8, { technique: 'drop' })])];
  assert.equal(exposure(s, byId, ['forearm'], '2030-01-01', '2030-01-07'), 2);
  assert.equal(exposure(s, byId, [], '2030-01-01', '2030-01-07'), null);
});
