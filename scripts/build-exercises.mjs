// Builds the exercise catalog the app ships with, from two open datasets:
//  - RepDB free tier (repdb.co): flat illustrations, used in-app with attribution. Its terms forbid
//    republishing the dataset, so the merged file is generated at build time and never committed.
//  - free-exercise-db (Unlicense): fills in every exercise RepDB does not have, with photos.
// Usage: node scripts/build-exercises.mjs   (writes src/data/exercises.json)
//
// Pinned inputs: free-exercise-db is read at a fixed commit and both downloads must match the SHA-256 in
// scripts/catalog-pin.json, so two builds of the same commit ship the same catalog. When a source has
// changed, the build stops; to take the new data on purpose: node scripts/build-exercises.mjs --update-pin
import { loadOf, secondsOf } from './exercise-loads.mjs';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const PIN_FILE = 'scripts/catalog-pin.json';
const pin = JSON.parse(readFileSync(PIN_FILE, 'utf8'));
const update = process.argv.includes('--update-pin');
const REPDB = 'https://exercise-dataset.com';
const FEDB = `https://raw.githubusercontent.com/yuhonas/free-exercise-db/${pin.freeExerciseDbCommit}`;
const sha256 = (text) => createHash('sha256').update(text).digest('hex');

// Muscle names from both datasets, mapped onto the regions the body map can highlight.
const REGION = {
  gluteus_maximus: 'gluteal', gluteus_medius: 'gluteal', abductors: 'gluteal', glutes: 'gluteal',
  hamstrings: 'hamstring',
  anterior_deltoid: 'deltoids', lateral_deltoid: 'deltoids', posterior_deltoid: 'deltoids',
  supraspinatus: 'deltoids', shoulders: 'deltoids',
  quadriceps: 'quadriceps', hip_flexors: 'quadriceps',
  triceps_brachii: 'triceps', triceps: 'triceps',
  erector_spinae: 'lower-back', quadratus_lumborum: 'lower-back', 'lower back': 'lower-back',
  trapezius: 'trapezius', traps: 'trapezius',
  rectus_abdominis: 'abs', transverse_abdominis: 'abs', abdominals: 'abs',
  pectoralis_major: 'chest', chest: 'chest',
  biceps_brachii: 'biceps', brachialis: 'biceps', biceps: 'biceps',
  latissimus_dorsi: 'upper-back', rhomboids: 'upper-back', lats: 'upper-back', 'middle back': 'upper-back',
  obliques: 'obliques', serratus_anterior: 'obliques',
  forearm_flexors: 'forearm', forearm_extensors: 'forearm', brachioradialis: 'forearm', forearms: 'forearm',
  gastrocnemius: 'calves', soleus: 'calves', calves: 'calves',
  adductors: 'adductors', tibialis_anterior: 'tibialis', neck: 'neck',
};

const EQUIPMENT = {
  barbell: 'barbell', ez_bar: 'ez-bar', 'e-z curl bar': 'ez-bar', smith_machine: 'smith', trap_bar: 'trap-bar',
  dumbbell: 'dumbbell', kettlebell: 'kettlebell', kettlebells: 'kettlebell', cable: 'cable',
  loop_band: 'band', resistance_band: 'band', bands: 'band', plates: 'plate',
  'body only': 'bodyweight', pull_up_bar: 'bodyweight', dip_station: 'bodyweight', rings: 'bodyweight',
  suspension_trainer: 'bodyweight', flat_bench: 'bodyweight', plyo_box: 'bodyweight', ab_wheel: 'other',
  stability_ball: 'ball', 'exercise ball': 'ball', 'medicine ball': 'ball', 'foam roll': 'other',
  machine: 'machine', other: 'other',
};
const machine = (e) => /machine|press$|curl$|extension$|hack_squat|sled|treadmill|bike|elliptical|bicycle|rope/.test(e);

function equipmentOf(raw, bodyweight) {
  if (!raw) return bodyweight ? 'bodyweight' : 'other';
  return EQUIPMENT[raw] ?? (machine(raw) ? 'machine' : 'other');
}

const regions = (list) => [...new Set((list ?? []).map((m) => REGION[m]).filter(Boolean))];
const key = (name) =>
  name.toLowerCase().replace(/\bdb\b/g, 'dumbbell').replace(/[^a-z0-9 ]/g, ' ').split(/\s+/)
    .filter(Boolean).map((w) => w.replace(/s$/, '')).sort().join(' ');
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const CATEGORY = { 'olympic weightlifting': 'olympic', powerlifting: 'strength', strongman: 'strength' };

// The pinned downloads are kept by content hash (in CI, in the Actions cache: private to the workflows, not
// republished), so a build uses the pinned data even after the source has moved on, and only downloads when
// the cache is empty.
const CACHE = process.env.CATALOG_CACHE ?? '.catalog-cache';

/** Downloads a source and checks it against its pinned hash (or records the new hash with --update-pin). */
async function pinned(name, url) {
  const kept = `${CACHE}/${pin.sha256[name]}.json`;
  if (!update && existsSync(kept)) {
    const text = readFileSync(kept, 'utf8');
    if (sha256(text) === pin.sha256[name]) return JSON.parse(text);
  }
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  const text = await res.text();
  const hash = sha256(text);
  if (update) pin.sha256[name] = hash;
  else if (pin.sha256[name] !== hash) {
    throw new Error(`${name} changed upstream (${hash.slice(0, 12)}, pinned ${String(pin.sha256[name]).slice(0, 12)}). The catalog is not rebuilt from changed data silently: review the change, then run node scripts/build-exercises.mjs --update-pin and commit ${PIN_FILE}.`);
  }
  mkdirSync(CACHE, { recursive: true });
  writeFileSync(`${CACHE}/${hash}.json`, text);
  return JSON.parse(text);
}

const repdb = (await pinned('repdb', `${REPDB}/exercises.json`)).exercises;
const fedb = await pinned('freeExerciseDb', `${FEDB}/dist/exercises.json`);

const out = [];
const seen = new Set();

for (const e of repdb) {
  const flat = e.images?.flat ?? {};
  const images = [flat.start, flat.peak, flat.main].filter(Boolean).map((p) => `${REPDB}/${p}`);
  const equipment = equipmentOf(e.equipment, e.is_bodyweight);
  out.push({
    id: e.id,
    name: e.name_en,
    src: 'r',
    category: e.category,
    equipment,
    primary: regions(e.primary_muscles),
    secondary: regions(e.secondary_muscles).filter((m) => !regions(e.primary_muscles).includes(m)),
    muscles: [...(e.primary_muscles ?? []), ...(e.secondary_muscles ?? [])].map((m) => m.replace(/_/g, ' ')),
    level: e.difficulty ?? 'intermediate',
    mechanic: e.mechanic ?? null,
    force: e.force_type ?? null,
    unilateral: !!e.is_unilateral,
    group: e.variation_group ?? null,
    description: e.description_en ?? '',
    steps: e.instructions_en ?? [],
    tips: e.tips_en ?? [],
    met: e.met ?? null,
    images,
  });
  seen.add(key(e.name_en));
}

for (const e of fedb) {
  if (seen.has(key(e.name))) continue;
  seen.add(key(e.name));
  out.push({
    id: `f-${slug(e.id)}`,
    name: e.name,
    src: 'f',
    category: CATEGORY[e.category] ?? e.category,
    equipment: equipmentOf(e.equipment, false),
    primary: regions(e.primaryMuscles),
    secondary: regions(e.secondaryMuscles).filter((m) => !regions(e.primaryMuscles).includes(m)),
    muscles: [...e.primaryMuscles, ...e.secondaryMuscles],
    level: e.level === 'expert' ? 'advanced' : e.level,
    mechanic: e.mechanic,
    force: e.force,
    unilateral: /single|one[- ]arm|one[- ]leg|alternat/i.test(e.name),
    group: null,
    description: '',
    steps: e.instructions,
    tips: [],
    met: null,
    images: e.images.map((p) => `${FEDB}/exercises/${p}`),
  });
}

// Machines neither dataset has, written for Beyond (src 'b').
const OWN = [
  {
    id: 'b-calf-extension-machine',
    name: 'Calf Extension Machine',
    // Seated, legs nearly straight, the balls of the feet on a platform, pressing through the toes: both
    // calf heads work, the gastrocnemius most with the knees near straight (with the knees bent, as in
    // the Seated Calf Raise, the soleus takes over).
    primary: ['calves'],
    muscles: ['gastrocnemius', 'soleus'],
    force: 'push',
    steps: [
      'Sit on the machine and place the balls of your feet on the platform, heels free.',
      'Set the pad so your legs are held with the knees nearly straight, but not locked.',
      'Press through your toes to lift the weight as high as your ankles allow.',
      'Hold the top for a second, then lower your heels slowly until your calves stretch.',
    ],
    tips: ["Don't bounce out of the bottom: the stretch is where the calves work hardest.", 'Keep the knee angle the same throughout; only the ankles move.'],
  },
];
for (const e of OWN) {
  if (seen.has(key(e.name))) continue;
  seen.add(key(e.name));
  out.push({
    src: 'b', category: 'strength', equipment: 'machine', secondary: [], level: 'beginner', mechanic: 'isolation',
    unilateral: false, group: null, description: '', met: null, images: [], ...e,
  });
}

out.sort((a, b) => a.name.localeCompare(b.name));
for (const e of out) {
  Object.assign(e, loadOf(e.name, e.equipment));
  const timed = secondsOf(e);
  if (timed) e.timed = timed;
}
mkdirSync('src/data', { recursive: true });
const json = JSON.stringify(out);
writeFileSync('src/data/exercises.json', json);
if (update) writeFileSync(PIN_FILE, `${JSON.stringify(pin, null, 2)}\n`);
console.log(`catalog sha256 ${sha256(json)}`);
const by = (k) => Object.entries(out.reduce((m, e) => ((m[e[k]] = (m[e[k]] ?? 0) + 1), m), {}));
console.log(`${out.length} exercises (${out.filter((e) => e.src === 'r').length} RepDB)`);
console.log('equipment', by('equipment'));
