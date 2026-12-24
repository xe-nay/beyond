/// <reference types="jest" />
// The drawings on the workout card: every plate and movement has its pictures, and each load shows what it is.
import { render } from '@testing-library/react-native';
import { statSync } from 'node:fs';
import { join } from 'node:path';

import { byId } from '../src/catalog';
import { BodyArt } from '../src/components/deck/BodyArt';
import { LoadArt, type Load } from '../src/components/deck/LoadArt';
import { BELL_RINGS, MOVES, PIECES, PLATE_PICS } from '../src/components/deck/pictures';
import { PLATES } from '../src/domain/plates';

jest.mock('react-native-reanimated', () => ({ ...require('react-native-reanimated/mock'), useReducedMotion: () => true }));
jest.mock('expo-image', () => ({ Image: (p: object) => require('react').createElement('Picture', p) }));

/** The pictures drawn, in order. */
const drawn = (ui: React.ReactElement) => render(ui).UNSAFE_root.findAll((x) => (x.type as unknown) === 'Picture').map((x) => x.props.source as number);
const words = (ui: React.ReactElement) => JSON.stringify(render(ui).toJSON());
const load = (over: Partial<Load>) => <LoadArt w={375} h={250} load={{ kind: 'barbell', kg: 60, unit: 'kg', count: 1, bar: { kg: 20, fixed: false }, ...over }} />;
const kg = (w: number) => PLATE_PICS.kg[w].src;

test('every plate there is has its pictures, for the bar and for the belt', () => {
  for (const unit of ['kg', 'lb'] as const) for (const p of PLATES[unit]) {
    const pic = PLATE_PICS[unit][p.weight];
    expect(pic?.src && pic.hang && pic.flat && pic.front).toBeTruthy();
    expect(pic.t).toBeGreaterThan(0.1);
  }
  expect(BELL_RINGS).toHaveLength(7);
});

test('belts and carried weights have a place in every frame, and every movement a way to carry one', () => {
  for (const m of Object.values(MOVES)) {
    for (const shot of Object.values(m)) {
      const n = shot.n ?? 1;
      if (shot.belt) expect(shot.belt.at).toHaveLength(n);
      if (shot.on) expect(shot.on.at).toHaveLength(n);
      // An iPhone draws no picture wider than 16384 pixels.
      expect(n).toBeLessThanOrEqual(13);
    }
  }
  // Only what cannot be carried in the movement itself is shown standing with it.
  const standing = Object.entries(MOVES).filter(([, m]) => !(m.first.belt ?? m.first.on ?? m.loaded?.on)).map(([name]) => name).sort();
  expect(standing).toEqual(['bandrow', 'cobra', 'handstand', 'jack', 'lateral', 'press', 'pullapart']);
  expect(MOVES.stand.loaded?.on).toBeTruthy();
  // He is never seen hanging with straight arms: a pull-up has one picture, its top.
  expect([Object.keys(MOVES.pullup), Object.keys(MOVES.chinup)]).toEqual([['first'], ['first']]);
  expect(Object.entries(MOVES).filter(([, m]) => m.reps).map(([k]) => k).sort()).toEqual(['dip', 'pushup']);
});

test('the pictures stay small enough to download', () => {
  const dir = join(__dirname, '../assets/deck');
  const all = require('node:fs').readdirSync(dir) as string[];
  expect(all.reduce((n, f) => n + statSync(join(dir, f)).size, 0)).toBeLessThan(9e6);
});

test('a bar carries its own plates, the heaviest inside', () => {
  const pics = drawn(load({ kg: 102.5 })).filter((x) => Object.values(PLATE_PICS.kg).some((p) => p.src === x));
  expect(pics).toEqual([kg(25), kg(15), kg(1.25)]);
  expect(drawn(load({ kg: 20 })).some((x) => x === kg(25))).toBe(false);
});

test('dumbbells, kettlebells, fixed barbells and a stack carry their weight', () => {
  expect(words(load({ kind: 'dumbbell', kg: 32.5, count: 2 })).match(/32\.5/g)?.length).toBeGreaterThanOrEqual(2);
  expect(drawn(load({ kind: 'dumbbell', kg: 12, count: 2 })).filter((x) => x === PIECES.dumbbell.src)).toHaveLength(2);
  expect(drawn(load({ kind: 'kettlebell', kg: 24, bar: undefined }))).toEqual([PIECES.kettlebell.src, BELL_RINGS[4]]);
  expect(words(load({ kind: 'barbell', kg: 30, bar: { kg: 0, fixed: true } }))).toContain('30');
  const stack = load({ kind: 'stack', kg: 20, bar: undefined, stack: [5, 10, 15, 20, 25, 30] });
  for (const n of ['5', '10', '15', '20', '25', '30']) expect(words(stack)).toContain(`"${n}"`);
  expect(drawn(stack)).toContain(PIECES.pin.src);
});

test('added weight hangs from the belt on a pull-up, lies on the back in a push-up and is held for a squat; none without any', () => {
  const art = (id: string, addedKg: number) => drawn(<BodyArt e={byId[id]} w={375} h={420} top={50} bottom={100} tint="#40E0F0" per={1} addedKg={addedKg} unit="kg" band={false} />);
  const { pullup, pushup, squat } = MOVES, on = PLATE_PICS.kg;
  expect(art('pull-up', 0)).toEqual([pullup.first.src]);
  expect(art('archer-pull-ups', 0)).toEqual([pullup.first.src]);
  expect(art('dead-hang', 0)).toEqual([pullup.first.src]);
  expect(art('pull-up', 22.5)).toEqual([pullup.first.src, pullup.first.belt!.src, on[20].hang, on[2.5].hang, PIECES.chain.src]);
  expect(art('push-up', 22.5)).toEqual([pushup.reps!.src, on[20].flat, on[2.5].flat]);
  expect(art('bodyweight-squat', 0)).toEqual([squat.first.src]);
  expect(art('bodyweight-squat', 10)).toEqual([squat.loaded!.src, on[10].front, squat.loaded!.on!.over]);
});
