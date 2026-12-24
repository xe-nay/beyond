// Which movement the athlete on the workout card makes for an exercise done with the body or a band: one of the
// drawn movements, by the exercise's name first and by what it works where the name says nothing. The drawings
// are in components/deck/pictures.ts.
import { regionRoles } from './taxonomy.ts';
import type { Exercise, Region } from './types.ts';

export type Movement =
  /** Still, at the top: he is never shown hanging with straight arms, whatever is done on the bar. */
  | 'pullup' | 'chinup'
  | 'lever' | 'dip' | 'benchdip'
  /** At the top as well. */
  | 'row'
  | 'pushup' | 'plank' | 'sideplank' | 'climber' | 'pike' | 'handstand'
  | 'crunch' | 'situp' | 'lyingleg' | 'vsit' | 'bridge' | 'superman' | 'birddog' | 'catcow' | 'child' | 'cobra' | 'sidelying' | 'sit'
  | 'squat' | 'jump' | 'lunge' | 'sidelunge' | 'stand' | 'hinge' | 'run' | 'jack'
  | 'press' | 'pullapart' | 'lateral' | 'bandrow';

/** Where in the movement (0 its start, 1 its end) a hold is held. */
interface Shown {
  move: Movement; hold: number;
  /** Its reps are drawn moving: only the exercises the movement was made for, never a variant done another way. */
  moves: boolean;
}

// In order: the first that fits. `hold` is left out where a hold is the start of the movement.
const RULES: [RegExp, Movement, number?][] = [
  // Hanging from a bar or rings, and on dip bars.
  [/front lever|back lever|human flag/, 'lever'],
  [/dragon flag/, 'lyingleg', 1],
  [/mountain pose|leg swing|front leg raises/, 'stand'],
  [/hip flexion with/, 'run'],
  [/captain|chair (knee|leg) raise|ring l-sit/, 'dip'],
  [/chin-up|close-grip pull|gorilla chin|commando|flexed arm hang/, 'chinup'],
  [/pull ?-?ups?\b|pullups?\b|muscle ?-?ups?|dead hang|scapular pull|hanging|toes to bar/, 'pullup'],
  [/bench dips|dip hold on bench|crab dips|reverse plank dips/, 'benchdip'],
  [/\bdips?\b|ring support/, 'dip'],
  [/face pull|inverted row|ring row|trx row|trx (bicep|y-fly)/, 'row'],
  // Bands held in the hands, standing. One stretched behind for pressing and rowing.
  [/overhead press|shoulder press|skull crusher|overhead triceps|speed band|triceps extension|towel|triceps stretch|lat stretch|bicep curl/, 'press', 1],
  [/pull apart|back flyes|cross over|external rotation|internal rotation|(banded|bench|doorway) chest stretch|cross-body shoulder|rear delt stretch|shoulder stretch|biceps|front deltoid|chest squeezes/, 'pullapart', 1],
  [/lateral raise|upright row/, 'lateral', 1],
  [/standing row|pallof|bench press - with bands|shadow boxing/, 'bandrow'],
  // On the hands.
  [/handstand/, 'handstand'],
  [/crow pose|planche|push ?-?ups? to side|isometric wipers/, 'pushup'],
  [/side (plank|bridge)|copenhagen|trx side|pilates side bend/, 'sideplank', 1],
  [/pike push|downward|dolphin|inchworm|pyramid|ankle stretch$/, 'pike'],
  [/knee tuck jump/, 'jump'],
  [/mountain climber|bear crawl|spider(man)?|knee tuck|knee drive|groiners|plank knee|burpee|world's greatest|lizard/, 'climber', 1],
  [/high plank|pilates leg pull front|push ?-?ups?\b|pushups|chest press|body tricep press|body-up/, 'pushup'],
  [/reverse (plank|tabletop)|leg pull back/, 'bridge', 1],
  [/bear plank|bird-?\s?dog|fire hydrant|kickback|rear leg raises|kneeling side kick|all fours/, 'birddog', 1],
  [/plank/, 'plank'],
  // On the back.
  [/bridge|hip thrust|butt lift|hip lift|bent-knee hip raise|bottoms up|butt-ups|camel|trx hamstring curl/, 'bridge', 1],
  [/lying leg raise|flat bench lying|flutter|scissor kicks|six inch|leg pull-in|hip raise|reverse crunch|windshield|legs-up|shoulderstand|plow|roll over|happy baby|knee-to-chest|lying (glute|crossover)|supine spinal|hamstring stretch$|90\/90 hamstring|dead bug|leg lift$/, 'lyingleg', 1],
  [/hollow|v-?\s?ups?\b|v-sit|\bl sit|boat pose|jackknife|cocoon|russian|seated leg tucks|seated flat bench/, 'vsit', 1],
  [/sit-?\s?ups?\b|elbow to knee|frog sit|roll down/, 'situp'],
  [/crunch|heel touch|toe touchers|oblique|isometric neck|chin tuck|corpse|lower back curl|reclined|fish pose|vacuum/, 'crunch', 0],
  // On the front, on hands and knees, on the side.
  [/superman|locust|back extension|hyperextension|prone|bow pose|thoracic bridge/, 'superman', 1],
  [/cobra|sphinx|upward/, 'cobra'],
  [/cat stretch|cat-cow|wrist stretch/, 'catcow', 1],
  [/child|puppy|thread the needle|frog stretch|bench lat/, 'child'],
  [/side-?\s?lying|clamshell|side leg raises|lying quad/, 'sidelying', 1],
  // Sitting.
  [/seated|butterfly|pigeon|cow face|hero pose|easy pose|head-to-knee|90\/90|pilates (saw|spine)|figure-4|straddle/, 'sit', 1],
  // On the feet.
  [/jumping jack|star jump/, 'jack'],
  [/jump|bound|butt kick|plyo lunge|skipping/, 'jump'],
  [/running|walking$|high knees|heel flicks|sprints|knee raise$/, 'run'],
  [/cossack|side lunge|lateral walk|sumo walk|monster walk|standing adductor|adductor stretch|wide-legged|side angle/, 'sidelunge', 1],
  [/lunge|split squat|bulgarian|couch|step ?-?ups?|warrior i\b|warrior ii\b|hip flexor|shrimp|kneeling hip thrust|quad stretch|standing split/, 'lunge', 1],
  [/squat|chair pose|wall sit|garland|sissy|nordic|terminal knee|eagle/, 'squat', 1],
  [/good morning|deadlift|rdl|pull-through|forward fold|warrior iii|half moon|triangle|glute ham|half lift|leg curl/, 'hinge', 1],
  [/side bend|torso twist/, 'lateral', 1],
];
/** The push-up and the dip themselves, with or without added weight. */
const DRAWN = /^(weighted )?(push[- ]?ups?|(chest )?dips)$/;
/** By the first muscle group worked, for a name that says nothing. */
const BY_REGION: Partial<Record<Region, Movement>> = {
  chest: 'pushup', triceps: 'pushup', 'upper-back': 'bandrow', biceps: 'bandrow', deltoids: 'press', abs: 'crunch', obliques: 'crunch',
  'lower-back': 'superman', quadriceps: 'squat', hamstring: 'hinge', gluteal: 'stand', adductors: 'stand',
};

export function movementOf(e: Exercise): Shown {
  const name = e.name.toLowerCase(), rule = RULES.find(([says]) => says.test(name));
  if (rule) return { move: rule[1], hold: rule[2] ?? 0, moves: DRAWN.test(name) };
  const main = [...regionRoles(e)].find(([, role]) => role === 'primary')?.[0];
  return { move: (main && BY_REGION[main]) ?? 'stand', hold: 0, moves: false };
}
