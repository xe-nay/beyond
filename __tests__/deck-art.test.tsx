/// <reference types="jest" />
// The drawings on the workout card: every plate and movement has its pictures, and each load shows what it is.
import { render } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { statSync } from 'node:fs';
import { join } from 'node:path';

import { byId } from '../src/catalog';
import { BodyArt } from '../src/components/deck/BodyArt';
import { LoadArt, type Load } from '../src/components/deck/LoadArt';
import { AURA, BELL_RINGS, MOVES, PIECES, PLATE_PICS } from '../src/components/deck/pictures';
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
    expect(pic?.src && pic.hang && pic.flat).toBeTruthy();
    expect(pic.t).toBeGreaterThan(0.1);
  }
  expect(BELL_RINGS).toHaveLength(7);
});

test('added weight has a place on him in every frame of every movement', () => {
  for (const [name, m] of Object.entries(MOVES)) for (const shot of Object.values(m)) {
    const n = shot.n ?? 1;
    expect((shot.belt ?? shot.on)?.at).toHaveLength(n);
    // An iPhone draws no picture wider than 16384 pixels.
    expect(n).toBeLessThanOrEqual(13);
    if (n > 1) expect(['pushup', 'dip']).toContain(name);
  }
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

/** The athlete's card for an exercise. */
const athlete = (id: string, addedKg: number) => <BodyArt e={byId[id]} w={375} h={420} top={50} bottom={100} tint="#40E0F0" per={1} addedKg={addedKg} unit="kg" />;

test('added weight hangs from his belt, or lies on his back in a push-up; none without any', () => {
  const art = (id: string, addedKg: number) => drawn(athlete(id, addedKg));
  const { pullup, pushup, hero } = MOVES, on = PLATE_PICS.kg, aura = [AURA.glow, AURA.light];
  expect(art('pull-up', 0)).toEqual([pullup.first.src]);
  expect(art('archer-pull-ups', 0)).toEqual([pullup.first.src]);
  expect(art('pull-up', 22.5)).toEqual([pullup.first.src, pullup.first.belt!.src, on[20].hang, on[2.5].hang, PIECES.chain.src]);
  // What an assisted machine takes off him is not hung on him.
  expect(art('assisted-pull-ups', -20)).toEqual([pullup.first.src]);
  expect(art('push-up', 22.5)).toEqual([pushup.reps!.src, on[20].flat, on[2.5].flat]);
  expect(art('bodyweight-squat', 0)).toEqual([...aura, hero.first.src]);
  expect(art('bodyweight-squat', 10)).toEqual([...aura, hero.first.src, hero.first.belt!.src, on[10].hang, PIECES.chain.src]);
});

test('nothing that carries a plate is without a size: iOS would leave it where the view it uses again was', () => {
  for (const id of ['pull-up', 'push-up', 'bodyweight-squat', 'plank']) {
    const pics = render(athlete(id, 22.5)).UNSAFE_root.findAll((x) => (x.type as unknown) === 'Picture' && Object.values(PLATE_PICS.kg).some((p) => p.hang === x.props.source || p.flat === x.props.source));
    expect(pics).toHaveLength(2);
    for (const pic of pics) {
      // The plate's own holder and the one the whole load hangs on.
      const up: { width?: number; height?: number }[] = [];
      for (let p = pic.parent; p && up.length < 2; p = p.parent) if ((p.type as unknown) === 'View') up.push(StyleSheet.flatten(p.props.style) ?? {});
      for (const s of up) expect(s.width! * s.height!).toBeGreaterThan(0);
    }
  }
});
