// Writes the published JSON Schemas (docs/beyond-v2/schemas) from one description, so the plan, the
// patch and the coach export can never describe a plan differently. Each limit here is the one the
// app's reader (src/domain/planV2.ts, rules.ts) enforces; src/domain/v2b.test.ts checks that on
// thousands of altered plans. What a schema cannot say (an exact catalog name, a reference to an
// earlier set, groups listed in order, one revision after another) is checked by the app only and
// listed in docs/beyond-v2/ai/SCHEMA-PARITY.md.
//   node scripts/make-schemas.mjs          writes the files
//   node scripts/make-schemas.mjs --check  fails when a file is not what this script writes
import { readFileSync, writeFileSync } from 'node:fs';

const dir = new URL('../docs/beyond-v2/schemas/', import.meta.url);
const ID = { type: 'string', pattern: '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$' };
const int = (minimum, maximum) => ({ type: 'integer', minimum, maximum });
const num = (minimum, maximum) => ({ type: 'number', minimum, maximum });
const text = (maxLength, minLength = 0) => ({ type: 'string', ...(minLength ? { minLength } : {}), maxLength });
const DATE = { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$', format: 'date' };
const obj = (properties, required = [], extra = {}) => ({ type: 'object', properties, required, additionalProperties: false, ...extra });
import { ATTACHMENTS as A } from '../src/domain/attachments.ts';
const ATTACHMENTS = A.map((a) => a.id);

const step = (type, props, required) => obj(
  { id: ID, type: { const: type }, rir: int(0, 5), maxReps: int(1, 50), optional: { type: 'boolean' }, ...props },
  ['id', 'type', 'rir', 'maxReps', 'optional', 'restBeforeSeconds', ...required],
);

const defs = {
  load: { oneOf: [
    obj({ mode: { const: 'auto' } }, ['mode']),
    obj({ mode: { const: 'fixedKg' }, kg: num(0, 2000) }, ['mode', 'kg']),
    obj({ mode: { const: 'relative' }, referenceSetId: ID, percent: num(1, 200) }, ['mode', 'referenceSetId', 'percent']),
  ] },
  extension: {
    description: 'A step chained to a working set. myoReps and cluster are written once and run as miniSets / clusters steps.',
    oneOf: [
      step('dropSet', { loadPercent: num(5, 95), restBeforeSeconds: { const: 0 } }, ['loadPercent']),
      step('restPause', { restBeforeSeconds: int(5, 60) }, []),
      step('myoReps', { miniSets: int(1, 8), restBeforeSeconds: int(3, 30), stopBelowReps: int(1, 50) }, ['miniSets']),
      step('cluster', { clusters: int(1, 9), restBeforeSeconds: int(5, 60), maxReps: int(1, 10), optional: { const: false } }, ['clusters']),
      step('mechanicalDrop', { variant: text(100, 1), variantExerciseName: { type: 'string' }, loadPercent: num(5, 100), restBeforeSeconds: int(0, 30) }, ['variant']),
      step('partials', { restBeforeSeconds: { const: 0 } }, []),
    ],
  },
  workingSet: {
    type: 'object',
    properties: {
      id: ID, type: { enum: ['working', 'topSet', 'backOff'] }, load: { $ref: '#/$defs/load' },
      minReps: int(1, 50), maxReps: int(1, 50), rir: int(0, 5), restSeconds: int(15, 600),
      extensions: { type: 'array', items: { $ref: '#/$defs/extension' }, minItems: 1, maxItems: 5 },
      tempo: { type: 'string', pattern: '^(?:\\d{1,2}|X)-(?:\\d{1,2}|X)-(?:\\d{1,2}|X)-(?:\\d{1,2}|X)$', description: 'Seconds per phase: eccentric-bottom-concentric-top (X = as fast as controlled).' },
      hold: obj({ minSeconds: int(1, 600), maxSeconds: int(1, 600) }, ['minSeconds', 'maxSeconds']),
      rangeOfMotion: { enum: ['full', 'lengthenedPartial'] },
    },
    required: ['id', 'type', 'load', 'rir', 'restSeconds'],
    additionalProperties: false,
    // A set is counted (minReps and maxReps) or timed (hold), never both; a hold takes no steps or tempo.
    oneOf: [
      { required: ['minReps', 'maxReps'], not: { required: ['hold'] } },
      { required: ['hold'], properties: { minReps: false, maxReps: false, extensions: false, tempo: false } },
    ],
  },
  exercise: obj({
    id: ID, name: text(200, 1), exerciseId: ID, priority: { enum: ['essential', 'high', 'optional'] },
    setup: obj({ benchAngleDeg: num(0, 90), equipmentProfileId: ID, grip: text(100, 1), attachment: { enum: ATTACHMENTS } }),
    notes: text(1000),
    warmups: { type: 'array', items: obj({ percent: num(1, 100), reps: int(1, 50), restSeconds: int(0, 600) }, ['percent', 'reps', 'restSeconds']), maxItems: 6 },
    workingSets: { type: 'array', items: { $ref: '#/$defs/workingSet' }, minItems: 1, maxItems: 10 },
    alternatives: { type: 'array', items: obj({ name: { type: 'string' }, reason: text(200, 1), loadMode: { const: 'independent' } }, ['name', 'reason', 'loadMode']), maxItems: 10 },
    countIn: { enum: ['reps'] },
    unilateral: obj({ startSide: { enum: ['left', 'right', 'weaker'] }, sideRestSeconds: int(0, 180) }, ['startSide', 'sideRestSeconds']),
    progression: { enum: ['rir', 'double', 'reps', 'fixed'] },
  }, ['id', 'name', 'workingSets']),
  entry: { oneOf: [
    obj({
      id: ID, date: DATE, name: text(200, 1), notes: text(2000), type: { const: 'strength' }, objective: text(500, 1), durationTargetMinutes: int(1, 600),
      exercises: { type: 'array', items: { $ref: '#/$defs/exercise' }, minItems: 1, maxItems: 100 },
      groups: { type: 'array', maxItems: 50, items: obj({
        id: ID, type: { enum: ['superset', 'giantSet', 'circuit'] }, members: { type: 'array', items: { type: 'string' }, minItems: 2, maxItems: 10 },
        rounds: int(1, 10), transitionSeconds: int(0, 600), restBetweenRoundsSeconds: int(0, 600),
      }, ['id', 'type', 'members', 'rounds', 'transitionSeconds', 'restBetweenRoundsSeconds']) },
    }, ['id', 'date', 'type', 'exercises']),
    obj({
      id: ID, date: DATE, name: text(200, 1), notes: text(2000), type: { const: 'cardio' },
      intervals: { type: 'object', required: ['activityType'], properties: { activityType: { type: 'string' } }, description: 'Cardio settings, read by the same decoder as version 1 (machines, ranges, segments, paces and cues); see the import guide, section 6.' },
    }, ['id', 'date', 'type', 'intervals']),
    obj({ id: ID, date: DATE, name: text(200, 1), notes: text(2000), type: { const: 'rest' } }, ['id', 'date', 'type']),
  ] },
  rule: obj({
    id: ID,
    when: obj({ metric: { enum: ['actualRir', 'rirBelowTarget', 'repsBelowMin', 'repsAboveMax'] }, op: { enum: ['<', '<=', '>', '>=', '=='] }, value: num(-50, 50) }, ['metric', 'op', 'value']),
    then: { oneOf: [
      obj({ action: { const: 'addRestSeconds' }, amount: { ...num(5, 180), not: { const: 0 } } }, ['action', 'amount']),
      obj({ action: { const: 'changeLoadPercent' }, amount: { ...num(-20, 10), not: { const: 0 } } }, ['action', 'amount']),
      obj({ action: { const: 'skipOptionalExtensions' } }, ['action']),
    ] },
    exercises: { type: 'array', items: { type: 'string' }, maxItems: 100 },
  }, ['id', 'when', 'then']),
};

const planRoot = {
  type: 'object',
  properties: {
    format: { const: 'beyond-training' }, version: { const: 2 }, id: ID, revision: int(1, 1_000_000), name: text(200, 1),
    metadata: obj({ timezone: text(64, 1), goal: text(64, 1), priorityMuscles: { type: 'array', items: { type: 'string' }, maxItems: 100 } }),
    entries: { type: 'array', items: { $ref: '#/$defs/entry' }, minItems: 1, maxItems: 366 },
    rules: { type: 'array', items: { $ref: '#/$defs/rule' }, maxItems: 20, description: 'Coach rules: they only suggest, on the workout screen.' },
  },
  required: ['format', 'version', 'id', 'revision', 'entries'],
  additionalProperties: false,
};

const plan = { $schema: 'https://json-schema.org/draft/2020-12/schema', title: 'Beyond training plan, version 2', ...planRoot, $defs: defs };

const patch = {
  $schema: 'https://json-schema.org/draft/2020-12/schema', title: 'Beyond training patch, version 1',
  type: 'object',
  properties: {
    format: { const: 'beyond-training-patch' }, version: { const: 1 }, programId: ID, baseRevision: int(1, 1_000_000),
    operations: { type: 'array', minItems: 1, maxItems: 100, items: { oneOf: [
      obj({ operation: { const: 'replaceExercise' }, entryId: ID, exerciseId: ID, replacement: obj({ name: text(200, 1) }, ['name']), preservePrescription: { const: true } }, ['operation', 'entryId', 'exerciseId', 'replacement', 'preservePrescription']),
      obj({ operation: { const: 'replaceSet' }, entryId: ID, exerciseId: ID, setId: ID, replacement: { $ref: '#/$defs/workingSet' } }, ['operation', 'entryId', 'exerciseId', 'setId', 'replacement']),
      obj({ operation: { const: 'addExtension' }, entryId: ID, exerciseId: ID, setId: ID, extension: { $ref: '#/$defs/extension' } }, ['operation', 'entryId', 'exerciseId', 'setId', 'extension']),
      obj({ operation: { const: 'removeExtension' }, entryId: ID, exerciseId: ID, setId: ID, extensionId: ID }, ['operation', 'entryId', 'exerciseId', 'setId', 'extensionId']),
    ] } },
  },
  required: ['format', 'version', 'programId', 'baseRevision', 'operations'],
  additionalProperties: false,
  $defs: { load: defs.load, extension: defs.extension, workingSet: defs.workingSet },
};

// The coach export: kept from the published file, with the plan snapshot and the logged set brought
// in line with what the app writes.
const exportFile = new URL('coach-export-v1.schema.json', dir);
const coach = JSON.parse(readFileSync(exportFile, 'utf8'));
coach.$defs = defs;
coach.properties.planSnapshots = { type: 'array', items: planRoot, maxItems: 10 };
const setItem = coach.properties.sessions.items.properties.sets.items;
Object.assign(setItem.properties, {
  type: { enum: ['working', 'warmup', 'dropSet', 'restPause', 'myoRep', 'cluster', 'mechanicalDrop', 'partials'] },
  exerciseInstanceId: ID,
  rirStatus: { enum: ['notAssessed', 'notEntered'], description: 'Why rir is null: deliberately not assessed, or not entered. Never the planned RIR.' },
  holdSeconds: int(0, 3600),
  variant: text(100, 1),
  target: obj({ minReps: int(1, 50), maxReps: int(1, 50), rir: int(0, 5), kg: { type: 'number' }, tempo: defs.workingSet.properties.tempo, holdSeconds: { type: 'array', items: int(1, 600), minItems: 2, maxItems: 2 }, rangeOfMotion: { enum: ['lengthenedPartial'] } }, ['minReps', 'maxReps', 'rir']),
});
coach.properties.equipment = { type: 'array', maxItems: 200, items: obj({
  id: ID, name: text(200, 1), gym: text(200, 1), kind: { enum: ['stack', 'plates', 'dumbbells', 'fixed', 'other'] },
  availableKg: { type: 'array', items: num(0, 2000), maxItems: 200 }, available: { type: 'boolean' },
  settings: { type: 'object', additionalProperties: { type: 'string' } },
  usedFor: { type: 'array', items: obj({ exerciseId: ID, name: { type: 'string' } }, ['exerciseId', 'name']) },
}, ['id', 'name', 'kind', 'availableKg', 'available', 'usedFor']) };
coach.properties.blocks = { type: 'array', maxItems: 50, items: obj({
  id: ID, name: text(200, 1), from: DATE,
  weeks: { type: 'array', minItems: 1, maxItems: 12, items: obj({ setsDelta: int(-3, 3), rirDelta: int(-2, 3), deload: { type: 'boolean' }, note: { type: 'string' } }, ['setsDelta', 'rirDelta', 'deload']) },
  progression: { enum: ['rir', 'double', 'reps', 'fixed'] },
  priorities: { type: 'object', additionalProperties: { enum: ['essential', 'high', 'optional'] } },
}, ['id', 'name', 'from', 'weeks', 'progression', 'priorities']) };

coach.properties.nutrition = { type: 'array', description: 'Daily totals of what was logged (eaten so far; planned meals left out).', items: obj({
  date: DATE, kcal: int(0, 100000), proteinG: num(0, 10000), carbsG: num(0, 10000), fatG: num(0, 10000), foodsLogged: int(0, 1000),
  complete: { type: 'boolean', description: 'The person confirmed this day was logged completely; other days are partial, never zero.' },
  source: { const: 'userReported' },
}, ['date', 'kcal', 'proteinG', 'carbsG', 'fatG', 'foodsLogged', 'complete', 'source']) };
coach.properties.nutritionTargets = obj({
  kcal: int(0, 10000), protein: int(0, 1000), carbs: int(0, 2000), fat: int(0, 1000),
  gainBandPctPerWeek: { type: ['array', 'null'], items: { type: 'number' }, minItems: 2, maxItems: 2 },
  lastReviewAt: { type: ['string', 'null'] }, nextReviewOn: { type: ['string', 'null'] },
}, ['kcal', 'protein', 'carbs', 'fat', 'gainBandPctPerWeek', 'lastReviewAt', 'nextReviewOn']);
coach.properties.missedWorkouts = { type: 'array', description: 'Workouts whose day passed, marked missed: history, not planned.', items: obj({ id: ID, date: DATE, name: { type: 'string' }, missedAt: { type: 'string' }, plannedSets: int(0, 1000) }, ['id', 'date', 'name', 'missedAt', 'plannedSets']) };
coach.properties.privacy = obj({
  withheld: { type: 'array', items: { enum: ['photos', 'profileName', 'painNotes'] }, uniqueItems: true, description: 'Data left out on purpose (not missing).' },
  note: { type: 'string' },
}, ['withheld']);

// A decision file (src/domain/decision.ts): a patch, new food targets and reminders, each optional.
const decision = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  title: 'Beyond decision v1 (as implemented by the app)',
  ...obj({
    format: { const: 'beyond-decision' }, version: { const: 1 }, id: ID, createdAt: { type: 'string', format: 'date-time' },
    basedOn: { type: 'string', minLength: 1, description: 'The exportedAt of a coach export made on this iPhone.' },
    rationale: text(2000, 1),
    training: { $ref: '#/$defs/patch' },
    nutrition: obj({
      expectCurrent: obj({ kcal: int(800, 8000), protein: int(0, 600), carbs: int(0, 1200), fat: int(0, 400) }, ['kcal', 'protein', 'carbs', 'fat']),
      kcal: int(1200, 6000), protein: int(40, 400), carbs: int(0, 900), fat: int(30, 300), why: text(2000, 1),
    }, ['expectCurrent', 'kcal', 'protein', 'carbs', 'fat', 'why']),
    reminders: { type: 'array', maxItems: 5, items: obj({ kind: { enum: ['bodyCheck', 'checkIn'] }, text: text(200, 1) }, ['kind', 'text']) },
  }, ['format', 'version', 'id', 'createdAt', 'basedOn', 'rationale']),
  $defs: { ...patch.$defs, patch: (({ $schema, title, $defs, ...rest }) => rest)(patch) },
};

const out = { 'plan-v2.schema.json': plan, 'patch-v1.schema.json': patch, 'coach-export-v1.schema.json': coach, 'decision-v1.schema.json': decision };
const check = process.argv.includes('--check');
let stale = 0;
for (const [name, value] of Object.entries(out)) {
  const file = new URL(name, dir);
  const textOut = `${JSON.stringify(value, null, 2)}\n`;
  if (check) {
    if (readFileSync(file, 'utf8').replace(/\r\n/g, '\n') !== textOut) { console.error(`${name} is not what scripts/make-schemas.mjs writes: run it.`); stale++; }
  } else writeFileSync(file, textOut);
}
if (stale) process.exit(1);
console.log(check ? 'Schemas match their source.' : 'Schemas written.');
