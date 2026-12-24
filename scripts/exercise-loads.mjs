// What the sources get wrong or leave out about how an exercise is loaded and counted. Both list parallel bar dips, one-arm
// chin-ups, stretches and jumps as done with "other" equipment, and Smith machine lifts under "machine".
//
// `load` is only written where the equipment does not say it by itself (see loadKind in src/catalog.ts):
// - body: the body is the load, whatever it is done on (a stability ball, a dome, straps)
// - help: a machine that takes weight off the body: its number is what it helps with
// - plates: a machine loaded with plates, not a stack
// - thing: an object or a machine without a weight stack (a sled, a stone, a medicine ball, a bike)

/** Equipment by name, where the source says another; the first that fits. */
const EQUIPMENT = [
  [/^(smith|decline smith)/, 'smith', ['machine', 'barbell']],
  [/^trap bar deadlift$/, 'trap-bar', ['other']],
  [/^axle deadlift$/, 'barbell', ['other']],
  [/^(pec deck|rowing machine|skierg|stair climber)$/, 'machine', ['other']],
  [/plate (raise|twist|curls|hand squeeze|neck resistance)|^wrist roller$/, 'plate', ['other']],
  [/^medicine ball|^wall ball$/, 'ball', ['other']],
  [/band hamstring curl|with bands$/, 'band', ['other']],
  [/^(dips - chest version|parallel bar dip|weighted bench dip|gironda sternum chins|kipping muscle up|mixed grip chin|one arm chin-up|one handed hang|rocky pull-ups|side to side chins|hyperextensions|knee\/hip raise on parallel bars|nordic hamstring curl|floor glute-ham raise|suspended|inverted row|bodyweight|weighted squat|otis-up)/, 'bodyweight', ['other']],
];

const THING = {
  other: /smr$|atlas|sled|drag\b|prowler|car deadlift|^chain|circus bell|conan|crucifix|farmer|heavy bag|^keg|^log lift|rickshaw|sandbag|sledgehammer|tire flip|yoke|battling|head harness|^bicycling/,
  ball: /medicine ball|throw|^chest push|slam|^return push|^torso rotation|^wall ball/,
  plate: /^(?!.*crunch)/,
  machine: /bike|bicycling|cycling|treadmill|elliptical|ropes?\b|rowing|skierg|stair|step mill|lunge sprint|^sled/,
};
const PLATES = /plate-loaded|^leverage|hack squat|t-bar row/;
const HELP = /assisted (pull|chin|dip)/;

/** The equipment and, where that is not enough, how it is loaded. */
export function loadOf(name, given) {
  const n = name.toLowerCase();
  const equipment = EQUIPMENT.find(([says, , from]) => from.includes(given) && says.test(n))?.[1] ?? given;
  if (equipment === 'machine') {
    if (HELP.test(n)) return { equipment, load: 'help' };
    if (PLATES.test(n)) return { equipment, load: 'plates' };
    if (/^glute ham raise$/.test(n)) return { equipment, load: 'body' };
  }
  if (THING[equipment]?.test(n)) return { equipment, load: 'thing' };
  return ['other', 'ball', 'plate'].includes(equipment) ? { equipment, load: 'body' } : { equipment };
}

// ---- counted in time, not in reps ----
/** By name, done in reps although the source calls it static or a cardio exercise. */
const REPS = /^(prone manual hamstring|burpees|lunge sprint|mountain climbers|jumping jacks|high knees|heel flicks|battle rope double slam|bench sprint|box skip|side hop-sprint)$|butt kick/;
/** By name, done for time although it is not static: carries, drags, ropes, crawls, sprints. */
const TIME = /carry$|farmer|yoke walk|conan|^sled (drag|push)|sled overhead backward walk|backward drag|sled drags|prowler|battl(e|ing) rope|^bear crawl$|spider crawl|sprints?$|skipping|carioca|jump rope|rope jumping|heel-to-toe walk|balance board|^dynamic (back|chest) stretch|^(90\/90 hamstring|leg-up hamstring stretch|lying prone quadriceps|shoulder stretch)$/;
const MACHINE = /bike|cycling|treadmill|elliptical|rowing|skierg|stair|step mill|^running$|^walking$|trail running|^skating$|jogging/;
const HARD = /lever|planche|human flag|\bl-?\s?sit|v-sit|handstand|crow pose|flexed arm|hanging tuck|copenhagen|dip hold|ring support/;

/** The seconds to start from, least and most, for an exercise that is timed; undefined for one that is counted. */
export function secondsOf({ name, category, force, equipment }) {
  const n = name.toLowerCase();
  if (REPS.test(n) || !(force === 'static' || category === 'cardio' || TIME.test(n))) return undefined;
  if (MACHINE.test(n) && (category === 'cardio' || equipment === 'machine')) return [300, 600];
  if (category === 'stretching') return [30, 60];
  return HARD.test(n) ? [10, 20] : /sprint/.test(n) ? [10, 30] : [30, 60];
}
