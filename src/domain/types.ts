// Shared data model. Every weight is stored in kilograms; the UI converts for display.

export type Region =
  | 'chest' | 'deltoids' | 'biceps' | 'triceps' | 'forearm' | 'abs' | 'obliques'
  | 'trapezius' | 'upper-back' | 'lower-back' | 'gluteal' | 'quadriceps'
  | 'hamstring' | 'adductors' | 'calves' | 'tibialis' | 'neck';

export type Equipment =
  | 'barbell' | 'ez-bar' | 'smith' | 'trap-bar' | 'dumbbell' | 'kettlebell' | 'cable'
  | 'machine' | 'band' | 'plate' | 'ball' | 'bodyweight' | 'other';

export interface Exercise {
  id: string;
  name: string;
  src: 'r' | 'f' | 'b'; // RepDB, free-exercise-db, or written for Beyond
  category: string;
  equipment: Equipment;
  primary: Region[];
  secondary: Region[];
  muscles: string[];
  level: string;
  mechanic: string | null;
  force: string | null;
  unilateral: boolean;
  group: string | null;
  description: string;
  steps: string[];
  tips: string[];
  met: number | null;
  images: string[];
}

export type Unit = 'kg' | 'lb';
export type Goal = 'hypertrophy' | 'strength' | 'fat-loss' | 'recomposition' | 'general' | 'hybrid';
export type Experience = 'beginner' | 'intermediate' | 'advanced';

export interface Profile {
  name: string;
  unit: Unit;
  goal: Goal;
  experience: Experience;
  days: number;
  minutes: number;
  equipment: Equipment[];
  sex: 'male' | 'female' | null;
  birthYear: number | null;
  heightCm: number | null;
  onboarded: boolean;
  /** Your own weekly set targets per muscle group (radar key → sets a week); none are assumed. */
  volumeTargets?: Record<string, number>;
}

export type Cue = 'beeps' | 'letsgo' | 'drill' | 'goggins' | 'ronnie' | 'sulek';

export interface TimerSettings {
  autoStart: boolean;
  sound: boolean;
  volume: number;
  countdown: number; // seconds of beeps before the end; 0 = only the end tone
  haptics: boolean;
  cue: Cue; // what plays near the end of a rest
  defaultRest?: number; // seconds, for exercises added outside a program
  muted?: string[]; // voice clips the user removed from rotation
  pauseMusic?: boolean; // pause other audio during voice clips instead of lowering it
  voiceCoach?: boolean; // cardio: spoken phases, rounds left and pace; default on
  voiceId?: string; // the English voice the coach speaks with; default the best male one
}

export interface Prescription {
  exerciseId: string;
  sets: number;
  minReps: number;
  maxReps: number;
  rir: number;
  restSeconds: number;
  loadKg: number | null;
  warmupSets?: number;
  /** Warm-ups written out: each a share of the working weight (0.5 = 50%) and its reps. Wins over the default ramp. */
  warmups?: { share: number; reps: number; rest?: number }[];
  superset?: string;
  attachment?: string; // cable pulldowns and rows: the bar or handle (domain/attachments.ts)
  /** A drop set or rest-pause after the last working set, or after every one. */
  technique?: Technique;
  /**
   * Plan v2: each working set written out (its own reps, RIR, rest, load and extensions). When there,
   * `sets` is its length and the fields above hold the first set's values for everything that reads
   * one target per exercise.
   */
  setPlan?: SetTarget[];
  /** Plan v2: the exercise's id inside its entry (the same catalog exercise keeps one occurrence per entry). */
  occurrence?: string;
  /** Plan v2: how much the session needs it, for trimming a short session (never skipped by default). */
  priority?: 'essential' | 'high' | 'optional';
  /** Plan v2: the setup to use (bench angle, grip, machine profile), shown on the workout screen. */
  setup?: { benchAngleDeg?: number; equipmentProfileId?: string; grip?: string };
  notes?: string;
  /** Plan v2: exercises to switch to, each with why; history and loads stay separate per exercise. */
  alternatives?: { exerciseId: string; reason: string }[];
  /**
   * One side at a time (plan v2): which side starts and the rest between sides. The sides are logged
   * on one set (left and right reps and weights), as for exercises the catalog marks one-sided.
   */
  unilateral?: { startSide: 'left' | 'right' | 'weaker'; sideRestSeconds: number };
  /** How the start weight moves (domain/progressionRules): the app's RIR rule unless a training block says otherwise. */
  progression?: ProgressionRule;
}

/**
 * How an exercise progresses from session to session:
 * - rir: the app's rule (reps + RIR give the weight, double progression on top; calc.startWeight)
 * - double: same weight until every set reaches the top of the range, then the smallest step up
 * - reps: the weight stays; reps go up (for a weight step too big to take)
 * - fixed: the plan's weights and reps, nothing suggested
 */
export type ProgressionRule = 'rir' | 'double' | 'reps' | 'fixed';

/** How a planned set's weight is found. */
export type LoadPlan =
  | { mode: 'auto' } // from comparable history (the start-weight rule), else chosen on the warm-up
  | { mode: 'fixedKg'; kg: number }
  | { mode: 'relative'; ref: string; percent: number }; // a share of an earlier set's actual weight

/** One working set of a v2 plan. */
export interface SetTarget {
  id: string;
  kind: 'working' | 'topSet' | 'backOff';
  minReps: number;
  maxReps: number;
  rir: number;
  restSeconds: number;
  load: LoadPlan;
  /** Mini-sets chained to this set (drops, rest-pause, myo-reps, clusters...), in order; the normal rest comes after the last. */
  extensions?: Extension[];
  /** Seconds per rep phase, "eccentric-bottom-concentric-top" (3-1-1-0; X = as fast as you can control). Shown, kept with the set; never timed or judged by the app. */
  tempo?: string;
  /** A timed hold instead of reps (plank, isometric): the seconds to hold, a range. minReps and maxReps are then 1. */
  hold?: { minSeconds: number; maxSeconds: number };
  /** Lengthened partials: the whole set in the stretched half of the movement. */
  rom?: 'lengthenedPartial';
}

export type StepKind = 'drop' | 'restPause' | 'myoRep' | 'cluster' | 'mechanicalDrop' | 'partials';

/**
 * A step chained to one working set, done straight after it (or after a short pause):
 * - drop: a lighter weight (loadPercent of the step before), no rest
 * - restPause: the same weight after a pause
 * - myoRep: one mini-set of a myo-rep series (same weight, a few breaths); the series stops when
 *   reps fall under stopBelowReps
 * - cluster: the next bout of a cluster set (same weight, a short pause); together with the working
 *   set they are one set
 * - mechanicalDrop: an easier variation at the same weight (or loadPercent), no rest
 * - partials: lengthened partial reps added at the end, same weight, no rest
 */
export interface Extension {
  id: string;
  kind: StepKind;
  /** The weight as a share of the step before (drops; a mechanical drop may set one too). */
  loadPercent?: number;
  /** Seconds before this step: 0 for a drop, the pause for rest-pause, myo-reps and clusters. */
  restBeforeSeconds: number;
  rir: number;
  maxReps: number;
  optional: boolean;
  /** Mechanical drop: the easier variation, in words ("close grip"), and the catalog exercise when there is one. */
  variant?: string;
  variantExerciseId?: string;
  /** Myo-reps: the series ends when a mini-set gets fewer reps than this. */
  stopBelowReps?: number;
  /** A series written as one in the plan (myo-reps, cluster bouts): its id and this step's place in it. */
  series?: { id: string; n: number; of: number };
}

/** Exercises done in rounds (A1, A2...): a short transition between them, a longer rest after each round. */
export interface ExerciseGroup {
  id: string;
  type: 'superset' | 'giant' | 'circuit';
  members: string[]; // catalog exercise ids, in order
  rounds: number;
  transitionSeconds: number;
  roundRestSeconds: number;
}

/**
 * Intensity techniques that follow a working set with no or little rest:
 * - drop: lower the weight by dropPercent and go again, `count` times, close to failure.
 * - restPause: rest restSeconds (10-20 s) and do mini-sets with the same weight, `count` times.
 */
export interface Technique {
  kind: 'drop' | 'restPause';
  count: number;
  dropPercent?: number;
  restSeconds?: number;
  on: 'last' | 'all';
}

export interface ProgramDay {
  id: string;
  name: string;
  weekday: number; // 0 = Monday
  exercises: Prescription[];
}

export interface Program {
  id: string;
  name: string;
  createdAt: string;
  days: ProgramDay[];
  deloadEvery: number | null; // weeks
  notes: string[];
  from?: string; // first date it plans (YYYY-MM-DD); open when missing
  until?: string | null; // last date it plans; null or missing: ongoing
}

export interface WorkoutSet {
  id: string;
  exerciseId: string;
  reps: number;
  loadKg: number;
  rir: number | null;
  warmup: boolean;
  implements?: 1 | 2; // dumbbells or kettlebells used at once; loadKg is per implement
  attachment?: string; // cable pulldowns and rows: the bar or handle used
  sides?: { l: { kg: number; reps: number }; r: { kg: number; reps: number } }; // one-sided exercises, left and right (loadKg and reps are then the weaker side's)
  bodyKg?: number; // bodyweight exercises: the share of body weight moved, from the weight on that day (loadKg is then the added load)
  completedAt: string;
  restSeconds: number | null; // measured rest before this set
  /** A step chained to the working set before it (drop, rest-pause, myo-rep...): not compared for progression, counted apart. */
  technique?: StepKind;
  /** What the plan asked of this set when it was logged, kept even if the plan changes later. */
  target?: { setId?: string; kind?: SetTarget['kind'] | 'extension'; minReps: number; maxReps: number; rir: number; kg?: number | null; extensionId?: string; tempo?: string; holdSeconds?: [number, number]; rom?: 'lengthenedPartial'; variant?: string };
  /** The exercise's place in the workout when the same exercise is in it more than once (Prescription.occurrence). */
  instanceId?: string;
  /** A timed hold: the seconds held (reps is then 0). */
  seconds?: number;
  /** The machine or equipment profile it was done on (equipment.ts): only sets on the same one are compared. */
  profileId?: string;
  /** Effort deliberately left unrated ("?"): rir is null and nothing is assumed in its place. */
  rirUnknown?: true;
  /** Mechanical drop: the variation done. */
  variant?: string;
}

export interface Session {
  id: string;
  programId: string | null;
  dayId: string | null;
  name: string;
  date: string; // YYYY-MM-DD
  plan: Prescription[];
  sets: WorkoutSet[];
  startedAt: string | null;
  finishedAt: string | null;
  sessionRpe: number | null;
  notes: string;
  source?: 'app' | 'import';
  /** Plan v2: supersets, giant sets and circuits with their own transition and round rest. */
  groups?: ExerciseGroup[];
  /** Plan v2: what the session is for, and the time it should fit in. */
  objective?: string;
  durationTargetMinutes?: number;
  /** Optional steps skipped on purpose (extension ids, or "exerciseId" for a dropped exercise), with why. */
  skipped?: { id: string; at: string; reason?: string }[];
  /** Coach suggestions taken or dismissed during the session, for the record. */
  adjustments?: { at: string; rule: string; exerciseId: string; text: string; accepted: boolean }[];
  /** Plan v2: coach rules from the plan (domain/rules.ts); they only suggest. */
  rules?: import('./rules.ts').Rule[];
  /** Values being entered per exercise (by instance), kept so a closed app resumes exactly where it was. */
  drafts?: Record<string, { kg: number; reps: number; rir: number | null; warmup: boolean; implements: 1 | 2; workKg?: number; repsR?: number; kgR?: number; side?: 'l' | 'r'; attachment?: string; technique?: StepKind; step?: number; count?: number; pct?: number; pause?: number; chainOf?: number; rirUnknown?: boolean; seconds?: number; holdFrom?: number; addRest?: number }>;
  /** The plan as imported, before a training block adjusted it (sets, RIR, deload): blocks always start from it. */
  base?: Prescription[];
  /** The training block and week that shaped this plan. */
  block?: { id: string; week: number };
}

/**
 * A machine or piece of equipment as it is in your gym: the weights it can be set to, its settings and
 * notes. Sets logged on it keep its id, and only sets on the same profile are compared.
 */
export interface EquipmentProfile {
  id: string;
  name: string; // "Cable stack, left"
  gym?: string;
  kind: 'stack' | 'plates' | 'dumbbells' | 'fixed' | 'other';
  /** The weights it can be set to, in kg: a step from a start to an end, plus add-ons, or listed one by one. */
  weights: { from: number; to: number; step: number; addOns?: number[] } | { list: number[] };
  /** The setting names and values: seat 4, pad 2, pulley 12. */
  settings?: Record<string, string>;
  notes?: string;
  /** Out of order or taken: the app says so and offers the alternatives. */
  unavailable?: boolean;
  createdAt: string;
}

/** Which profile an exercise uses, and whether the sets logged before it was set were on it. */
export interface ProfileUse { profileId: string; includesEarlier: boolean }

/**
 * A training block over some weeks: per week a change in sets and in reps in reserve, an optional
 * deload, priorities and a progression rule. Applied only to workouts not started, always from the
 * plan as imported (Session.base), so it can be changed and applied again without stacking.
 */
export interface TrainingBlock {
  id: string;
  name: string;
  from: string; // first Monday, YYYY-MM-DD
  weeks: BlockWeek[];
  /** By exercise id: how much the block needs it; optional ones are left out in a deload week. */
  priorities: Record<string, 'essential' | 'high' | 'optional'>;
  progression: ProgressionRule;
  createdAt: string;
  appliedFrom?: string; // the date the last apply started at (earlier workouts kept as they were)
}
export interface BlockWeek { setsDelta: number; rirDelta: number; deload: boolean; note?: string }

/** A pace window in seconds per km: `fast` is the quickest allowed, `slow` the slowest (equal for one target). */
export interface PaceRange { fast: number; slow: number }

/** A setting's value or range, as a cardio machine shows it (split500 in seconds per 500 m). */
export interface CardioRange { lo: number; hi: number }
/** What is set on a cardio machine for one phase (see domain/machines.ts for which machine takes which). */
export interface MachineSettings {
  speedKmh?: CardioRange;
  inclinePct?: CardioRange;
  level?: CardioRange;
  stepsPerMin?: CardioRange;
  strideRate?: CardioRange;
  cadenceRpm?: CardioRange;
  powerW?: CardioRange;
  damper?: CardioRange;
  strokeRate?: CardioRange;
  split500?: CardioRange;
}

/**
 * One part of a session made of segments: its own time and, optionally, effort, pace and machine
 * settings, such as 10 minutes at 6% incline then 10 minutes at 10%. "recovery" only changes how it looks.
 */
export interface CardioSegment {
  seconds: number;
  kind?: 'work' | 'recovery';
  cue?: string;
  pace?: PaceRange | null;
  settings?: MachineSettings;
}

export interface IntervalPlan {
  activity: string;
  /**
   * When set, the main part of the session is these segments in order (repeated for each round, with
   * recoverySeconds between rounds) instead of work/recovery; workSeconds is then their total.
   */
  segments?: CardioSegment[];
  /** The machine (domain/machines.ts), such as "treadmill" or "stepmill"; indoors means no GPS. */
  machine?: string;
  warmupSettings?: MachineSettings;
  workSettings?: MachineSettings;
  recoverySettings?: MachineSettings;
  cooldownSettings?: MachineSettings;
  warmupSeconds: number;
  workSeconds: number;
  recoverySeconds: number;
  rounds: number;
  cooldownSeconds: number;
  workCue: string;
  recoveryCue: string;
  warmupCue?: string;
  cooldownCue?: string;
  countdown: number;
  /** Pace targets per phase. Without one, a pace written in that phase's cue ("4:30 /km") is used. */
  warmupPace?: PaceRange | null;
  workPace?: PaceRange | null;
  recoveryPace?: PaceRange | null;
  cooldownPace?: PaceRange | null;
  paceUnit?: 'km' | 'mi'; // how paces are shown and spoken
}

/** A cardio workout the user saved to reuse. */
export interface SavedCardio { id: string; name: string; plan: IntervalPlan }

export interface CardioSession {
  id: string;
  date: string;
  activity: string;
  name?: string; // from an imported plan, such as "Easy walk - 25 minutes"
  minutes: number;
  distanceKm: number | null;
  rpe: number | null;
  avgHr: number | null;
  plan: IntervalPlan | null;
  completed: boolean;
  notes: string;
}

export interface Nutrients {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  sugar?: number | null;
  fiber?: number | null;
  salt?: number | null;
  satFat?: number | null;
  micro?: Record<string, number>; // by micros.ts key, in that nutrient's unit
}

export interface Food {
  id: string; // barcode, or 'search-<code>'
  barcode: string | null;
  name: string;
  brand: string | null;
  image: string | null;
  basis: 'g' | 'ml';
  per100: Nutrients;
  servingSize: number | null; // in basis units
  servingLabel: string | null;
  nutriScore: string | null;
  nova: number | null;
  favorite: boolean;
  lastUsed: string;
  /** Typed in by the user (Create food), listed under My foods to change or delete. */
  custom?: boolean;
  /** A serving set by the user (for a product sold without one, or a different portion); it wins over the label's. */
  myServing?: { size: number; label: string | null };
}

export type Meal = 'breakfast' | 'lunch' | 'dinner' | 'snack';

export interface FoodEntry {
  id: string;
  date: string;
  meal: Meal;
  foodId: string;
  name: string;
  brand: string | null;
  image: string | null;
  amount: number; // in basis units
  basis: 'g' | 'ml';
  nutrients: Nutrients; // for the eaten amount, frozen at log time
  loggedAt: string;
  time?: string; // "HH:MM" when it was eaten, or will be: a later time is a planned meal
  /** Logged as part of a saved meal: its name. */
  from?: string;
}

/** One food of a saved meal: the amount it was saved with and its values per 100 g/ml (kept, so the meal outlives the food). */
export interface MealItem {
  foodId: string;
  name: string;
  brand: string | null;
  image: string | null;
  basis: 'g' | 'ml';
  amount: number;
  per100: Nutrients;
}

/** Foods eaten together, saved under a name to log again in one go (amounts can be changed each time). */
export interface SavedMeal {
  id: string;
  name: string;
  items: MealItem[];
  createdAt: string;
  lastUsed: string;
}

export interface NutritionTargets {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
}

export interface BodyEntry {
  id: string;
  date: string;
  weightKg: number | null;
  waistCm: number | null;
  chestCm: number | null;
  armCm: number | null;
  thighCm: number | null;
  photo: string | null; // local file URI, never uploaded
  /** Left/right girths and skinfolds, each with every reading taken (see domain/body.ts). */
  sites?: SiteReading[];
  /** How it was measured: time, before or after training, anything that may change it. */
  conditions?: string;
}

export type BodySite =
  | 'arm' | 'arm-flexed' | 'forearm' | 'thigh' | 'calf' | 'neck' | 'shoulders' | 'chest' | 'waist' | 'hips'
  | 'sf-triceps' | 'sf-biceps' | 'sf-thigh' | 'sf-calf' | 'sf-abdominal' | 'sf-subscapular';
/** One site on one side: girths in cm, skinfolds in mm, as many readings as were taken. */
export interface SiteReading { site: BodySite; side: 'left' | 'right' | 'center'; values: number[] }

export interface RecoveryCheck {
  date: string;
  energy: number; // 1-5
  soreness: number; // 1-5
  sleepHours: number;
  stress?: number; // 1-5
  /** Where it is sore, by muscle group. */
  sore?: Region[];
  /** Pain or discomfort, in your words (not a diagnosis). */
  pain?: string;
}

export type DoseUnit = 'g' | 'mg' | 'ml' | 'capsule' | 'tablet' | 'scoop' | 'drop';

/** A label value from the product, such as Vitamin D. Amounts are in grams, as Open Food Facts stores them. */
export interface Micro { key: string; label: string; unit: string; per100: number | null; perServing: number | null }

/** Something taken every day (creatine, a multivitamin), set up once from its barcode. */
export interface Supplement {
  id: string;
  name: string;
  brand: string | null;
  image: string | null;
  barcode: string | null;
  dose: number;
  unit: DoseUnit;
  time: string | null; // "HH:MM" daily reminder, or null for none
  per100: Nutrients | null; // per 100 g/ml when the label has it
  servingG: number | null; // grams in one capsule/tablet/scoop, from the label
  micros: Micro[]; // label values from Open Food Facts, in grams (older entries)
  serving?: Record<string, number>; // per one capsule, tablet or scoop (or servingG grams), by micronutrient key
  custom?: Record<string, number>; // per daily dose, typed by the user; wins over the label
  stock?: Stock | null; // what the pack holds, to know when it runs out
  /** Switched off: no reminders, no Lock Screen check-off, not counted as missed; still listed, greyed. */
  paused?: boolean;
  createdAt: string;
}

/**
 * A supplement's pack: how much a full one holds and how much was left at a moment. What is left now
 * is that minus the doses ticked since.
 */
export interface Stock {
  total: number; // a full pack
  unit: DoseUnit; // capsules, tablets, scoops, drops, or g / ml for a powder or liquid
  left: number; // at `at`
  at: string; // ISO time `left` was set (a new pack or a correction)
  warned?: string; // the `at` of the pack a buy reminder was already given for
}

/** A message kept in the app's notification panel. */
export interface InboxItem { id: string; at: string; kind: 'restock' | 'intake'; title: string; body: string; supplementId?: string; read: boolean }

export interface Intake {
  id: string;
  date: string;
  supplementId: string;
  name: string; // kept so history still reads well after a supplement is removed
  dose: string; // "5 g", "1 capsule"
  takenAt: string;
  nutrients: Nutrients | null; // frozen when ticked, counted in the day's totals
}
