// Made with the pictures in assets/deck, from the same 3D scenes: don't edit by hand. Sizes are in units (a full plate's radius) for the
// weights and in metres for the athlete.
import type { Movement } from '../../domain/movement';
import type { Unit } from '../../domain/types';

/** A picture, how wide and high it is. */
export interface Pic { src: number; w: number; h: number }
/** A movement: its `n` frames side by side, from its start to its end, each `w` × `h`. */
interface Move extends Pic {
  n: number;
  /** Where the floor under the athlete is, from the picture's top (0 to 1); null where they hang. */
  floor: number | null;
  /** The dip belt on its own frames, and where its weights hang from in each. */
  belt?: { src: number; at: [number, number][] };
}

export const PIECES = {
  barBack: { src: require('../../../assets/deck/bar-back.webp'), w: 9, h: 1.7 },
  barFront: { src: require('../../../assets/deck/bar-front.webp'), w: 5, h: 1 },
  barEnd: { src: require('../../../assets/deck/bar-end.webp'), w: 0.8, h: 0.8 },
  clamp: { src: require('../../../assets/deck/clamp.webp'), w: 0.9, h: 1.1 },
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

/** Each plate: how thick it is, on the bar and hanging from a belt. Both pictures carry its weight. */
export const PLATE_PICS: Record<Unit, Record<string, { t: number; src: number; hang: number }>> = {
  kg: {
    '25': { t: 0.32, src: require('../../../assets/deck/plate-kg25.webp'), hang: require('../../../assets/deck/hang-kg25.webp') },
    '20': { t: 0.301, src: require('../../../assets/deck/plate-kg20.webp'), hang: require('../../../assets/deck/hang-kg20.webp') },
    '15': { t: 0.2782, src: require('../../../assets/deck/plate-kg15.webp'), hang: require('../../../assets/deck/hang-kg15.webp') },
    '10': { t: 0.2554, src: require('../../../assets/deck/plate-kg10.webp'), hang: require('../../../assets/deck/hang-kg10.webp') },
    '5': { t: 0.225, src: require('../../../assets/deck/plate-kg5.webp'), hang: require('../../../assets/deck/hang-kg5.webp') },
    '2.5': { t: 0.2098, src: require('../../../assets/deck/plate-kg2-5.webp'), hang: require('../../../assets/deck/hang-kg2-5.webp') },
    '2': { t: 0.206, src: require('../../../assets/deck/plate-kg2.webp'), hang: require('../../../assets/deck/hang-kg2.webp') },
    '1.5': { t: 0.1984, src: require('../../../assets/deck/plate-kg1-5.webp'), hang: require('../../../assets/deck/hang-kg1-5.webp') },
    '1.25': { t: 0.1946, src: require('../../../assets/deck/plate-kg1-25.webp'), hang: require('../../../assets/deck/hang-kg1-25.webp') },
    '1': { t: 0.187, src: require('../../../assets/deck/plate-kg1.webp'), hang: require('../../../assets/deck/hang-kg1.webp') },
    '0.5': { t: 0.1794, src: require('../../../assets/deck/plate-kg0-5.webp'), hang: require('../../../assets/deck/hang-kg0-5.webp') },
  },
  lb: {
    '45': { t: 0.32, src: require('../../../assets/deck/plate-lb45.webp'), hang: require('../../../assets/deck/hang-lb45.webp') },
    '35': { t: 0.301, src: require('../../../assets/deck/plate-lb35.webp'), hang: require('../../../assets/deck/hang-lb35.webp') },
    '25': { t: 0.2706, src: require('../../../assets/deck/plate-lb25.webp'), hang: require('../../../assets/deck/hang-lb25.webp') },
    '10': { t: 0.225, src: require('../../../assets/deck/plate-lb10.webp'), hang: require('../../../assets/deck/hang-lb10.webp') },
    '5': { t: 0.2098, src: require('../../../assets/deck/plate-lb5.webp'), hang: require('../../../assets/deck/hang-lb5.webp') },
    '2.5': { t: 0.1946, src: require('../../../assets/deck/plate-lb2-5.webp'), hang: require('../../../assets/deck/hang-lb2-5.webp') },
  },
};

export const MOVES: Record<Movement, Move> = {
  pullup: { src: require('../../../assets/deck/pullup.webp'), w: 1.5, h: 2.0, n: 13, floor: null, belt: { src: require('../../../assets/deck/pullup-belt.webp'), at: [[0.4655, 0.6041], [0.4661, 0.5995], [0.4677, 0.5865], [0.4701, 0.567], [0.4731, 0.5425], [0.4766, 0.5147], [0.4804, 0.4854], [0.4842, 0.456], [0.4878, 0.4283], [0.491, 0.4039], [0.4936, 0.3845], [0.4953, 0.3717], [0.4959, 0.367]] } },
  chinup: { src: require('../../../assets/deck/chinup.webp'), w: 1.5, h: 2.0, n: 13, floor: null, belt: { src: require('../../../assets/deck/chinup-belt.webp'), at: [[0.4655, 0.6041], [0.466, 0.5994], [0.4674, 0.5862], [0.4695, 0.5664], [0.4722, 0.5415], [0.4753, 0.5133], [0.4786, 0.4835], [0.4819, 0.4536], [0.4851, 0.4255], [0.488, 0.4007], [0.4902, 0.381], [0.4918, 0.3679], [0.4923, 0.3632]] } },
  kneeraise: { src: require('../../../assets/deck/kneeraise.webp'), w: 1.7, h: 2.28, n: 9, floor: null },
  legraise: { src: require('../../../assets/deck/legraise.webp'), w: 1.8, h: 2.16, n: 13, floor: null },
  lever: { src: require('../../../assets/deck/lever.webp'), w: 2.2, h: 1.0, n: 1, floor: null },
  dip: { src: require('../../../assets/deck/dip.webp'), w: 1.5, h: 1.88, n: 13, floor: null, belt: { src: require('../../../assets/deck/dip-belt.webp'), at: [[0.4454, 0.4412], [0.4462, 0.4443], [0.4483, 0.4531], [0.4515, 0.4664], [0.4555, 0.4831], [0.4602, 0.502], [0.4652, 0.5221], [0.4703, 0.5422], [0.4752, 0.5611], [0.4796, 0.5778], [0.4832, 0.5911], [0.4855, 0.5999], [0.4864, 0.6031]] } },
  benchdip: { src: require('../../../assets/deck/benchdip.webp'), w: 1.9, h: 1.75, n: 9, floor: 0.916 },
  pushup: { src: require('../../../assets/deck/pushup.webp'), w: 2.1, h: 1.0, n: 13, floor: 0.791 },
  climber: { src: require('../../../assets/deck/climber.webp'), w: 2.1, h: 1.05, n: 9, floor: 0.832 },
  plank: { src: require('../../../assets/deck/plank.webp'), w: 2.1, h: 1.0, n: 9, floor: 0.752 },
  sideplank: { src: require('../../../assets/deck/sideplank.webp'), w: 2.1, h: 1.65, n: 9, floor: 0.753 },
  pike: { src: require('../../../assets/deck/pike.webp'), w: 1.8, h: 1.25, n: 9, floor: 0.857 },
  handstand: { src: require('../../../assets/deck/handstand.webp'), w: 1.3, h: 2.2, n: 9, floor: 0.953 },
  crunch: { src: require('../../../assets/deck/crunch.webp'), w: 1.9, h: 1.05, n: 9, floor: 0.795 },
  situp: { src: require('../../../assets/deck/situp.webp'), w: 1.9, h: 1.25, n: 13, floor: 0.826 },
  lyingleg: { src: require('../../../assets/deck/lyingleg.webp'), w: 2.2, h: 1.5, n: 9, floor: 0.804 },
  vsit: { src: require('../../../assets/deck/vsit.webp'), w: 2.1, h: 1.25, n: 9, floor: 0.81 },
  bridge: { src: require('../../../assets/deck/bridge.webp'), w: 1.8, h: 1.0, n: 9, floor: 0.771 },
  superman: { src: require('../../../assets/deck/superman.webp'), w: 2.4, h: 1.05, n: 9, floor: 0.721 },
  birddog: { src: require('../../../assets/deck/birddog.webp'), w: 2.2, h: 1.2, n: 9, floor: 0.791 },
  catcow: { src: require('../../../assets/deck/catcow.webp'), w: 1.6, h: 1.05, n: 9, floor: 0.814 },
  child: { src: require('../../../assets/deck/child.webp'), w: 1.7, h: 0.85, n: 1, floor: 0.705 },
  cobra: { src: require('../../../assets/deck/cobra.webp'), w: 2.0, h: 1.1, n: 1, floor: 0.817 },
  sidelying: { src: require('../../../assets/deck/sidelying.webp'), w: 2.4, h: 1.3, n: 9, floor: 0.768 },
  squat: { src: require('../../../assets/deck/squat.webp'), w: 1.4, h: 1.95, n: 13, floor: 0.928 },
  jump: { src: require('../../../assets/deck/jump.webp'), w: 1.5, h: 2.55, n: 13, floor: 0.952 },
  lunge: { src: require('../../../assets/deck/lunge.webp'), w: 1.6, h: 1.85, n: 13, floor: 0.93 },
  sidelunge: { src: require('../../../assets/deck/sidelunge.webp'), w: 1.7, h: 1.75, n: 9, floor: 0.931 },
  stand: { src: require('../../../assets/deck/stand.webp'), w: 1.3, h: 1.95, n: 9, floor: 0.949 },
  hinge: { src: require('../../../assets/deck/hinge.webp'), w: 1.6, h: 1.9, n: 9, floor: 0.939 },
  run: { src: require('../../../assets/deck/run.webp'), w: 1.4, h: 2.0, n: 9, floor: 0.948 },
  row: { src: require('../../../assets/deck/row.webp'), w: 2.3, h: 1.35, n: 13, floor: 0.9 },
  press: { src: require('../../../assets/deck/press.webp'), w: 1.3, h: 2.3, n: 9, floor: 0.945 },
  pullapart: { src: require('../../../assets/deck/pullapart.webp'), w: 1.7, h: 1.95, n: 9, floor: 0.948 },
  lateral: { src: require('../../../assets/deck/lateral.webp'), w: 1.7, h: 1.95, n: 9, floor: 0.948 },
  jack: { src: require('../../../assets/deck/jack.webp'), w: 1.6, h: 2.3, n: 13, floor: 0.944 },
  bandrow: { src: require('../../../assets/deck/bandrow.webp'), w: 1.4, h: 1.95, n: 9, floor: 0.948 },
  sit: { src: require('../../../assets/deck/sit.webp'), w: 1.9, h: 1.2, n: 9, floor: 0.823 },
};
