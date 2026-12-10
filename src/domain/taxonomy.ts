// Muscle taxonomy, version 2, and the weekly set counts built on it.
//
// Finer than the body map's parts: the chest's clavicular, sternal and costal heads, the triceps' long
// head apart from the lateral and medial heads, the glutes' maximus apart from medius and minimus. Built
// on anatomy.ts (each exercise's muscle groups, narrowed by the muscles it names, then the study-based
// rules there), with a few rules of its own, each stated. Attribution to a region is an estimate from
// joint actions and published comparisons (mostly EMG and a few growth studies), not a measure of where
// muscle grows. An exercise with nothing mapped is counted as unknown, never as zero.
//
// Counting follows the handoff's rules: a working set counts once in the session total; once for each
// muscle it works directly (primary) or indirectly (secondary); a parent group (chest, triceps) once
// per set even when the set works two of its regions; warm-ups never; drop and rest-pause steps apart.
// "Fractional" sets = direct + weight × secondary, the weight chosen (0, 0.5 or 1): a population-level
// modelling choice (Pelland et al. 2026), not a measured individual effect.
import { anatomy, PART_REGION, type Part } from './anatomy.ts';
import type { CardioSession, Exercise, Region, Session, WorkoutSet } from './types.ts';

export const TAXONOMY_VERSION = 'beyond-muscles-2';

export type Muscle =
  | 'chest-clavicular' | 'chest-sternal' | 'chest-costal'
  | 'delt-anterior' | 'delt-lateral' | 'delt-posterior'
  | 'lats' | 'teres-cuff' | 'traps-upper' | 'traps-mid-rhomboids' | 'traps-lower' | 'erectors'
  | 'biceps-brachii' | 'brachialis' | 'brachioradialis-flexors' | 'forearm-extensors'
  | 'triceps-long' | 'triceps-lateral-medial'
  | 'rectus-abdominis' | 'obliques' | 'serratus'
  | 'glute-max' | 'glute-med-min' | 'adductors' | 'hip-flexors'
  | 'rectus-femoris' | 'vasti' | 'hamstrings' | 'gastrocnemius' | 'soleus' | 'tibialis' | 'neck';

export const MUSCLES: Record<Muscle, { name: string; parent: Region }> = {
  'chest-clavicular': { name: 'Upper chest (clavicular)', parent: 'chest' },
  'chest-sternal': { name: 'Mid chest (sternal)', parent: 'chest' },
  'chest-costal': { name: 'Lower chest (costal)', parent: 'chest' },
  'delt-anterior': { name: 'Front delts', parent: 'deltoids' },
  'delt-lateral': { name: 'Side delts', parent: 'deltoids' },
  'delt-posterior': { name: 'Rear delts', parent: 'deltoids' },
  lats: { name: 'Lats', parent: 'upper-back' },
  'teres-cuff': { name: 'Teres · rotator cuff', parent: 'upper-back' },
  'traps-upper': { name: 'Upper traps', parent: 'trapezius' },
  'traps-mid-rhomboids': { name: 'Mid traps · rhomboids', parent: 'upper-back' },
  'traps-lower': { name: 'Lower traps', parent: 'upper-back' },
  erectors: { name: 'Spinal erectors', parent: 'lower-back' },
  'biceps-brachii': { name: 'Biceps', parent: 'biceps' },
  brachialis: { name: 'Brachialis', parent: 'biceps' },
  'brachioradialis-flexors': { name: 'Brachioradialis · forearm flexors', parent: 'forearm' },
  'forearm-extensors': { name: 'Forearm extensors', parent: 'forearm' },
  'triceps-long': { name: 'Triceps long head', parent: 'triceps' },
  'triceps-lateral-medial': { name: 'Triceps lateral and medial heads', parent: 'triceps' },
  'rectus-abdominis': { name: 'Abs', parent: 'abs' },
  obliques: { name: 'Obliques', parent: 'obliques' },
  serratus: { name: 'Serratus', parent: 'abs' },
  'glute-max': { name: 'Glute max', parent: 'gluteal' },
  'glute-med-min': { name: 'Glute med and min', parent: 'gluteal' },
  adductors: { name: 'Adductors', parent: 'adductors' },
  'hip-flexors': { name: 'Hip flexors', parent: 'quadriceps' },
  'rectus-femoris': { name: 'Rectus femoris', parent: 'quadriceps' },
  vasti: { name: 'Vasti (quads)', parent: 'quadriceps' },
  hamstrings: { name: 'Hamstrings', parent: 'hamstring' },
  gastrocnemius: { name: 'Gastrocnemius', parent: 'calves' },
  soleus: { name: 'Soleus', parent: 'calves' },
  tibialis: { name: 'Shin (tibialis)', parent: 'tibialis' },
  neck: { name: 'Neck', parent: 'neck' },
};

const ONE: Partial<Record<Part, Muscle>> = {
  upperChest: 'chest-clavicular', frontDelts: 'delt-anterior', sideDelts: 'delt-lateral', rearDelts: 'delt-posterior',
  upperTraps: 'traps-upper', midTraps: 'traps-mid-rhomboids', lowerTraps: 'traps-lower', lats: 'lats', teres: 'teres-cuff', lowerBack: 'erectors',
  biceps: 'biceps-brachii', brachialis: 'brachialis', forearmFlexors: 'brachioradialis-flexors', forearmExtensors: 'forearm-extensors',
  abs: 'rectus-abdominis', obliques: 'obliques', serratus: 'serratus', glutes: 'glute-max', gluteMed: 'glute-med-min',
  quads: 'vasti', rectusFemoris: 'rectus-femoris', hamstrings: 'hamstrings', adductors: 'adductors', hipFlexors: 'hip-flexors',
  calves: 'gastrocnemius', soleus: 'soleus', tibialis: 'tibialis', neck: 'neck',
};

export type Role = 'primary' | 'secondary';
export interface MuscleRole { muscle: Muscle; role: Role; confidence: 'study' | 'anatomy' | 'catalog'; why: string }
export interface MuscleMap { version: string; roles: MuscleRole[]; source: string | null }

/** Which regions an exercise works and how (primary or secondary), with how sure and why; null when unknown. */
export function muscleMap(e: Exercise | undefined, attachment?: string): MuscleMap | null {
  const a = anatomy(e, attachment);
  if (!e || !a) return null;
  const name = e.name.toLowerCase();
  const has = (re: RegExp) => re.test(name);
  const roles = new Map<Muscle, MuscleRole>();
  const put = (m: Muscle, role: Role, confidence: MuscleRole['confidence'], why: string) => {
    const was = roles.get(m);
    if (!was || (was.role === 'secondary' && role === 'primary')) roles.set(m, { muscle: m, role, confidence, why });
  };
  const sure: MuscleRole['confidence'] = a.source ? 'study' : 'catalog';
  for (const [part, level] of a.parts) {
    const role: Role = level >= 3 ? 'primary' : 'secondary';
    if (part === 'lowerChest') {
      // The sternal head works in flat pressing and flys; decline and dips favour the costal (lowest) fibres.
      if (has(/decline|\bdips?\b|high[- ]to[- ]low/)) {
        put('chest-costal', role, 'study', 'Decline, dips and high-to-low cable lines favour the lowest chest fibres.');
        put('chest-sternal', 'secondary', 'anatomy', 'The mid chest still works in a decline press.');
      } else put('chest-sternal', role, sure, 'Flat pressing and flys work the mid (sternal) chest most.');
      continue;
    }
    if (part === 'triceps') {
      // The long head crosses the shoulder: stretched overhead, it works (and grew) more there (Maeo et al.
      // 2023); pressing and pushdowns lean on the lateral and medial heads.
      // Extensions only: an overhead press straightens the elbow too, but is a press (below).
      if (has(/french|skull/) || (has(/extension|triceps?\b/) && has(/overhead|over[- ]head|behind[- ]the[- ]head|lying/) && !has(/press/))) {
        put('triceps-long', role, 'study', 'Overhead and lying extensions stretch the long head (Maeo et al. 2023).');
        put('triceps-lateral-medial', 'secondary', 'anatomy', 'The other heads extend the elbow too.');
      } else if (has(/pushdown|push[- ]down|press[- ]?down|kickback|press|dip|push[- ]?up/)) {
        put('triceps-lateral-medial', role, 'anatomy', 'Pressing and pushdowns lean on the lateral and medial heads.');
        put('triceps-long', 'secondary', 'anatomy', 'The long head helps with the arm at the side, less than overhead.');
      } else {
        put('triceps-long', role, 'catalog', 'Both heads extend the elbow; this exercise does not favour one.');
        put('triceps-lateral-medial', role, 'catalog', 'Both heads extend the elbow; this exercise does not favour one.');
      }
      continue;
    }
    const m = ONE[part];
    if (m) put(m, role, a.source && level >= 2 ? 'study' : 'catalog', a.note && level >= 2 ? a.note : `From the exercise's ${level >= 3 ? 'main' : 'helping'} muscles.`);
  }
  return roles.size ? { version: TAXONOMY_VERSION, roles: [...roles.values()], source: a.source } : null;
}

// ---------------------------------------------------------------------------------------------------
// Weekly counts

export interface Count { direct: number; secondary: number; extensions: number }
export interface Coverage {
  version: string;
  /** Working sets in the range, each once (warm-ups and chained steps left out). */
  workingSets: number;
  /** Drop and rest-pause steps, apart. */
  extensionSets: number;
  /** Working sets with no reps in reserve entered: their effort is unknown, not "easy". */
  unrated: number;
  byMuscle: Partial<Record<Muscle, Count>>;
  byRegion: Partial<Record<Region, Count>>;
  /** Sets of exercises with no muscle mapping: counted here, never as zero or dropped. */
  unknown: { sets: number; exercises: string[] };
  /** Region × weekday (0 = Monday): 2 direct, 1 secondary only. */
  days: Partial<Record<Region, number[]>>;
  /** Days with cardio done (or planned). */
  cardioDays: number[];
}

const zero = (): Count => ({ direct: 0, secondary: 0, extensions: 0 });
const weekday = (date: string) => (new Date(`${date}T12:00:00`).getDay() + 6) % 7;

/**
 * Set counts per muscle and region over the dates from `from` to `to` (both included). Actual counts
 * logged working sets of finished or in-progress sessions; planned counts the plans of sessions in the
 * range (all their sets, chained steps apart).
 */
export function coverage(sessions: Session[], cardio: CardioSession[], from: string, to: string, byId: Record<string, Exercise>, mode: 'actual' | 'planned' = 'actual'): Coverage {
  const out: Coverage = { version: TAXONOMY_VERSION, workingSets: 0, extensionSets: 0, unrated: 0, byMuscle: {}, byRegion: {}, unknown: { sets: 0, exercises: [] }, days: {}, cardioDays: [] };
  const inRange = (d: string) => d >= from && d <= to;
  const mapOf = new Map<string, MuscleMap | null>();
  const map = (id: string, attachment?: string) => {
    const k = `${id}|${attachment ?? ''}`;
    if (!mapOf.has(k)) mapOf.set(k, muscleMap(byId[id], attachment));
    return mapOf.get(k)!;
  };
  const mark = (r: Region, day: number, v: number) => {
    const row = (out.days[r] ??= [0, 0, 0, 0, 0, 0, 0]);
    row[day] = Math.max(row[day], v);
  };
  const addSets = (exerciseId: string, n: number, ext: number, day: number, attachment?: string) => {
    const m = map(exerciseId, attachment);
    if (!m) {
      out.unknown.sets += n;
      if (!out.unknown.exercises.includes(exerciseId)) out.unknown.exercises.push(exerciseId);
      return;
    }
    const regions = new Map<Region, Role>();
    for (const r of m.roles) {
      const c = (out.byMuscle[r.muscle] ??= zero());
      if (r.role === 'primary') { c.direct += n; c.extensions += ext; } else c.secondary += n;
      const parent = MUSCLES[r.muscle].parent;
      if (r.role === 'primary' || !regions.has(parent)) regions.set(parent, regions.get(parent) === 'primary' ? 'primary' : r.role);
    }
    // A parent counts once per set, as direct when any of its regions is worked directly.
    for (const [parent, role] of regions) {
      const c = (out.byRegion[parent] ??= zero());
      if (role === 'primary') { c.direct += n; c.extensions += ext; } else c.secondary += n;
      if (n > 0) mark(parent, day, role === 'primary' ? 2 : 1);
    }
  };

  for (const s of sessions) {
    if (!inRange(s.date)) continue;
    const day = weekday(s.date);
    if (mode === 'actual') {
      if (!s.startedAt && !s.finishedAt && !s.sets.length) continue;
      for (const x of s.sets) {
        if (x.warmup) continue;
        if (x.technique) { out.extensionSets += 1; addSets(x.exerciseId, 0, 1, day, x.attachment); continue; }
        out.workingSets += 1;
        if (x.rir === null) out.unrated += 1;
        addSets(x.exerciseId, 1, 0, day, x.attachment);
      }
    } else {
      if (s.finishedAt) continue;
      for (const p of s.plan) {
        const ext = p.setPlan ? p.setPlan.reduce((n, t) => n + (t.extensions?.length ?? 0), 0) : p.technique ? p.technique.count * (p.technique.on === 'all' ? p.sets : 1) : 0;
        out.workingSets += p.sets;
        out.extensionSets += ext;
        addSets(p.exerciseId, p.sets, ext, day, p.attachment);
      }
    }
  }
  for (const c of cardio) if (inRange(c.date) && (mode === 'actual' ? c.completed : !c.completed)) { const d = weekday(c.date); if (!out.cardioDays.includes(d)) out.cardioDays.push(d); }
  return out;
}

/** Fractional sets: direct plus `w` times secondary (w = 0, 0.5 or 1). */
export const fractional = (c: Count | undefined, w: 0 | 0.5 | 1) => (c ? c.direct + w * c.secondary : 0);

/** The Monday of a date's week, and its Sunday (local calendar). */
export function weekOf(date: string) {
  const d = new Date(`${date}T12:00:00`);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  const iso = (x: Date) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
  const end = new Date(d);
  end.setDate(d.getDate() + 6);
  return { from: iso(d), to: iso(end) };
}

/** Sets that count for a set list's working total, for callers that have only sets. */
export const countable = (sets: WorkoutSet[]) => sets.filter((x) => !x.warmup && !x.technique).length;
