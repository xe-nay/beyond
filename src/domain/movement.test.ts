import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { bodyShare, fillBodyKg, helpUnderZero } from './bodyweight.ts';
import { personalRecords, startFor, volumeLoad } from './calc.ts';
import { loadParts } from './deck.ts';
import { weightChoices } from './equipment.ts';
import { drawnAs, movementOf } from './movement.ts';
import type { Exercise, Prescription, Session } from './types.ts';

const all = JSON.parse(readFileSync(new URL('../data/exercises.json', import.meta.url), 'utf8')) as Exercise[];
const named = (name: string) => { const e = all.find((x) => x.name === name); assert.ok(e, name); return e; };

test('the athlete makes four movements; for everything else he stands', () => {
  for (const [name, move] of Object.entries({
    'Pull-Up': 'pullup', 'Weighted Pull-Up': 'pullup', 'Archer Pull Ups': 'pullup', 'Assisted Pull Ups': 'pullup', 'Band Assisted Pull Ups': 'pullup', 'Chin-Ups': 'chinup', 'One Arm Chin-Up': 'chinup', 'Mixed Grip Chin': 'chinup',
    'Push-Up': 'pushup', 'Archer Push Ups': 'pushup', 'Banded Push-Up': 'pushup', Plank: 'plank', 'Weighted Dips': 'dip', 'Parallel Bar Dip': 'dip', 'Machine Assisted Dips': 'dip',
    'Pike Push Ups': 'hero', 'Handstand Push Ups': 'hero', 'Side Plank': 'hero', 'Bench Dips': 'hero', 'Dead Hang': 'hero', Crunches: 'hero', 'Back Extensions': 'hero', 'Bodyweight Squat': 'hero', 'Chin Tuck': 'hero', 'Chin To Chest Stretch': 'hero',
  })) if (all.some((e) => e.name === name)) assert.equal(movementOf(named(name)).move, move, name);
  assert.deepEqual(all.filter((e) => ['bodyweight', 'band'].includes(e.equipment) && movementOf(e).moves).map((e) => e.name).sort(), ['Chest Dips', 'Push-Up', 'Pushups', 'Weighted Dips']);
});

test('every exercise is drawn as what it is loaded with', () => {
  const kind = (e: Exercise) => (['bodyweight', 'band'].includes(e.equipment) || e.load === 'body' || e.load === 'help' ? 'bodyweight' : ['machine', 'cable', 'other', 'ball', 'plate'].includes(e.equipment) ? 'stack' : 'held');
  const drawn = (name: string) => drawnAs(named(name).load, kind(named(name)));
  for (const name of ['Assisted Pull Ups', 'Parallel Bar Dip', 'Hyperextensions (Back Extensions)', 'Hamstring Stretch', 'Medicine Ball Slam', 'Sled Push', 'Air Bike', 'Glute Ham Raise', 'Front Plate Raise']) assert.equal(drawn(name), 'athlete', name);
  for (const name of ['Hack Squat', 'Leverage Chest Press', 'Plate-Loaded Lateral Raise']) assert.equal(drawn(name), 'plates', name);
  for (const name of ['Leg Press', 'Lat Pulldown', 'Pec Deck', 'Seated Leg Curl']) assert.equal(drawn(name), 'weight', name);
  // Only a machine or a cable has a weight stack.
  assert.deepEqual(all.filter((e) => kind(e) === 'stack' && drawnAs(e.load, 'stack') !== 'athlete' && !['machine', 'cable'].includes(e.equipment)).map((e) => e.name), []);
  assert.deepEqual(all.filter((e) => /smith/i.test(e.name) && e.equipment !== 'smith').map((e) => e.name), []);
  // A machine the user says is loaded with plates is drawn with them.
  assert.equal(drawnAs(named('Leg Press').load, 'stack', 'plates'), 'plates');
});

test('an assisted machine takes its weight off the body, and less of it is progress', () => {
  const e = named('Assisted Pull Ups'), p: Prescription = { exerciseId: e.id, sets: 3, minReps: 8, maxReps: 12, rir: 2, restSeconds: 90, loadKg: null, warmupSets: 1 };
  assert.equal(bodyShare(e)?.share, 0.96);
  const choices = weightChoices('bodyweight', 'kg', { now: 0, help: true });
  assert.equal(choices[0], -100);
  assert.deepEqual(choices.slice(-3), [-5, -2.5, 0]);
  assert.equal(loadParts({ kind: 'bodyweight', kg: -20, unit: 'kg', count: 1, share: 0.96, weighed: 80 }).words, '96% of 80 kg − 20 kg of help = 56.8 kg moved');
  const done = (reps: number, kg = -20): Session => ({ id: 's', programId: null, dayId: null, name: '', date: '2030-01-07', plan: [p], startedAt: '2030-01-07T10:00:00Z', finishedAt: '2030-01-07T11:00:00Z', sessionRpe: null, notes: '',
    sets: [1, 2, 3].map((i) => ({ id: `x${i}`, exerciseId: e.id, reps, loadKg: kg, rir: 2, warmup: false, completedAt: '2030-01-07T10:10:00Z', restSeconds: null })) }) as unknown as Session;
  const next = (s: Session) => startFor([s], p, { kind: 'bodyweight', unit: 'kg', help: true });
  assert.equal(next(done(12)).advice.nextKg, -17.5);
  assert.match(next(done(12)).advice.title, /^Less help: 17\.5 kg/);
  assert.equal(next(done(5)).advice.nextKg, -22.5);
  // A warm-up has more help, not less.
  assert.ok(next(done(12)).planned.warmups[0].kg! < -20);
  // With no help left there is none to take away.
  assert.equal(next(done(12, -2.5)).advice.nextKg, 0);
  // From none there is always some to take.
  assert.equal(next(done(5, 0)).advice.nextKg, -2.5);
  // What was logged or planned as a weight lifted before is help, weighed in or not.
  const old = { ...done(8, 25), plan: [{ ...p, loadKg: 25 }] }, by = { [e.id]: e };
  const [turned] = helpUnderZero([old], by);
  assert.deepEqual([turned.sets[0].loadKg, turned.plan[0].loadKg], [-25, -25]);
  assert.equal(helpUnderZero([turned], by)[0], turned);
  assert.equal(volumeLoad(turned.sets), 0);
  assert.ok(personalRecords([], turned).every((r) => r.value === 0));
  const [weighed] = fillBodyKg([turned], [{ date: '2030-01-01', weightKg: 80 }], by);
  assert.deepEqual([weighed.sets[0].loadKg, weighed.sets[0].bodyKg], [-25, 76.8]);
  assert.ok(Math.abs(volumeLoad(weighed.sets) - 3 * 8 * 51.8) < 0.01);
});
