import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { movementOf } from './movement.ts';
import type { Exercise } from './types.ts';

const all = JSON.parse(readFileSync(new URL('../data/exercises.json', import.meta.url), 'utf8')) as Exercise[];
const body = all.filter((e) => e.equipment === 'bodyweight' || e.equipment === 'band');
/** Done standing, more or less still. */
const STANDING = /calf|calves|abduction|adduction|leg swing|leg raises$|pose$|stance|stand$|stretch$|circles|hip extension|heel-to-toe/i;
const of = (name: string) => { const e = body.find((x) => x.name === name); assert.ok(e, name); return movementOf(e); };

test('the athlete makes the exercise’s own movement', () => {
  for (const [name, move] of Object.entries({
    'Pull-Up': 'pullup', 'Weighted Pull-Up': 'pullup', 'Chin-Ups': 'chinup', 'Weighted Dips': 'dip', 'Bench Dips': 'benchdip', 'Hanging Leg Raise': 'legraise', 'Hanging Knee Raise': 'kneeraise',
    'Push-Up': 'pushup', 'Pike Push Ups': 'pike', 'Handstand Push Ups': 'handstand', Plank: 'plank', 'Side Plank': 'sideplank', 'Mountain Climbers': 'climber', 'Ring Row': 'row',
    Crunches: 'crunch', 'Sit-Ups': 'situp', 'Lying Leg Raise': 'lyingleg', 'V Ups': 'vsit', 'Glute Bridge': 'bridge', Superman: 'superman', 'Bird-Dog': 'birddog', Clamshells: 'sidelying',
    'Bodyweight Squat': 'squat', 'Jump Squat': 'jump', 'Walking Lunge': 'lunge', 'Side Lunge': 'sidelunge', 'Bodyweight Calf Raise': 'stand', 'Banded Good Morning': 'hinge', 'Jumping Jacks': 'jack',
    'Banded Overhead Press': 'press', 'Band Pull Apart': 'pullapart', 'Banded Standing Row': 'bandrow', 'Seated Forward Fold': 'sit', 'Child\'s Pose': 'child', 'Mountain Pose': 'stand', 'Knee-to-Chest Stretch': 'lyingleg',
  })) assert.equal(of(name).move, move, name);
});

test('a hold is held where it is hard', () => {
  assert.equal(of('Dead Hang').hold, 0);
  assert.deepEqual(of('Flexed Arm Hang'), { move: 'chinup', hold: 1 });
  assert.deepEqual(of('Hanging L-Sit'), { move: 'legraise', hold: 1 });
  assert.equal(of('Wall Sit').hold, 1);
  assert.equal(of('Plank').hold, 0);
});

test('every body and band exercise has one, and one made by hand too', () => {
  // Standing still says nothing: only what is done standing may end up there, never a name nobody thought of.
  const still = body.filter((e) => movementOf(e).move === 'stand').map((e) => e.name);
  assert.deepEqual(still.filter((n) => !STANDING.test(n)), []);
  assert.equal(movementOf({ ...body[0], id: 'mine', name: 'Mine', primary: ['chest'], secondary: [] }).move, 'pushup');
  assert.equal(movementOf({ ...body[0], id: 'mine', name: 'Mine', primary: [], secondary: [] }).move, 'stand');
});
