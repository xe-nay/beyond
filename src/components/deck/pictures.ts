// Made with the pictures in assets/deck, from the same 3D scenes: don't edit by hand. Sizes are in units (a full plate's radius) for the
// weights and in metres for the athlete.
import type { Movement } from '../../domain/movement';
import type { Unit } from '../../domain/types';

/** A picture, how wide and high it is. */
export interface Pic { src: number; w: number; h: number }
/** The athlete, cut close. In a movement its `n` frames side by side, from its start to its end, each `w` × `h`. */
export interface Shot extends Pic {
  n?: number;
  /** Lying or sitting on the floor (left out where upright), and the side his head is on. */
  lies?: 'left' | 'right';
  /** The dip belt on its own frames, and where its weights hang from in each. */
  belt?: { src: number; at: [number, number][] };
  /** Where added weight lies on them in each frame: the place, the degrees it is turned, which way the next plate goes (in the turned
   *  picture, for one unit of thickness), and the arms that hold it, drawn over it. */
  on?: { pose: 'flat' | 'front'; at: [number, number, number][]; step: [number, number]; over?: number };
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

/** Each plate: how thick it is, and its pictures: on the bar, hanging from a belt, lying on the body and held against the chest. */
export const PLATE_PICS: Record<Unit, Record<string, { t: number; src: number; hang: number; flat: number; front: number }>> = {
  kg: {
    '25': { t: 0.32, src: require('../../../assets/deck/plate-kg25.webp'), hang: require('../../../assets/deck/hang-kg25.webp'), flat: require('../../../assets/deck/flat-kg25.webp'), front: require('../../../assets/deck/front-kg25.webp') },
    '20': { t: 0.301, src: require('../../../assets/deck/plate-kg20.webp'), hang: require('../../../assets/deck/hang-kg20.webp'), flat: require('../../../assets/deck/flat-kg20.webp'), front: require('../../../assets/deck/front-kg20.webp') },
    '15': { t: 0.2782, src: require('../../../assets/deck/plate-kg15.webp'), hang: require('../../../assets/deck/hang-kg15.webp'), flat: require('../../../assets/deck/flat-kg15.webp'), front: require('../../../assets/deck/front-kg15.webp') },
    '10': { t: 0.2554, src: require('../../../assets/deck/plate-kg10.webp'), hang: require('../../../assets/deck/hang-kg10.webp'), flat: require('../../../assets/deck/flat-kg10.webp'), front: require('../../../assets/deck/front-kg10.webp') },
    '5': { t: 0.225, src: require('../../../assets/deck/plate-kg5.webp'), hang: require('../../../assets/deck/hang-kg5.webp'), flat: require('../../../assets/deck/flat-kg5.webp'), front: require('../../../assets/deck/front-kg5.webp') },
    '2.5': { t: 0.2098, src: require('../../../assets/deck/plate-kg2-5.webp'), hang: require('../../../assets/deck/hang-kg2-5.webp'), flat: require('../../../assets/deck/flat-kg2-5.webp'), front: require('../../../assets/deck/front-kg2-5.webp') },
    '2': { t: 0.206, src: require('../../../assets/deck/plate-kg2.webp'), hang: require('../../../assets/deck/hang-kg2.webp'), flat: require('../../../assets/deck/flat-kg2.webp'), front: require('../../../assets/deck/front-kg2.webp') },
    '1.5': { t: 0.1984, src: require('../../../assets/deck/plate-kg1-5.webp'), hang: require('../../../assets/deck/hang-kg1-5.webp'), flat: require('../../../assets/deck/flat-kg1-5.webp'), front: require('../../../assets/deck/front-kg1-5.webp') },
    '1.25': { t: 0.1946, src: require('../../../assets/deck/plate-kg1-25.webp'), hang: require('../../../assets/deck/hang-kg1-25.webp'), flat: require('../../../assets/deck/flat-kg1-25.webp'), front: require('../../../assets/deck/front-kg1-25.webp') },
    '1': { t: 0.187, src: require('../../../assets/deck/plate-kg1.webp'), hang: require('../../../assets/deck/hang-kg1.webp'), flat: require('../../../assets/deck/flat-kg1.webp'), front: require('../../../assets/deck/front-kg1.webp') },
    '0.5': { t: 0.1794, src: require('../../../assets/deck/plate-kg0-5.webp'), hang: require('../../../assets/deck/hang-kg0-5.webp'), flat: require('../../../assets/deck/flat-kg0-5.webp'), front: require('../../../assets/deck/front-kg0-5.webp') },
  },
  lb: {
    '45': { t: 0.32, src: require('../../../assets/deck/plate-lb45.webp'), hang: require('../../../assets/deck/hang-lb45.webp'), flat: require('../../../assets/deck/flat-lb45.webp'), front: require('../../../assets/deck/front-lb45.webp') },
    '35': { t: 0.301, src: require('../../../assets/deck/plate-lb35.webp'), hang: require('../../../assets/deck/hang-lb35.webp'), flat: require('../../../assets/deck/flat-lb35.webp'), front: require('../../../assets/deck/front-lb35.webp') },
    '25': { t: 0.2706, src: require('../../../assets/deck/plate-lb25.webp'), hang: require('../../../assets/deck/hang-lb25.webp'), flat: require('../../../assets/deck/flat-lb25.webp'), front: require('../../../assets/deck/front-lb25.webp') },
    '10': { t: 0.225, src: require('../../../assets/deck/plate-lb10.webp'), hang: require('../../../assets/deck/hang-lb10.webp'), flat: require('../../../assets/deck/flat-lb10.webp'), front: require('../../../assets/deck/front-lb10.webp') },
    '5': { t: 0.2098, src: require('../../../assets/deck/plate-lb5.webp'), hang: require('../../../assets/deck/hang-lb5.webp'), flat: require('../../../assets/deck/flat-lb5.webp'), front: require('../../../assets/deck/front-lb5.webp') },
    '2.5': { t: 0.1946, src: require('../../../assets/deck/plate-lb2-5.webp'), hang: require('../../../assets/deck/hang-lb2-5.webp'), flat: require('../../../assets/deck/flat-lb2-5.webp'), front: require('../../../assets/deck/front-lb2-5.webp') },
  },
};

/** The first position of each movement (of pull-ups and rows the top), the one a hold is held in where that is another, the movement itself for the
 *  two that move, and the first two again with a weight in their arms where that is how it is carried. */
export const MOVES: Record<Movement, { first: Shot; held?: Shot; reps?: Shot; loaded?: Shot; loadedHeld?: Shot }> = {
  pullup: {
    first: { src: require('../../../assets/deck/pullup.webp'), w: 1.116, h: 1.591, belt: { src: require('../../../assets/deck/pullup-belt.webp'), at: [[0.494, 0.4415]] } },
  },
  chinup: {
    first: { src: require('../../../assets/deck/chinup.webp'), w: 1.116, h: 1.593, belt: { src: require('../../../assets/deck/chinup-belt.webp'), at: [[0.4887, 0.4466]] } },
  },
  lever: {
    first: { src: require('../../../assets/deck/lever.webp'), w: 1.614, h: 0.721, lies: 'right', on: { pose: 'flat', at: [[0.5895, 0.6372, 0.0]], step: [0, -0.996] } },
  },
  dip: {
    first: { src: require('../../../assets/deck/dip.webp'), w: 0.946, h: 1.396, belt: { src: require('../../../assets/deck/dip-belt.webp'), at: [[0.4528, 0.5423]] } },
    reps: { src: require('../../../assets/deck/dip-reps.webp'), w: 0.975, h: 1.58, n: 13, belt: { src: require('../../../assets/deck/dip-reps-belt.webp'), at: [[0.4394, 0.4792], [0.4407, 0.4831], [0.4439, 0.4935], [0.4488, 0.5094], [0.455, 0.5292], [0.4622, 0.5518], [0.4701, 0.5757], [0.4779, 0.5997], [0.4856, 0.6223], [0.4924, 0.6421], [0.4979, 0.6581], [0.5014, 0.6686], [0.5028, 0.6724]] } },
  },
  benchdip: {
    first: { src: require('../../../assets/deck/benchdip.webp'), w: 1.457, h: 1.443, on: { pose: 'flat', at: [[0.3705, 0.5872, -32.7]], step: [0, -0.895] } },
  },
  pushup: {
    first: { src: require('../../../assets/deck/pushup.webp'), w: 1.432, h: 0.765, lies: 'left', on: { pose: 'flat', at: [[0.279, 0.1167, 15.8]], step: [0, -0.997] } },
    reps: { src: require('../../../assets/deck/pushup-reps.webp'), w: 1.499, h: 0.765, n: 13, lies: 'left', on: { pose: 'flat', at: [[0.3109, 0.1167, 15.8], [0.3096, 0.1236, 15.5], [0.3061, 0.1427, 14.9], [0.3011, 0.1716, 13.9], [0.295, 0.208, 12.7], [0.2887, 0.2497, 11.3], [0.2826, 0.2941, 9.8], [0.2771, 0.3385, 8.3], [0.2723, 0.3808, 6.8], [0.2687, 0.418, 5.6], [0.266, 0.4476, 4.6], [0.2645, 0.4662, 3.9], [0.2639, 0.4733, 3.6]], step: [0, -0.997] } },
  },
  climber: {
    first: { src: require('../../../assets/deck/climber.webp'), w: 1.449, h: 0.697, lies: 'left', on: { pose: 'flat', at: [[0.2779, 0.1042, 14.0]], step: [0, -0.996] } },
    held: { src: require('../../../assets/deck/climber-held.webp'), w: 1.344, h: 0.657, lies: 'left', on: { pose: 'flat', at: [[0.299, 0.0558, 9.0]], step: [0, -0.989] } },
  },
  plank: {
    first: { src: require('../../../assets/deck/plank.webp'), w: 1.519, h: 0.516, lies: 'left', on: { pose: 'flat', at: [[0.2856, 0.0655, 7.1]], step: [0, -0.985] } },
  },
  sideplank: {
    first: { src: require('../../../assets/deck/sideplank.webp'), w: 1.507, h: 1.27, lies: 'left', on: { pose: 'flat', at: [[0.4255, 0.5067, 6.5]], step: [0, -0.984] } },
    held: { src: require('../../../assets/deck/sideplank-held.webp'), w: 1.477, h: 1.286, lies: 'left', on: { pose: 'flat', at: [[0.4366, 0.534, 12.4]], step: [0, -0.994] } },
  },
  pike: {
    first: { src: require('../../../assets/deck/pike.webp'), w: 1.217, h: 1.083, lies: 'left', on: { pose: 'flat', at: [[0.4171, 0.3448, -51.2]], step: [0, -0.835] } },
  },
  handstand: {
    first: { src: require('../../../assets/deck/handstand.webp'), w: 0.658, h: 2.004 },
  },
  crunch: {
    first: { src: require('../../../assets/deck/crunch.webp'), w: 1.384, h: 0.563, lies: 'right' },
    loaded: { src: require('../../../assets/deck/crunch-loaded.webp'), w: 1.312, h: 0.563, lies: 'right', on: { pose: 'flat', at: [[0.6918, 0.2674, 0.0]], step: [0, -0.969], over: require('../../../assets/deck/crunch-loaded-over.webp') } },
  },
  situp: {
    first: { src: require('../../../assets/deck/situp.webp'), w: 1.401, h: 0.56, lies: 'right' },
    loaded: { src: require('../../../assets/deck/situp-loaded.webp'), w: 1.329, h: 0.56, lies: 'right', on: { pose: 'flat', at: [[0.6959, 0.258, 0.0]], step: [0, -0.969], over: require('../../../assets/deck/situp-loaded-over.webp') } },
  },
  lyingleg: {
    first: { src: require('../../../assets/deck/lyingleg.webp'), w: 1.576, h: 0.484, lies: 'right', on: { pose: 'flat', at: [[0.597, 0.2918, 0.0]], step: [0, -0.969] } },
    held: { src: require('../../../assets/deck/lyingleg-held.webp'), w: 1.009, h: 1.176, on: { pose: 'flat', at: [[0.3761, 0.7309, 0.0]], step: [0, -0.969] } },
  },
  vsit: {
    first: { src: require('../../../assets/deck/vsit.webp'), w: 1.519, h: 0.596, lies: 'right' },
    held: { src: require('../../../assets/deck/vsit-held.webp'), w: 1.021, h: 0.864, lies: 'right' },
    loaded: { src: require('../../../assets/deck/vsit-loaded.webp'), w: 1.519, h: 0.597, lies: 'right', on: { pose: 'flat', at: [[0.7308, 0.353, -20.5]], step: [0, -0.907], over: require('../../../assets/deck/vsit-loaded-over.webp') } },
    loadedHeld: { src: require('../../../assets/deck/vsit-loaded-held.webp'), w: 1.015, h: 0.863, lies: 'right', on: { pose: 'flat', at: [[0.6885, 0.4641, -65.6]], step: [0, -0.824], over: require('../../../assets/deck/vsit-loaded-held-over.webp') } },
  },
  bridge: {
    first: { src: require('../../../assets/deck/bridge.webp'), w: 1.236, h: 0.567, lies: 'right', on: { pose: 'flat', at: [[0.4836, 0.3961, 0.0]], step: [0, -0.969] } },
    held: { src: require('../../../assets/deck/bridge-held.webp'), w: 1.234, h: 0.63, lies: 'right', on: { pose: 'flat', at: [[0.5783, 0.1226, 27.6]], step: [0, -0.998] } },
  },
  superman: {
    first: { src: require('../../../assets/deck/superman.webp'), w: 1.956, h: 0.519, lies: 'left', on: { pose: 'flat', at: [[0.383, 0.3543, 0.0]], step: [0, -0.969] } },
    held: { src: require('../../../assets/deck/superman-held.webp'), w: 1.909, h: 0.636, lies: 'left', on: { pose: 'flat', at: [[0.4064, 0.5306, 20.2]], step: [0, -1.0] } },
  },
  birddog: {
    first: { src: require('../../../assets/deck/birddog.webp'), w: 1.247, h: 0.753, lies: 'left', on: { pose: 'flat', at: [[0.3152, 0.1051, -0.9]], step: [0, -0.967] } },
    held: { src: require('../../../assets/deck/birddog-held.webp'), w: 1.917, h: 0.823, lies: 'left', on: { pose: 'flat', at: [[0.3652, 0.1823, -0.9]], step: [0, -0.967] } },
  },
  catcow: {
    first: { src: require('../../../assets/deck/catcow.webp'), w: 1.223, h: 0.78, lies: 'left', on: { pose: 'flat', at: [[0.3225, 0.1005, 11.9]], step: [0, -0.993] } },
    held: { src: require('../../../assets/deck/catcow-held.webp'), w: 1.169, h: 0.757, lies: 'left', on: { pose: 'flat', at: [[0.2479, 0.2137, -33.1]], step: [0, -0.872] } },
  },
  child: {
    first: { src: require('../../../assets/deck/child.webp'), w: 1.323, h: 0.641, lies: 'left', on: { pose: 'flat', at: [[0.5155, 0.1595, -7.2]], step: [0, -0.949] } },
  },
  cobra: {
    first: { src: require('../../../assets/deck/cobra.webp'), w: 1.437, h: 0.814, lies: 'left' },
  },
  sidelying: {
    first: { src: require('../../../assets/deck/sidelying.webp'), w: 1.787, h: 0.589, lies: 'left', on: { pose: 'flat', at: [[0.4833, 0.198, 1.5]], step: [0, -0.973] } },
    held: { src: require('../../../assets/deck/sidelying-held.webp'), w: 1.786, h: 1.111, lies: 'left', on: { pose: 'flat', at: [[0.4841, 0.5514, 1.5]], step: [0, -0.973] } },
  },
  squat: {
    first: { src: require('../../../assets/deck/squat.webp'), w: 0.561, h: 1.683 },
    held: { src: require('../../../assets/deck/squat-held.webp'), w: 0.748, h: 1.141 },
    loaded: { src: require('../../../assets/deck/squat-loaded.webp'), w: 0.532, h: 1.688, on: { pose: 'front', at: [[0.4204, 0.2843, 0]], step: [-0.6243, 0.1195], over: require('../../../assets/deck/squat-loaded-over.webp') } },
    loadedHeld: { src: require('../../../assets/deck/squat-loaded-held.webp'), w: 0.679, h: 1.145, on: { pose: 'front', at: [[0.4684, 0.4326, 0]], step: [-0.4785, 0.704], over: require('../../../assets/deck/squat-loaded-held-over.webp') } },
  },
  jump: {
    first: { src: require('../../../assets/deck/jump.webp'), w: 0.728, h: 1.226 },
    loaded: { src: require('../../../assets/deck/jump-loaded.webp'), w: 0.591, h: 1.232, on: { pose: 'front', at: [[0.3939, 0.3934, 0]], step: [-0.4785, 0.704], over: require('../../../assets/deck/jump-loaded-over.webp') } },
  },
  lunge: {
    first: { src: require('../../../assets/deck/lunge.webp'), w: 0.903, h: 1.619 },
    held: { src: require('../../../assets/deck/lunge-held.webp'), w: 0.933, h: 1.321 },
    loaded: { src: require('../../../assets/deck/lunge-loaded.webp'), w: 0.764, h: 1.63, on: { pose: 'front', at: [[0.2941, 0.2947, 0]], step: [-0.6238, 0.1368], over: require('../../../assets/deck/lunge-loaded-over.webp') } },
    loadedHeld: { src: require('../../../assets/deck/lunge-loaded-held.webp'), w: 0.804, h: 1.332, on: { pose: 'front', at: [[0.3286, 0.3607, 0]], step: [-0.6238, 0.1368], over: require('../../../assets/deck/lunge-loaded-held-over.webp') } },
  },
  sidelunge: {
    first: { src: require('../../../assets/deck/sidelunge.webp'), w: 1.015, h: 1.506 },
    held: { src: require('../../../assets/deck/sidelunge-held.webp'), w: 1.068, h: 1.186 },
    loaded: { src: require('../../../assets/deck/sidelunge-loaded.webp'), w: 0.888, h: 1.523, on: { pose: 'front', at: [[0.4067, 0.3225, 0]], step: [-0.6152, 0.2562], over: require('../../../assets/deck/sidelunge-loaded-over.webp') } },
    loadedHeld: { src: require('../../../assets/deck/sidelunge-loaded-held.webp'), w: 0.966, h: 1.198, on: { pose: 'front', at: [[0.6339, 0.4181, 0]], step: [-0.5179, 0.6262], over: require('../../../assets/deck/sidelunge-loaded-held-over.webp') } },
  },
  stand: {
    first: { src: require('../../../assets/deck/stand.webp'), w: 0.519, h: 1.674 },
    loaded: { src: require('../../../assets/deck/stand-loaded.webp'), w: 0.536, h: 1.68, on: { pose: 'front', at: [[0.4224, 0.2843, 0]], step: [-0.6246, 0.1022], over: require('../../../assets/deck/stand-loaded-over.webp') } },
  },
  hinge: {
    first: { src: require('../../../assets/deck/hinge.webp'), w: 0.458, h: 1.67 },
    held: { src: require('../../../assets/deck/hinge-held.webp'), w: 0.824, h: 1.1 },
    loaded: { src: require('../../../assets/deck/hinge-loaded.webp'), w: 0.532, h: 1.671, on: { pose: 'front', at: [[0.4189, 0.2874, 0]], step: [-0.6238, 0.1368], over: require('../../../assets/deck/hinge-loaded-over.webp') } },
    loadedHeld: { src: require('../../../assets/deck/hinge-loaded-held.webp'), w: 0.677, h: 1.091, on: { pose: 'front', at: [[0.4423, 0.2935, 0]], step: [-0.0869, 0.9962], over: require('../../../assets/deck/hinge-loaded-held-over.webp') } },
  },
  run: {
    first: { src: require('../../../assets/deck/run.webp'), w: 0.733, h: 1.718 },
    loaded: { src: require('../../../assets/deck/run-loaded.webp'), w: 0.638, h: 1.707, on: { pose: 'front', at: [[0.4062, 0.2884, 0]], step: [-0.6132, 0.273], over: require('../../../assets/deck/run-loaded-over.webp') } },
  },
  row: {
    first: { src: require('../../../assets/deck/row.webp'), w: 1.361, h: 1.251, lies: 'right', on: { pose: 'flat', at: [[0.563, 0.3153, -35.7]], step: [0, -0.887] } },
  },
  press: {
    first: { src: require('../../../assets/deck/press.webp'), w: 0.597, h: 1.678 },
    held: { src: require('../../../assets/deck/press-held.webp'), w: 0.57, h: 1.964 },
  },
  pullapart: {
    first: { src: require('../../../assets/deck/pullapart.webp'), w: 0.747, h: 1.675 },
    held: { src: require('../../../assets/deck/pullapart-held.webp'), w: 1.44, h: 1.675 },
  },
  lateral: {
    first: { src: require('../../../assets/deck/lateral.webp'), w: 0.573, h: 1.675 },
    held: { src: require('../../../assets/deck/lateral-held.webp'), w: 1.477, h: 1.675 },
  },
  jack: {
    first: { src: require('../../../assets/deck/jack.webp'), w: 0.591, h: 1.674 },
  },
  bandrow: {
    first: { src: require('../../../assets/deck/bandrow.webp'), w: 0.768, h: 1.655 },
  },
  sit: {
    first: { src: require('../../../assets/deck/sit.webp'), w: 1.07, h: 1.022, lies: 'right' },
    held: { src: require('../../../assets/deck/sit-held.webp'), w: 1.015, h: 0.584, lies: 'left' },
    loaded: { src: require('../../../assets/deck/sit-loaded.webp'), w: 1.062, h: 1.025, lies: 'right', on: { pose: 'flat', at: [[0.7057, 0.4531, -94.2]], step: [0, -0.85], over: require('../../../assets/deck/sit-loaded-over.webp') } },
    loadedHeld: { src: require('../../../assets/deck/sit-loaded-held.webp'), w: 1.018, h: 0.585, lies: 'left', on: { pose: 'flat', at: [[0.5807, 0.5158, -156.5]], step: [0, -1.0], over: require('../../../assets/deck/sit-loaded-held-over.webp') } },
  },
};
