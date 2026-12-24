// What the workout card draws for an exercise: the weight itself, or the athlete. He makes the pull-up, the push-up,
// the plank and the dip; for everything else without a weight to draw he stands in his pose, and the exercise is shown on
// the back of the card. The pictures are in components/deck/pictures.ts.
import type { EquipmentProfile, Exercise } from './types.ts';

export type Movement =
  /** Still, at the top: he is never shown hanging with straight arms. */
  | 'pullup' | 'chinup'
  | 'pushup' | 'plank' | 'dip'
  /** Standing, one hand to the sky. */
  | 'hero';

// In order: the first that fits. A variant done in another position altogether (upside down, on the side, on a bench)
// is not that movement any more.
const RULES: [RegExp, Movement][] = [
  [/handstand|pike|side plank|reverse plank|copenhagen|(bench|crab|chair) dip|dip hold on bench|weighted bench/, 'hero'],
  [/chin-?\s?ups?\b|mixed grip chin|gorilla chin|commando|close-grip pull/, 'chinup'],
  [/pull ?-?ups?\b|pullups?\b|muscle ?-?ups?\b|sternum chins|side to side chins/, 'pullup'],
  [/\bdips?\b/, 'dip'],
  [/push ?-?ups?\b|pushups?\b|high plank/, 'pushup'],
  [/plank/, 'plank'],
];
/** The push-up and the dip themselves, with or without added weight: only they are drawn moving, never a variant. */
const DRAWN = /^(weighted )?(push[- ]?ups?|(chest )?dips)$/;

export function movementOf(e: Pick<Exercise, 'name'>): { move: Movement; moves: boolean } {
  const name = e.name.toLowerCase();
  return { move: RULES.find(([says]) => says.test(name))?.[1] ?? 'hero', moves: DRAWN.test(name) };
}

/** The athlete, a machine's own plates, or the weight as it is held, racked or stacked. `machine`: the kind of its profile, when it has one. */
export function drawnAs(load: Exercise['load'], kind: string, machine?: EquipmentProfile['kind']): 'athlete' | 'plates' | 'weight' {
  if (kind === 'bodyweight' || load === 'thing') return 'athlete';
  return kind === 'stack' && (machine ? machine === 'plates' : load === 'plates') ? 'plates' : 'weight';
}
