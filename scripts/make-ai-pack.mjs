// Writes the machine-readable part of the AI pack (docs/beyond-v2/ai/) from the app's own code, so it
// cannot drift from what the app accepts:
// - catalog.json: the stable id, exact name, equipment, main and helping muscle groups of every exercise
//   that may be republished: free-exercise-db (Unlicense) and those written for Beyond. RepDB's terms
//   forbid republishing its dataset (see scripts/build-exercises.mjs), so its exercises are left out
//   here; the full list, theirs included, is copied from inside the app (Import > Copy exercise names).
// - capabilities.json: plan versions, features, step types, limits and the catalog version
// - synthetic-plan.json: the plan using every technique (scripts/synthetic-plan.mjs), checked to import
//   with no errors and to pass the published schema
//   node scripts/make-ai-pack.mjs          writes the files
//   node scripts/make-ai-pack.mjs --check  fails when a file is not what this script writes
import { readFileSync, writeFileSync } from 'node:fs';

import Ajv2020 from 'ajv/dist/2020.js';
import { FEATURES } from '../src/domain/coachExport.ts';
import { parseTrainingFile } from '../src/domain/importer.ts';
import { MAX_FILE_CHARS, STEP_TYPES } from '../src/domain/planV2.ts';
import { TAXONOMY_VERSION } from '../src/domain/taxonomy.ts';
import { syntheticPlan } from '../src/domain/syntheticPlan.ts';

const dir = new URL('../docs/beyond-v2/ai/', import.meta.url);
const all = JSON.parse(readFileSync(new URL('../src/data/exercises.json', import.meta.url), 'utf8'));
const catalogVersion = `beyond-catalog-${all.length}`;

const open = all.filter((e) => e.src !== 'r');
const catalog = {
  catalogVersion,
  note: `Use "name" exactly (or "id" as exerciseId) in a version 2 plan. ${open.length} of the app's ${all.length} exercises: those from free-exercise-db and written for Beyond. The rest (RepDB) may not be republished; copy the full list from the app: Import > Copy exercise names. An exercise with "timedSeconds" is counted in time: give its sets "hold" (that is its usual range), never reps.`,
  exercises: open.map((e) => ({ id: e.id, name: e.name, equipment: e.equipment, primary: e.primary, secondary: e.secondary, ...(e.unilateral ? { unilateral: true } : {}), ...(e.timed ? { timedSeconds: e.timed } : {}) })),
};

const capabilities = {
  format: 'beyond-capabilities',
  planVersions: [1, 2],
  patchVersions: [1],
  coachExportVersions: [1],
  catalogVersion,
  taxonomy: TAXONOMY_VERSION,
  features: FEATURES,
  stepTypes: STEP_TYPES,
  setTypes: ['working', 'topSet', 'backOff'],
  loadModes: ['auto', 'fixedKg', 'relative'],
  progressionRules: ['rir', 'double', 'reps', 'fixed'],
  limits: {
    fileChars: MAX_FILE_CHARS, entries: 366, exercisesPerEntry: 100, workingSetsPerExercise: 10, warmupsPerExercise: 6,
    stepsWrittenPerSet: 5, stepsPerSetExpanded: 10, groupsPerEntry: 50, membersPerGroup: [2, 10], rounds: [1, 10],
    reps: [1, 50], rir: [0, 5], restSeconds: [15, 600], holdSeconds: [1, 600], kg: [0, 2000], relativePercent: [1, 200],
    rules: 20, patchOperations: 100,
  },
  notSupported: ['uneven superset rounds', 'distance sets', 'AMRAP sets', 'the app timing reps to a tempo', 'results in a version 2 plan (use version 1 "performed")'],
};

// The synthetic plan, fixed to a date so the file is stable; it must import and pass its schema.
const plan = syntheticPlan('2030-01-07');
const r = parseTrainingFile(JSON.stringify(plan), all, { sessions: [], cardio: [] });
if (r.errors.length) throw new Error(`The synthetic plan does not import:\n${r.errors.join('\n')}`);
const schema = JSON.parse(readFileSync(new URL('../docs/beyond-v2/schemas/plan-v2.schema.json', import.meta.url), 'utf8'));
const ajv = new Ajv2020({ strict: false });
if (!ajv.validate(schema, plan)) throw new Error(`The synthetic plan breaks its schema: ${JSON.stringify(ajv.errors)}`);

const out = { 'catalog.json': catalog, 'capabilities.json': capabilities, 'synthetic-plan.json': plan };
const check = process.argv.includes('--check');
let stale = 0;
for (const [name, value] of Object.entries(out)) {
  const file = new URL(name, dir);
  const text = name === 'catalog.json'
    ? `${JSON.stringify({ ...value, exercises: undefined }, null, 2).replace(/\n}$/, ',\n  "exercises": [\n')}${value.exercises.map((e) => `    ${JSON.stringify(e)}`).join(',\n')}\n  ]\n}\n`
    : `${JSON.stringify(value, null, 2)}\n`;
  // The catalog follows the datasets downloaded at build time, so it is written, not checked.
  if (check && name === 'catalog.json') continue;
  if (check) {
    let now = '';
    try { now = readFileSync(file, 'utf8').replace(/\r\n/g, '\n'); } catch { /* missing */ }
    // catalogVersion follows the catalog downloaded at build time (its size), like catalog.json: not checked.
    const free = (t) => t.replace(/"catalogVersion": "[^"]*"/, '"catalogVersion": ""');
    if (free(now) !== free(text)) { console.error(`docs/beyond-v2/ai/${name} is not what scripts/make-ai-pack.mjs writes: run it.`); stale++; }
  } else writeFileSync(file, text);
}
if (stale) process.exit(1);
console.log(check ? 'AI pack matches its source.' : `AI pack written: ${open.length} of ${all.length} exercises, ${FEATURES.length} features, the synthetic plan imports ${r.rows.length} entries.`);
