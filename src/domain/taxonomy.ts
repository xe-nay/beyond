// Muscle taxonomy, version 2, and the weekly set counts built on it.
//
// Finer than the body map's parts: the chest's clavicular, sternal and costal heads, the triceps' long
// head apart from the lateral and medial heads, the glutes' maximus apart from medius and minimus. Built
// on anatomy.ts (each exercise's muscle groups, narrowed by the muscles it names, then the study-based
// rules there), with a few rules of its own, each stated. Attribution to a region is an estimate from
// joint actions and published comparisons (mostly EMG and a few growth studies), not a measure of where
// muscle grows. An exercise with nothing mapped is counted as unknown, never as zero.
//
// Each role says how it is known: its confidence (high only for a growth study comparing exactly that;
// moderate for muscle-activity studies, which show where work goes, not where muscle grows; low for
// joint-action reasoning and the catalog's own lists), the evidence behind it (EVIDENCE, each checked
// against its published abstract, or marked unverified) and whether it was verified. Stabilizers hold
// a joint or the trunk still while others move it: listed apart and never counted as sets. No
// activation percentages are given anywhere: the studies do not support turning them into set counts.
//
// Counting follows the handoff's rules: a working set counts once in the session total; once for each
// muscle it works directly (primary) or indirectly (secondary); a parent group (chest, triceps) once
// per set even when the set works two of its regions; warm-ups never; drop and rest-pause steps apart.
// "Fractional" sets = direct + weight × secondary, the weight chosen (0, 0.5 or 1): a population-level
// modelling choice (Pelland et al. 2026), not a measured individual effect.
import { anatomy, type Part } from './anatomy.ts';
import { REGIONS, straight } from './calc.ts';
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

export type Role = 'primary' | 'secondary' | 'stabilizer';
/** How the role is known: a growth (hypertrophy) study, a muscle-activity study, joint actions, or the catalog's muscle lists. */
export type Basis = 'hypertrophy' | 'activation' | 'anatomy' | 'catalog';
export interface MuscleRole {
  muscle: Muscle;
  role: Role;
  /** Kept for older readers: 'study' when a study is behind it. */
  confidence: 'study' | 'anatomy' | 'catalog';
  /** high: a growth study of this comparison; moderate: activity studies; low: reasoning or catalog lists. */
  level: 'high' | 'moderate' | 'low';
  basis: Basis;
  /** The study behind it (a key of EVIDENCE), when there is one. */
  evidence?: EvidenceKey;
  /** verified: the study's abstract was checked for this claim; unverified: named but not checked; derived: no study, joint actions. */
  verification: 'verified' | 'unverified' | 'derived';
  /** Which part of the muscle or which position it favours, in words, when the evidence says so. */
  emphasis?: string;
  why: string;
}
export interface MuscleMap { version: string; roles: MuscleRole[]; source: string | null }

export type EvidenceKey = 'maeo2023' | 'kinoshita2023' | 'rodriguezRidao2020' | 'ema2016' | 'campos2020';
/**
 * The studies the mapping leans on, each checked against its published abstract on 11 December 2026:
 * what it measured, and so how far it can be trusted. Activity (EMG) shows where work goes during the
 * exercise; only growth studies show where muscle was gained.
 */
export const EVIDENCE: Record<EvidenceKey, { cite: string; id: string; measured: 'hypertrophy' | 'activation'; finding: string; checked: string }> = {
  maeo2023: { cite: 'Maeo S. et al. 2023, Eur J Sport Sci 23(7):1240–1250', id: 'PMID 35819335', measured: 'hypertrophy', finding: 'Overhead cable elbow extensions grew the triceps long head about 1.5 times as much as the same exercise with the arm at the side (12 weeks, MRI).', checked: '2026-12-11' },
  kinoshita2023: { cite: 'Kinoshita M. et al. 2023, Front Physiol 14:1272106', id: 'doi:10.3389/fphys.2023.1272106', measured: 'hypertrophy', finding: 'Standing calf raises grew the gastrocnemius far more than seated ones; soleus growth was similar (12 weeks, MRI).', checked: '2026-12-11' },
  rodriguezRidao2020: { cite: 'Rodríguez-Ridao D. et al. 2020, Int J Environ Res Public Health 17(19):7339', id: 'PMID 33049982', measured: 'activation', finding: 'Upper (clavicular) chest activity peaked at a 30° bench; the middle and lower parts at 0°; past 45° the front delts took over (EMG at 60% 1RM).', checked: '2026-12-11' },
  ema2016: { cite: 'Ema R. et al. 2016, Eur J Appl Physiol 116:1031–1041', id: 'doi:10.1007/s00421-016-3363-5', measured: 'activation', finding: 'The rectus femoris works much more in knee extensions than in the leg press; the vasti alike in both (EMG).', checked: '2026-12-11' },
  campos2020: { cite: 'Campos Y.A.C. et al. 2020, J Hum Kinet', id: 'J Hum Kinet 2020 (deltoid portions in resistance-trained men)', measured: 'activation', finding: 'Shoulder press: front delt most; lateral raise and shoulder press: side delt more than bench press or flys (EMG).', checked: '2026-12-11' },
};

/** The evidence a body-map rule names (anatomy.ts source text), when it is one checked here. */
const evidenceOf = (source: string | null): EvidenceKey | undefined => {
  if (!source) return undefined;
  if (/Maeo/.test(source)) return 'maeo2023';
  if (/Kinoshita/.test(source)) return 'kinoshita2023';
  if (/Rodr[ií]guez-Ridao/.test(source) && !/Earlier studies/.test(source)) return 'rodriguezRidao2020';
  if (/Ema et al/.test(source)) return 'ema2016';
  if (/Campos/.test(source)) return 'campos2020';
  return undefined;
};

/** Which regions an exercise works and how (primary or secondary), with how sure and why; null when unknown. */
export function muscleMap(e: Exercise | undefined, attachment?: string): MuscleMap | null {
  const a = anatomy(e, attachment);
  if (!e || !a) return null;
  const name = e.name.toLowerCase();
  const has = (re: RegExp) => re.test(name);
  const roles = new Map<Muscle, MuscleRole>();
  const ev = evidenceOf(a.source);
  const rank: Record<Role, number> = { primary: 3, secondary: 2, stabilizer: 1 };
  const put = (m: Muscle, role: Role, confidence: MuscleRole['confidence'], why: string, emphasis?: string) => {
    const was = roles.get(m);
    if (was && rank[was.role] >= rank[role]) return;
    // What backs it: the checked study when the rule names one, else joint actions or the catalog's list.
    const study = confidence === 'study' ? ev : undefined;
    const basis: Basis = study ? EVIDENCE[study].measured : confidence === 'study' ? 'activation' : confidence === 'anatomy' ? 'anatomy' : 'catalog';
    roles.set(m, {
      muscle: m, role, confidence, basis, why,
      level: study && EVIDENCE[study].measured === 'hypertrophy' ? 'high' : confidence === 'study' ? 'moderate' : 'low',
      verification: study ? 'verified' : confidence === 'study' ? 'unverified' : 'derived',
      ...(study ? { evidence: study } : {}), ...(emphasis ? { emphasis } : {}),
    });
  };
  const sure: MuscleRole['confidence'] = a.source ? 'study' : 'catalog';
  for (const [part, level] of a.parts) {
    const role: Role = level >= 3 ? 'primary' : 'secondary';
    if (part === 'lowerChest') {
      // The sternal head works in flat pressing and flys; decline and dips favour the costal (lowest) fibres.
      if (has(/decline|\bdips?\b|high[- ]to[- ]low/)) {
        put('chest-costal', role, 'study', 'Decline, dips and high-to-low cable lines favour the lowest chest fibres.', 'lowest fibres');
        put('chest-sternal', 'secondary', 'anatomy', 'The mid chest still works in a decline press.');
      } else put('chest-sternal', role, sure, 'Flat pressing and flys work the mid (sternal) chest most.');
      continue;
    }
    if (part === 'triceps') {
      // The long head crosses the shoulder: stretched overhead, it works (and grew) more there (Maeo et al.
      // 2023); pressing and pushdowns lean on the lateral and medial heads.
      // Extensions only: an overhead press straightens the elbow too, but is a press (below).
      if (has(/french|skull/) || (has(/extension|triceps?\b/) && has(/overhead|over[- ]head|behind[- ]the[- ]head|lying/) && !has(/press/))) {
        put('triceps-long', role, 'study', 'Overhead and lying extensions stretch the long head (Maeo et al. 2023).', 'stretched (arm overhead)');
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
    if (m) put(m, role, a.source && level >= 2 ? 'study' : 'catalog', a.note && level >= 2 ? a.note : `From the exercise's ${level >= 3 ? 'main' : 'helping'} muscles.`, m === 'chest-clavicular' && part === 'upperChest' && level >= 3 ? 'upper fibres (incline about 30°)' : m === 'gastrocnemius' && level >= 3 ? 'knee straight' : m === 'soleus' && level >= 3 ? 'knee bent' : undefined);
  }
  if (!roles.size) return null;
  // Stabilizers: muscles that hold the trunk or a joint while the movers work. Joint-action reasoning
  // only (low confidence); listed apart and never counted as sets.
  const free = !['machine', 'cable', 'smith'].includes(e.equipment);
  const stab = (m: Muscle, why: string) => put(m, 'stabilizer', 'anatomy', why);
  const standing = !/seated|lying|bench|incline|decline|machine|supported|chest[- ]supported|prone|kneeling/.test(name);
  if (free && has(/squat|deadlift|lunge|split squat|step[- ]up|good morning|romanian|\brdl\b|clean|snatch|thruster|carry|farmer/)) {
    stab('erectors', 'The back muscles keep the spine still under the load.');
    stab('rectus-abdominis', 'The abs brace the trunk under the load.');
    stab('obliques', 'The obliques brace the trunk and stop it twisting.');
  }
  if (free && standing && has(/overhead press|shoulder press|military press|push press|arnold/)) {
    stab('rectus-abdominis', 'Standing, the abs keep the ribs down while pressing overhead.');
    stab('erectors', 'Standing, the back muscles hold the trunk upright under the bar.');
  }
  if (has(/bench press|chest press|push[- ]?up|dumbbell press|\bdips?\b|overhead press|shoulder press|military press/)) stab('teres-cuff', 'The rotator cuff keeps the upper arm centred in the shoulder while pressing.');
  if (has(/push[- ]?up|plank|ab wheel|rollout/)) stab('rectus-abdominis', 'The abs hold the body in a straight line.');
  if (free && has(/bent[- ]over|pendlay|t[- ]bar|yates|good morning|romanian|\brdl\b|deadlift/)) stab('erectors', 'Bent over, the back muscles hold the trunk still.');
  if (has(/deadlift|row|pull[- ]?up|chin[- ]?up|pulldown|shrug|carry|farmer|hang/)) stab('brachioradialis-flexors', 'The forearm flexors hold the grip.');
  if (has(/single[- ]leg|one[- ]leg|lunge|split squat|bulgarian|step[- ]up|pistol/)) stab('glute-med-min', 'On one leg, the side glutes keep the hips level.');
  return { version: TAXONOMY_VERSION, roles: [...roles.values()], source: a.source };
}

// ---------------------------------------------------------------------------------------------------
// The one exercise → region mapping every count uses

/** A region's role from muscle roles: direct when any of its muscles is worked directly; stabilizers never. */
function parentsOf(roles: MuscleRole[]) {
  const out = new Map<Region, 'primary' | 'secondary'>();
  for (const r of roles) {
    if (r.role === 'stabilizer') continue;
    const parent = MUSCLES[r.muscle].parent;
    if (r.role === 'primary') out.set(parent, 'primary');
    else if (!out.has(parent)) out.set(parent, 'secondary');
  }
  return out;
}

const roleCache = new WeakMap<Exercise, Map<string, Map<Region, 'primary' | 'secondary'>>>();
/**
 * How an exercise works each body region (direct or helping), with the cable attachment when it changes
 * that (a wide bar on a row: rear delts direct): from the muscle map (anatomy rules over the catalog); the
 * catalog's own lists only when the map has nothing (no exercise in today's catalog, kept for added ones).
 * Each region once. Every count of sets per region, group or muscle reads this (ADR 0004).
 */
export function regionRoles(e: Exercise | undefined, attachment?: string): Map<Region, 'primary' | 'secondary'> {
  if (!e) return new Map();
  let byAttachment = roleCache.get(e);
  if (!byAttachment) roleCache.set(e, (byAttachment = new Map()));
  const key = attachment ?? '';
  const hit = byAttachment.get(key);
  if (hit) return hit;
  const m = muscleMap(e, attachment);
  let out: Map<Region, 'primary' | 'secondary'>;
  if (m) out = parentsOf(m.roles);
  else {
    out = new Map(e.primary.map((r) => [r, 'primary' as const]));
    for (const r of e.secondary) if (!out.has(r)) out.set(r, 'secondary');
  }
  byAttachment.set(key, out);
  return out;
}

/**
 * The regions a list of exercises works, for a body map or a label: direct ones, and helping ones not also
 * direct. Give sets (or anything with exerciseId and attachment) to count the attachment used.
 */
export function regionsOf(items: (string | { exerciseId: string; attachment?: string })[], byId: Record<string, Exercise>) {
  const primary = new Set<Region>();
  const secondary = new Set<Region>();
  for (const x of items) {
    const [id, attachment] = typeof x === 'string' ? [x, undefined] : [x.exerciseId, x.attachment];
    for (const [r, role] of regionRoles(byId[id], attachment)) (role === 'primary' ? primary : secondary).add(r);
  }
  return { primary: [...primary], secondary: [...secondary].filter((r) => !primary.has(r)) };
}

/** Working sets per region over sessions: 1 for a direct set, `secondary` for a helping one. Steps are not sets. */
export function regionSets(sessions: Session[], byId: Record<string, Exercise>, secondary = 0.5) {
  const out = Object.fromEntries(REGIONS.map((r) => [r, 0])) as Record<Region, number>;
  for (const s of sessions)
    for (const set of straight(s.sets))
      for (const [r, role] of regionRoles(byId[set.exerciseId], set.attachment)) out[r] += role === 'primary' ? 1 : secondary;
  return out;
}

/** Planned working sets per region for one workout: 1 for a direct set, `secondary` for a helping one. */
export function planRegionSets(plan: { exerciseId: string; attachment?: string; sets: number }[], byId: Record<string, Exercise>, secondary = 0.5) {
  const out = new Map<Region, number>();
  for (const p of plan)
    for (const [r, role] of regionRoles(byId[p.exerciseId], p.attachment)) out.set(r, (out.get(r) ?? 0) + p.sets * (role === 'primary' ? 1 : secondary));
  return [...out].map(([region, sets]) => ({ region, sets })).sort((a, b) => b.sets - a.sets);
}

/**
 * Working sets per group of regions (the radar's buckets), each set at most once per group: 1 when it works
 * any of the group's regions directly, else `secondary` when it helps. A leg press set is one Legs set.
 */
export function groupSets(sessions: Session[], byId: Record<string, Exercise>, groups: { key: string; regions: Region[] }[], secondary = 0.5) {
  const out: Record<string, number> = Object.fromEntries(groups.map((g) => [g.key, 0]));
  for (const s of sessions)
    for (const set of straight(s.sets)) {
      const roles = regionRoles(byId[set.exerciseId], set.attachment);
      for (const g of groups) {
        const hit = g.regions.map((r) => roles.get(r)).filter(Boolean);
        if (hit.includes('primary')) out[g.key] += 1;
        else if (hit.length) out[g.key] += secondary;
      }
    }
  return out;
}

// ---------------------------------------------------------------------------------------------------
// Weekly counts

/** Sets where a muscle works directly, helps (secondary), holds still (stabilizer: never in totals), and chained steps apart. */
export interface Count { direct: number; secondary: number; extensions: number; stabilizer: number }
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

const zero = (): Count => ({ direct: 0, secondary: 0, extensions: 0, stabilizer: 0 });
const weekday = (date: string) => (new Date(`${date}T12:00:00`).getDay() + 6) % 7;

/**
 * What counts in a range and mode, set by set (or planned exercise by exercise): working sets `n`, steps
 * `ext`, the weekday. Coverage and its "fed by" list both read it, so they always agree.
 */
function* contributions(sessions: Session[], from: string, to: string, mode: 'actual' | 'planned' | 'remaining') {
  for (const s of sessions) {
    if (s.date < from || s.date > to) continue;
    const day = weekday(s.date);
    if (mode === 'actual') {
      if (!s.startedAt && !s.finishedAt && !s.sets.length) continue;
      for (const x of s.sets) {
        if (x.warmup) continue;
        yield x.technique
          ? { exerciseId: x.exerciseId, attachment: x.attachment, n: 0, ext: 1, day, unrated: false }
          : { exerciseId: x.exerciseId, attachment: x.attachment, n: 1, ext: 0, day, unrated: x.rir === null };
      }
    } else {
      if (mode === 'remaining' && (s.finishedAt || s.startedAt || s.sets.length)) continue;
      // A workout marked missed is no longer planned (it stays in the history as missed).
      if (s.missed && !s.sets.length) continue;
      // A workout added on the fly has no plan of its own: nothing planned for it.
      if (mode === 'planned' && s.source !== 'import' && !s.programId) continue;
      for (const p of s.base ?? s.plan) {
        const ext = p.setPlan ? p.setPlan.reduce((n, t) => n + (t.extensions?.length ?? 0), 0) : p.technique ? p.technique.count * (p.technique.on === 'all' ? p.sets : 1) : 0;
        yield { exerciseId: p.exerciseId, attachment: p.attachment, n: p.sets, ext, day, unrated: false };
      }
    }
  }
}

/** The exercises whose working sets fed a region in a range and mode, with their set counts, most first. */
export function feedersOf(sessions: Session[], from: string, to: string, byId: Record<string, Exercise>, mode: 'actual' | 'planned' | 'remaining', region: Region) {
  const n = new Map<string, number>();
  // As coverage counts them: an exercise with no muscle map is "unknown" there, so it feeds no region here.
  for (const c of contributions(sessions, from, to, mode)) if (c.n && muscleMap(byId[c.exerciseId], c.attachment) && regionRoles(byId[c.exerciseId], c.attachment).has(region)) n.set(c.exerciseId, (n.get(c.exerciseId) ?? 0) + c.n);
  return [...n].sort((a, b) => b[1] - a[1]);
}

/**
 * Set counts per muscle and region over the dates from `from` to `to` (both included). Actual counts
 * logged working sets of finished or in-progress sessions; planned counts the plans of sessions in the
 * range (all their sets, chained steps apart).
 * mode: 'actual' = sets logged; 'planned' = the whole week's plan (workouts done counted by the plan they
 * were started from, so "planned" and "done" can be compared); 'remaining' = plans not started yet.
 */
export function coverage(sessions: Session[], cardio: CardioSession[], from: string, to: string, byId: Record<string, Exercise>, mode: 'actual' | 'planned' | 'remaining' = 'actual'): Coverage {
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
    for (const r of m.roles) {
      const c = (out.byMuscle[r.muscle] ??= zero());
      if (r.role === 'stabilizer') { c.stabilizer += n; continue; }
      if (r.role === 'primary') { c.direct += n; c.extensions += ext; } else c.secondary += n;
    }
    const regions = parentsOf(m.roles);
    // A parent counts once per set, as direct when any of its regions is worked directly.
    for (const [parent, role] of regions) {
      const c = (out.byRegion[parent] ??= zero());
      if (role === 'primary') { c.direct += n; c.extensions += ext; } else c.secondary += n;
      if (n > 0) mark(parent, day, role === 'primary' ? 2 : 1);
    }
  };

  for (const c of contributions(sessions, from, to, mode)) {
    if (c.n) { out.workingSets += c.n; if (c.unrated) out.unrated += 1; }
    out.extensionSets += c.ext;
    addSets(c.exerciseId, c.n, c.ext, c.day, c.attachment);
  }
  for (const c of cardio) if (inRange(c.date) && (mode === 'actual' ? c.completed : mode === 'planned' || !c.completed)) { const d = weekday(c.date); if (!out.cardioDays.includes(d)) out.cardioDays.push(d); }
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
