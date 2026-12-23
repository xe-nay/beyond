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
    expect(pic?.src && pic.hang).toBeTruthy();
    expect(pic.t).toBeGreaterThan(0.1);
  }
  expect(BELL_RINGS).toHaveLength(7);
});

test('a movement’s belt has a place for every frame', () => {
  for (const m of Object.values(MOVES)) {
    expect(m.n).toBeGreaterThan(0);
    if (m.belt) expect(m.belt.at).toHaveLength(m.n);
  }
  expect(Object.entries(MOVES).filter(([, m]) => m.belt).map(([k]) => k).sort()).toEqual(['chinup', 'dip', 'pullup']);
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

test('added weight hangs from the belt on a pull-up and stands beside a push-up; none without any', () => {
  const art = (id: string, addedKg: number) => drawn(<BodyArt e={byId[id]} w={375} h={250} tint="#40E0F0" count={8} lo={6} hi={10} per={1} addedKg={addedKg} unit="kg" band={false} />);
  expect(art('pull-up', 0)).toEqual([MOVES.pullup.src]);
  expect(art('pull-up', 22.5)).toEqual([MOVES.pullup.src, MOVES.pullup.belt!.src, PLATE_PICS.kg[20].hang, PLATE_PICS.kg[2.5].hang, PIECES.chain.src]);
  expect(art('push-up', 22.5)).toEqual([MOVES.pushup.src, kg(20), kg(2.5)]);
});
