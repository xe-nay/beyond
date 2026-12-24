// What the sources get wrong or leave out about how an exercise is loaded. Both list parallel bar dips, one-arm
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
