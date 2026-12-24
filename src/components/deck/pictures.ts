// Made with the pictures in assets/deck, from the same 3D scenes: don't edit by hand. Sizes are in units (a full plate's radius) for the
// weights and in metres for the athlete.
import type { Movement } from '../../domain/movement';
import type { Unit } from '../../domain/types';

/** A picture, how wide and high it is. */
export interface Pic { src: number; w: number; h: number }
/** The athlete, cut close. In a movement its `n` frames side by side, from its start to its end, each `w` × `h`. */
export interface Shot extends Pic {
  n?: number;
  /** On the floor (left out where upright), and the side his head is on. */
  lies?: 'left' | 'right';
  /** The dip belt on its own frames, and where its weights hang from in each. */
  belt?: { src: number; at: [number, number][] };
  /** Where added weight lies on his back in each frame: the place, the degrees it is turned, and how far up the next plate goes (in the
   *  turned picture, for one unit of thickness). */
  on?: { at: [number, number, number][]; step: number };
}

export const PIECES = {
  barBack: { src: require('../../../assets/deck/bar-back.webp'), w: 9, h: 1.7 },
  barFront: { src: require('../../../assets/deck/bar-front.webp'), w: 5, h: 1 },
  barEnd: { src: require('../../../assets/deck/bar-end.webp'), w: 0.8, h: 0.8 },
  dumbbell: { src: require('../../../assets/deck/dumbbell.webp'), w: 2.7, h: 1.6 },
  fixed: { src: require('../../../assets/deck/fixed.webp'), w: 4.5, h: 2.1 },
  kettlebell: { src: require('../../../assets/deck/kettlebell.webp'), w: 1.7, h: 2.0 },
  slabOff: { src: require('../../../assets/deck/slab-off.webp'), w: 2.6, h: 1.1 },
  slabOn: { src: require('../../../assets/deck/slab-on.webp'), w: 2.6, h: 1.1 },
  pin: { src: require('../../../assets/deck/pin.webp'), w: 0.8, h: 0.8 },
  chain: { src: require('../../../assets/deck/chain.webp'), w: 2.6, h: 3.8 },
} satisfies Record<string, Pic>;

/** The rings on a kettlebell's handle, from the lightest. */
export const BELL_RINGS: number[] = [
  require('../../../assets/deck/bell-ring-0.webp'),
  require('../../../assets/deck/bell-ring-1.webp'),
  require('../../../assets/deck/bell-ring-2.webp'),
  require('../../../assets/deck/bell-ring-3.webp'),
  require('../../../assets/deck/bell-ring-4.webp'),
  require('../../../assets/deck/bell-ring-5.webp'),
  require('../../../assets/deck/bell-ring-6.webp'),
];

/** Each plate: how thick it is, and its pictures: on the bar, hanging from a belt and lying on the body. */
export const PLATE_PICS: Record<Unit, Record<string, { t: number; src: number; hang: number; flat: number }>> = {
  kg: {
    '25': { t: 0.32, src: require('../../../assets/deck/plate-kg25.webp'), hang: require('../../../assets/deck/hang-kg25.webp'), flat: require('../../../assets/deck/flat-kg25.webp') },
    '20': { t: 0.301, src: require('../../../assets/deck/plate-kg20.webp'), hang: require('../../../assets/deck/hang-kg20.webp'), flat: require('../../../assets/deck/flat-kg20.webp') },
    '15': { t: 0.2782, src: require('../../../assets/deck/plate-kg15.webp'), hang: require('../../../assets/deck/hang-kg15.webp'), flat: require('../../../assets/deck/flat-kg15.webp') },
    '10': { t: 0.2554, src: require('../../../assets/deck/plate-kg10.webp'), hang: require('../../../assets/deck/hang-kg10.webp'), flat: require('../../../assets/deck/flat-kg10.webp') },
    '5': { t: 0.225, src: require('../../../assets/deck/plate-kg5.webp'), hang: require('../../../assets/deck/hang-kg5.webp'), flat: require('../../../assets/deck/flat-kg5.webp') },
    '2.5': { t: 0.2098, src: require('../../../assets/deck/plate-kg2-5.webp'), hang: require('../../../assets/deck/hang-kg2-5.webp'), flat: require('../../../assets/deck/flat-kg2-5.webp') },
    '2': { t: 0.206, src: require('../../../assets/deck/plate-kg2.webp'), hang: require('../../../assets/deck/hang-kg2.webp'), flat: require('../../../assets/deck/flat-kg2.webp') },
    '1.5': { t: 0.1984, src: require('../../../assets/deck/plate-kg1-5.webp'), hang: require('../../../assets/deck/hang-kg1-5.webp'), flat: require('../../../assets/deck/flat-kg1-5.webp') },
    '1.25': { t: 0.1946, src: require('../../../assets/deck/plate-kg1-25.webp'), hang: require('../../../assets/deck/hang-kg1-25.webp'), flat: require('../../../assets/deck/flat-kg1-25.webp') },
    '1': { t: 0.187, src: require('../../../assets/deck/plate-kg1.webp'), hang: require('../../../assets/deck/hang-kg1.webp'), flat: require('../../../assets/deck/flat-kg1.webp') },
    '0.5': { t: 0.1794, src: require('../../../assets/deck/plate-kg0-5.webp'), hang: require('../../../assets/deck/hang-kg0-5.webp'), flat: require('../../../assets/deck/flat-kg0-5.webp') },
  },
  lb: {
    '45': { t: 0.32, src: require('../../../assets/deck/plate-lb45.webp'), hang: require('../../../assets/deck/hang-lb45.webp'), flat: require('../../../assets/deck/flat-lb45.webp') },
    '35': { t: 0.301, src: require('../../../assets/deck/plate-lb35.webp'), hang: require('../../../assets/deck/hang-lb35.webp'), flat: require('../../../assets/deck/flat-lb35.webp') },
    '25': { t: 0.2706, src: require('../../../assets/deck/plate-lb25.webp'), hang: require('../../../assets/deck/hang-lb25.webp'), flat: require('../../../assets/deck/flat-lb25.webp') },
    '10': { t: 0.225, src: require('../../../assets/deck/plate-lb10.webp'), hang: require('../../../assets/deck/hang-lb10.webp'), flat: require('../../../assets/deck/flat-lb10.webp') },
    '5': { t: 0.2098, src: require('../../../assets/deck/plate-lb5.webp'), hang: require('../../../assets/deck/hang-lb5.webp'), flat: require('../../../assets/deck/flat-lb5.webp') },
    '2.5': { t: 0.1946, src: require('../../../assets/deck/plate-lb2-5.webp'), hang: require('../../../assets/deck/hang-lb2-5.webp'), flat: require('../../../assets/deck/flat-lb2-5.webp') },
  },
};

/** The light behind him where he stands: `glow` takes a colour. In shares of his picture's width and height, and where that begins on it. */
export const AURA = { glow: require('../../../assets/deck/aura-glow.webp'), light: require('../../../assets/deck/aura-light.webp'), w: 2.2375, h: 1.0196, at: [0.6188, 0.0196] as const };

/** One position of each movement (of a pull-up its top), and the movement itself for the two that move. */
export const MOVES: Record<Movement, { first: Shot; reps?: Shot }> = {
  pullup: {
    first: { src: require('../../../assets/deck/pullup.webp'), w: 1.116, h: 1.591, belt: { src: require('../../../assets/deck/pullup-belt.webp'), at: [[0.494, 0.4415]] } },
  },
  chinup: {
    first: { src: require('../../../assets/deck/chinup.webp'), w: 1.116, h: 1.592, belt: { src: require('../../../assets/deck/chinup-belt.webp'), at: [[0.4891, 0.4466]] } },
  },
  pushup: {
    first: { src: require('../../../assets/deck/pushup.webp'), w: 1.432, h: 0.765, lies: 'left', on: { at: [[0.279, 0.1167, 15.8]], step: -0.997 } },
    reps: { src: require('../../../assets/deck/pushup-reps.webp'), w: 1.499, h: 0.765, n: 13, lies: 'left', on: { at: [[0.3109, 0.1167, 15.8], [0.3096, 0.1236, 15.5], [0.3061, 0.1427, 14.9], [0.3011, 0.1716, 13.9], [0.295, 0.208, 12.7], [0.2887, 0.2497, 11.3], [0.2826, 0.2941, 9.8], [0.2771, 0.3385, 8.3], [0.2723, 0.3808, 6.8], [0.2687, 0.418, 5.6], [0.266, 0.4476, 4.6], [0.2645, 0.4662, 3.9], [0.2639, 0.4733, 3.6]], step: -0.997 } },
  },
  plank: {
    first: { src: require('../../../assets/deck/plank.webp'), w: 1.516, h: 0.513, lies: 'left', on: { at: [[0.2848, 0.0637, 7.1]], step: -0.985 } },
  },
  dip: {
    first: { src: require('../../../assets/deck/dip.webp'), w: 0.946, h: 1.396, belt: { src: require('../../../assets/deck/dip-belt.webp'), at: [[0.4528, 0.5423]] } },
    reps: { src: require('../../../assets/deck/dip-reps.webp'), w: 0.975, h: 1.58, n: 13, belt: { src: require('../../../assets/deck/dip-reps-belt.webp'), at: [[0.4394, 0.4792], [0.4407, 0.4831], [0.4439, 0.4935], [0.4488, 0.5094], [0.455, 0.5292], [0.4622, 0.5518], [0.4701, 0.5757], [0.4779, 0.5997], [0.4856, 0.6223], [0.4924, 0.6421], [0.4979, 0.6581], [0.5014, 0.6686], [0.5028, 0.6724]] } },
  },
  hero: {
    first: { src: require('../../../assets/deck/hero.webp'), w: 0.84, h: 2.073, belt: { src: require('../../../assets/deck/hero-belt.webp'), at: [[0.4008, 0.5275]] } },
  },
};
