// Training plan format version 2: every working set written out (top and back-off sets, relative
// loads), drop and rest-pause steps chained to a named set, supersets and giant sets with their own
// transition and round rest, plan revisions and patches. Version 1 files keep their own reader
// (importer.ts); this file registers itself there for version 2.
//
// Strict by design: a field this app does not know, a reference to a set that does not exist or comes
// later, an exercise name that is not an exact catalog name or id: nothing is imported and each error
// says where, what was expected and what to change. Nothing in a file is ever run as code.
import { ATTACHMENTS } from './attachments.ts';
import { exactResolver, finishImport, readIntervals, registerV2, resolver, textHash, type ImportResult } from './importer.ts';
import { readRules, type Rule } from './rules.ts';
import { STEP_LABEL, stepLines } from './steps.ts';
import type { CardioSession, Exercise, ExerciseGroup, Extension, LoadPlan, Prescription, Session, SetTarget, WorkoutSet } from './types.ts';

const ID = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
/** Files bigger than this are refused before reading (a year of daily entries is far below it). */
export const MAX_FILE_CHARS = 2_000_000;

/** One problem found in a file: where, what was expected, what came, and what to change. */
export interface Problem { path: string; expected: string; got?: unknown; fix?: string }
const show = (v: unknown) => {
  const s = typeof v === 'string' ? `"${v}"` : JSON.stringify(v);
  return s === undefined ? 'nothing' : s.length > 60 ? `${s.slice(0, 57)}…` : s;
};
export const problemText = (p: Problem) => `${p.path}: expected ${p.expected}${p.got !== undefined ? `, got ${show(p.got)}` : ''}.${p.fix ? ` ${p.fix}` : ''}`;

/** Checks of one file, collecting every problem instead of stopping at the first. */
class Check {
  problems: Problem[] = [];
  add(path: string, expected: string, got?: unknown, fix?: string) { this.problems.push({ path, expected, got, fix }); }
  /** Unknown keys are errors in version 2 (an AI's invented field must not be silently dropped). */
  keys(o: any, path: string, allowed: string[], required: string[] = []) {
    if (!o || typeof o !== 'object' || Array.isArray(o)) { this.add(path, 'an object', o); return false; }
    for (const k of Object.keys(o)) if (!allowed.includes(k)) this.add(`${path}.${k}`, `one of the known fields (${allowed.join(', ')})`, k, 'Remove it, or use a supported field.');
    for (const k of required) if (o[k] === undefined) this.add(`${path}.${k}`, 'this required field', undefined, 'Add it.');
    return true;
  }
  int(v: unknown, path: string, lo: number, hi: number, optional = false): number | undefined {
    if (v === undefined && optional) return undefined;
    if (typeof v !== 'number' || !Number.isInteger(v) || v < lo || v > hi) { this.add(path, `a whole number ${lo}–${hi}`, v); return undefined; }
    return v;
  }
  num(v: unknown, path: string, lo: number, hi: number, optional = false): number | undefined {
    if (v === undefined && optional) return undefined;
    if (typeof v !== 'number' || !Number.isFinite(v) || v < lo || v > hi) { this.add(path, `a number ${lo}–${hi}`, v); return undefined; }
    return v;
  }
  id(v: unknown, path: string): string | undefined {
    if (typeof v !== 'string' || !ID.test(v)) { this.add(path, 'an id of letters, digits, "_", ".", ":" or "-" (starting with a letter or digit, up to 128)', v); return undefined; }
    return v;
  }
  /** Text of `min`–`max` characters (names and labels at least 1; notes may be empty). */
  str(v: unknown, path: string, max = 500, optional = true, min = 0): string | undefined {
    if (v === undefined && optional) return undefined;
    if (typeof v !== 'string' || v.length > max || v.length < min) { this.add(path, min ? `text of ${min}–${max} characters` : `text up to ${max} characters`, v); return undefined; }
    return v;
  }
  oneOf<T extends string>(v: unknown, path: string, values: readonly T[], optional = false): T | undefined {
    if (v === undefined && optional) return undefined;
    if (typeof v !== 'string' || !values.includes(v as T)) { this.add(path, `one of ${values.map((x) => `"${x}"`).join(', ')}`, v); return undefined; }
    return v as T;
  }
}

export const hashText = textHash;

/** What the app knows of a plan file it imported: its revision and content, for patches and re-imports. */
export interface PlanFile { id: string; revision: number; hash: string; name: string; version: 1 | 2; at: string }

// ---------------------------------------------------------------------------------------------------
// Reading a version 2 plan

type Existing = { sessions: Session[]; cardio: CardioSession[]; planFiles?: Record<string, PlanFile> };

function readLoad(c: Check, v: any, path: string): LoadPlan | undefined {
  if (!c.keys(v, path, ['mode', 'kg', 'referenceSetId', 'percent'], ['mode'])) return undefined;
  const mode = c.oneOf(v.mode, `${path}.mode`, ['auto', 'fixedKg', 'relative'] as const);
  if (mode === 'auto') {
    for (const k of ['kg', 'referenceSetId', 'percent']) if (v[k] !== undefined) c.add(`${path}.${k}`, 'nothing for "auto" (the weight comes from your history)', v[k], 'Remove it, or use "fixedKg".');
    return { mode: 'auto' };
  }
  if (mode === 'fixedKg') {
    if (v.referenceSetId !== undefined || v.percent !== undefined) c.add(path, 'only "kg" with "fixedKg"', v, 'Remove "referenceSetId" and "percent".');
    const kg = c.num(v.kg, `${path}.kg`, 0, 2000);
    return kg === undefined ? undefined : { mode: 'fixedKg', kg };
  }
  if (mode === 'relative') {
    if (v.kg !== undefined) c.add(`${path}.kg`, 'nothing with "relative" (the weight is a share of an earlier set)', v.kg, 'Remove it.');
    const ref = c.id(v.referenceSetId, `${path}.referenceSetId`);
    const percent = c.num(v.percent, `${path}.percent`, 1, 200);
    return ref && percent !== undefined ? { mode: 'relative', ref, percent } : undefined;
  }
  return undefined;
}

/** The step types a plan can chain to a working set, as written in a file. */
export const STEP_TYPES = ['dropSet', 'restPause', 'myoReps', 'cluster', 'mechanicalDrop', 'partials'] as const;
const TEMPO = /^(?:\d{1,2}|X)-(?:\d{1,2}|X)-(?:\d{1,2}|X)-(?:\d{1,2}|X)$/;

/**
 * Reads one step chained to a working set. A myo-rep series or a cluster's bouts are written once
 * (miniSets, clusters) and become that many steps, each with its own id (`<id>-1`, `<id>-2`...).
 */
export function readExtension(c: Check, v: any, path: string, find?: (name: string) => Exercise | null): Extension[] | undefined {
  const type = v && typeof v === 'object' ? c.oneOf(v.type, `${path}.type`, STEP_TYPES) : (c.add(path, 'a step object', v), undefined);
  if (!type) return undefined;
  const fields: Record<typeof STEP_TYPES[number], string[]> = {
    dropSet: ['loadPercent'],
    restPause: [],
    myoReps: ['miniSets', 'stopBelowReps'],
    cluster: ['clusters'],
    mechanicalDrop: ['variant', 'variantExerciseName', 'loadPercent'],
    partials: [],
  };
  const req: Record<typeof STEP_TYPES[number], string[]> = { dropSet: ['loadPercent'], restPause: [], myoReps: ['miniSets'], cluster: ['clusters'], mechanicalDrop: ['variant'], partials: [] };
  if (!c.keys(v, path, ['id', 'type', 'rir', 'maxReps', 'optional', 'restBeforeSeconds', ...fields[type]], ['id', 'type', 'rir', 'maxReps', 'optional', 'restBeforeSeconds', ...req[type]])) return undefined;
  const id = c.id(v.id, `${path}.id`);
  const rir = c.int(v.rir, `${path}.rir`, 0, 5);
  const maxReps = c.int(v.maxReps, `${path}.maxReps`, 1, type === 'cluster' ? 10 : 50);
  if (typeof v.optional !== 'boolean') c.add(`${path}.optional`, 'true or false', v.optional);
  const optional = !!v.optional;
  if (type === 'dropSet' || type === 'partials') {
    if (v.restBeforeSeconds !== 0) c.add(`${path}.restBeforeSeconds`, `0 for ${type === 'dropSet' ? 'a drop set (no rest before a drop)' : 'partials (done straight after the full reps)'}`, v.restBeforeSeconds, 'Set it to 0.');
    if (type === 'partials') return id && rir !== undefined && maxReps !== undefined ? [{ id, kind: 'partials', restBeforeSeconds: 0, rir, maxReps, optional }] : undefined;
    const pct = c.num(v.loadPercent, `${path}.loadPercent`, 5, 95);
    if (!id || rir === undefined || maxReps === undefined || pct === undefined) return undefined;
    return [{ id, kind: 'drop', loadPercent: pct, restBeforeSeconds: 0, rir, maxReps, optional }];
  }
  if (type === 'restPause') {
    const rest = c.int(v.restBeforeSeconds, `${path}.restBeforeSeconds`, 5, 60);
    if (!id || rir === undefined || maxReps === undefined || rest === undefined) return undefined;
    return [{ id, kind: 'restPause', restBeforeSeconds: rest, rir, maxReps, optional }];
  }
  if (type === 'myoReps') {
    const rest = c.int(v.restBeforeSeconds, `${path}.restBeforeSeconds`, 3, 30);
    const n = c.int(v.miniSets, `${path}.miniSets`, 1, 8);
    const stop = c.int(v.stopBelowReps, `${path}.stopBelowReps`, 1, 50, true);
    if (stop !== undefined && maxReps !== undefined && stop > maxReps) c.add(`${path}.stopBelowReps`, `at most maxReps (${maxReps})`, stop);
    if (!id || rir === undefined || maxReps === undefined || rest === undefined || n === undefined) return undefined;
    return Array.from({ length: n }, (_, k) => ({ id: `${id}-${k + 1}`, kind: 'myoRep' as const, restBeforeSeconds: rest, rir, maxReps, optional, ...(stop !== undefined ? { stopBelowReps: stop } : {}), series: { id, n: k + 1, of: n } }));
  }
  if (type === 'cluster') {
    const rest = c.int(v.restBeforeSeconds, `${path}.restBeforeSeconds`, 5, 60);
    const n = c.int(v.clusters, `${path}.clusters`, 1, 9);
    if (v.optional === true) c.add(`${path}.optional`, 'false (the bouts of a cluster are the set itself)', v.optional);
    if (!id || rir === undefined || maxReps === undefined || rest === undefined || n === undefined) return undefined;
    return Array.from({ length: n }, (_, k) => ({ id: `${id}-${k + 1}`, kind: 'cluster' as const, restBeforeSeconds: rest, rir, maxReps, optional: false, series: { id, n: k + 1, of: n } }));
  }
  // Mechanical drop: an easier variation straight after, same weight unless a share is given.
  const rest = c.int(v.restBeforeSeconds, `${path}.restBeforeSeconds`, 0, 30);
  const variant = c.str(v.variant, `${path}.variant`, 100, false, 1);
  const pct = c.num(v.loadPercent, `${path}.loadPercent`, 5, 100, true);
  let variantExerciseId: string | undefined;
  if (v.variantExerciseName !== undefined) {
    const e = typeof v.variantExerciseName === 'string' && find ? find(v.variantExerciseName) : null;
    if (!e) c.add(`${path}.variantExerciseName`, 'an exact catalog exercise name or id', v.variantExerciseName, 'Leave it out to name the variation in words only.');
    else variantExerciseId = e.id;
  }
  if (!id || rir === undefined || maxReps === undefined || rest === undefined || !variant) return undefined;
  return [{ id, kind: 'mechanicalDrop', restBeforeSeconds: rest, rir, maxReps, optional, variant, ...(pct !== undefined ? { loadPercent: pct } : {}), ...(variantExerciseId ? { variantExerciseId } : {}) }];
}

export function readWorkingSet(c: Check, v: any, path: string, find?: (name: string) => Exercise | null): SetTarget | undefined {
  const isHold = v && typeof v === 'object' && v.hold !== undefined;
  if (!c.keys(v, path, ['id', 'type', 'load', 'minReps', 'maxReps', 'rir', 'restSeconds', 'extensions', 'tempo', 'hold', 'rangeOfMotion'], ['id', 'type', 'load', 'rir', 'restSeconds', ...(isHold ? [] : ['minReps', 'maxReps'])])) return undefined;
  const id = c.id(v.id, `${path}.id`);
  const kind = c.oneOf(v.type, `${path}.type`, ['working', 'topSet', 'backOff'] as const);
  const load = readLoad(c, v.load, `${path}.load`);
  let minReps: number | undefined = 1;
  let maxReps: number | undefined = 1;
  let hold: SetTarget['hold'];
  if (isHold) {
    // A hold is timed: reps make no sense with it.
    for (const k of ['minReps', 'maxReps']) if (v[k] !== undefined) c.add(`${path}.${k}`, 'nothing with "hold" (a hold is timed, not counted)', v[k], 'Remove it, or remove "hold".');
    if (c.keys(v.hold, `${path}.hold`, ['minSeconds', 'maxSeconds'], ['minSeconds', 'maxSeconds'])) {
      const a = c.int(v.hold.minSeconds, `${path}.hold.minSeconds`, 1, 600);
      const b = c.int(v.hold.maxSeconds, `${path}.hold.maxSeconds`, 1, 600);
      if (a !== undefined && b !== undefined && a > b) c.add(`${path}.hold.maxSeconds`, `at least minSeconds (${a})`, b);
      if (a !== undefined && b !== undefined) hold = { minSeconds: a, maxSeconds: b };
    }
    if (v.extensions !== undefined) c.add(`${path}.extensions`, 'no steps after a hold', 'extensions', 'Remove "extensions" from the hold, or make it a set of reps.');
    if (v.tempo !== undefined) c.add(`${path}.tempo`, 'no tempo on a hold', v.tempo, 'Remove it.');
  } else {
    minReps = c.int(v.minReps, `${path}.minReps`, 1, 50);
    maxReps = c.int(v.maxReps, `${path}.maxReps`, 1, 50);
    if (minReps !== undefined && maxReps !== undefined && minReps > maxReps) c.add(`${path}.maxReps`, `at least minReps (${minReps})`, maxReps);
  }
  const rir = c.int(v.rir, `${path}.rir`, 0, 5);
  const restSeconds = c.int(v.restSeconds, `${path}.restSeconds`, 15, 600);
  let tempo: string | undefined;
  if (v.tempo !== undefined && !isHold) {
    if (typeof v.tempo !== 'string' || !TEMPO.test(v.tempo)) c.add(`${path}.tempo`, 'seconds per phase as "eccentric-bottom-concentric-top", such as "3-1-1-0" (X = as fast as controlled)', v.tempo);
    else tempo = v.tempo;
  }
  const rom = c.oneOf(v.rangeOfMotion, `${path}.rangeOfMotion`, ['full', 'lengthenedPartial'] as const, true);
  let extensions: Extension[] | undefined;
  if (v.extensions !== undefined && !isHold) {
    if (!Array.isArray(v.extensions) || !v.extensions.length || v.extensions.length > 5) c.add(`${path}.extensions`, 'a list of 1–5 steps (dropSet, restPause, myoReps, cluster, mechanicalDrop, partials)', v.extensions);
    else {
      extensions = v.extensions.flatMap((x: any, i: number) => readExtension(c, x, `${path}.extensions[${i}]`, find) ?? []);
      // A cluster is the set itself split into bouts: no intensity steps mixed into it.
      const kinds = new Set(extensions!.map((e) => e.kind));
      if (kinds.has('cluster') && kinds.size > 1) c.add(`${path}.extensions`, 'a cluster on its own (its bouts are the set; drops and the like belong on another set)', v.extensions.map((x: any) => x?.type));
      if (extensions!.length > 10) c.add(`${path}.extensions`, 'at most 10 steps in all (myo-rep mini-sets and cluster bouts each count)', extensions!.length);
    }
  }
  if (!id || !kind || !load || minReps === undefined || maxReps === undefined || rir === undefined || restSeconds === undefined || (isHold && !hold)) return undefined;
  return { id, kind, load, minReps, maxReps, rir, restSeconds, ...(extensions?.length ? { extensions } : {}), ...(tempo ? { tempo } : {}), ...(hold ? { hold } : {}), ...(rom === 'lengthenedPartial' ? { rom } : {}) };
}

/** A set target back as a version 2 file writes it (the inverse of readWorkingSet). */
export function writeSet(t: SetTarget) {
  return {
    id: t.id, type: t.kind,
    ...(t.hold ? { hold: { minSeconds: t.hold.minSeconds, maxSeconds: t.hold.maxSeconds } } : { minReps: t.minReps, maxReps: t.maxReps }),
    rir: t.rir, restSeconds: Math.max(15, Math.min(600, t.restSeconds)),
    load: t.load.mode === 'relative' ? { mode: 'relative', referenceSetId: t.load.ref, percent: t.load.percent } : t.load,
    ...(t.tempo ? { tempo: t.tempo } : {}),
    ...(t.rom ? { rangeOfMotion: t.rom } : {}),
    ...(t.extensions?.length ? { extensions: writeExtensions(t.extensions) } : {}),
  };
}

/** Steps back as a file writes them: a myo-rep series or a cluster's bouts once again. */
export function writeExtensions(list: Extension[]) {
  const out: Record<string, unknown>[] = [];
  const seen = new Set<string>();
  for (const e of list) {
    if (e.series) {
      if (seen.has(e.series.id)) continue;
      seen.add(e.series.id);
    }
    const base = { rir: e.rir, maxReps: e.maxReps, optional: e.optional };
    switch (e.kind) {
      case 'drop': out.push({ id: e.id, type: 'dropSet', loadPercent: Math.min(95, Math.max(5, e.loadPercent ?? 80)), restBeforeSeconds: 0, ...base }); break;
      case 'restPause': out.push({ id: e.id, type: 'restPause', restBeforeSeconds: Math.min(60, Math.max(5, e.restBeforeSeconds)), ...base }); break;
      case 'myoRep': out.push({ id: e.series?.id ?? e.id, type: 'myoReps', miniSets: e.series?.of ?? 1, restBeforeSeconds: Math.min(30, Math.max(3, e.restBeforeSeconds)), ...(e.stopBelowReps ? { stopBelowReps: e.stopBelowReps } : {}), ...base }); break;
      case 'cluster': out.push({ id: e.series?.id ?? e.id, type: 'cluster', clusters: e.series?.of ?? 1, restBeforeSeconds: Math.min(60, Math.max(5, e.restBeforeSeconds)), ...base, maxReps: Math.min(10, e.maxReps), optional: false }); break;
      case 'mechanicalDrop': out.push({ id: e.id, type: 'mechanicalDrop', variant: e.variant ?? STEP_LABEL.mechanicalDrop.one, restBeforeSeconds: Math.min(30, e.restBeforeSeconds), ...(e.loadPercent !== undefined ? { loadPercent: e.loadPercent } : {}), ...base }); break;
      case 'partials': out.push({ id: e.id, type: 'partials', restBeforeSeconds: 0, ...base }); break;
    }
  }
  return out;
}

/** Reads a parsed version 2 file. Exercise names must match the catalog exactly (name or id). */
export function parseV2(file: any, all: Exercise[], existing: Existing): ImportResult {
  const out: ImportResult = { sessions: [], cardio: [], rows: [], errors: [], rest: [], period: null, plannedInPeriod: [], doneInPeriod: 0 };
  const c = new Check();
  const find = exactResolver(all);
  // A close catalog name, offered in the error only (never used without the file saying it).
  const near = resolver(all);
  const nameFix = (v: unknown, base: string) => {
    const hit = typeof v === 'string' ? near(v) : null;
    return hit ? `Use "${hit.name}" if that is the exercise (exact names only).` : base;
  };
  c.keys(file, '$', ['format', 'version', 'id', 'revision', 'name', 'metadata', 'entries', 'rules'], ['format', 'version', 'id', 'revision', 'entries']);
  const fileId = c.id(file.id, '$.id') ?? 'import';
  const revision = c.int(file.revision, '$.revision', 1, 1_000_000) ?? 1;
  c.str(file.name, '$.name', 200, true, 1);
  if (file.metadata !== undefined && c.keys(file.metadata, '$.metadata', ['timezone', 'goal', 'priorityMuscles'])) {
    c.str(file.metadata.timezone, '$.metadata.timezone', 64, true, 1);
    c.str(file.metadata.goal, '$.metadata.goal', 64, true, 1);
    if (file.metadata.priorityMuscles !== undefined && (!Array.isArray(file.metadata.priorityMuscles) || file.metadata.priorityMuscles.length > 100 || file.metadata.priorityMuscles.some((x: unknown) => typeof x !== 'string')))
      c.add('$.metadata.priorityMuscles', 'a list of up to 100 muscle names', file.metadata.priorityMuscles);
  }
  const rules: Rule[] = file.rules === undefined ? [] : readRules(file.rules, '$.rules', (path, expected, got, fix) => c.add(path, expected, got, fix));
  if (!Array.isArray(file.entries) || !file.entries.length || file.entries.length > 366) c.add('$.entries', 'a list of 1–366 entries', Array.isArray(file.entries) ? `${file.entries.length} entries` : file.entries);
  const entries: any[] = Array.isArray(file.entries) ? file.entries.slice(0, 366) : [];
  const entryIds = new Set<string>();

  entries.forEach((entry: any, i: number) => {
    const at = `$.entries[${i}]`;
    if (!entry || typeof entry !== 'object') return c.add(at, 'an entry object', entry);
    const eid = c.id(entry.id, `${at}.id`);
    if (eid && entryIds.has(eid)) c.add(`${at}.id`, 'an id not used by another entry', eid, 'Give each entry its own id.');
    if (eid) entryIds.add(eid);
    if (typeof entry.date !== 'string' || !DATE.test(entry.date) || Number.isNaN(Date.parse(entry.date))) c.add(`${at}.date`, 'a date as YYYY-MM-DD', entry.date);
    const type = c.oneOf(entry.type, `${at}.type`, ['strength', 'cardio', 'rest'] as const);
    if (entry.performed !== undefined) c.add(`${at}.performed`, 'no results in a version 2 plan (a plan has no performed data)', 'performed', 'Send past workouts as a version 1 history file.');
    if (!eid || !type) return;
    const id = `imp-${fileId}-${eid}`;

    if (type === 'rest') {
      c.keys(entry, at, ['id', 'date', 'name', 'notes', 'type'], ['id', 'date', 'type']);
      c.str(entry.name, `${at}.name`, 200, true, 1);
      c.str(entry.notes, `${at}.notes`, 2000);
      out.rest.push(entry.date);
      // A rest day replaces what is only planned that day (never what was done).
      const clashes = [
        ...existing.sessions.filter((x) => !x.startedAt && (x.date === entry.date || x.id === id)).map((x) => ({ id: x.id, name: x.name, kind: 'plan' as const })),
        ...existing.cardio.filter((x) => !x.completed && (x.date === entry.date || x.id === id)).map((x) => ({ id: x.id, name: x.name ?? x.activity, kind: 'plan' as const })),
      ];
      out.rows.push({ id, date: entry.date, name: entry.name ?? 'Rest day', type: 'rest', kind: 'plan', status: 'new', clashes });
      return;
    }

    if (type === 'cardio') {
      c.keys(entry, at, ['id', 'date', 'name', 'notes', 'type', 'intervals'], ['id', 'date', 'type', 'intervals']);
      c.str(entry.name, `${at}.name`, 200, true, 1);
      c.str(entry.notes, `${at}.notes`, 2000);
      // Version 2 names the activity (version 1 files may leave it to the default).
      if (!entry.intervals || typeof entry.intervals !== 'object' || Array.isArray(entry.intervals)) return c.add(`${at}.intervals`, 'an object with the cardio settings', entry.intervals);
      if (typeof entry.intervals.activityType !== 'string') return c.add(`${at}.intervals.activityType`, 'the activity, such as "Running" or "Cycling"', entry.intervals.activityType);
      // The machine and pace fields are read by the same decoder as version 1, so every machine,
      // range and cue it knows works here too.
      const plan = readIntervals(entry.intervals ?? {});
      if (typeof plan === 'string') return c.add(`${at}.intervals`, 'cardio settings the app can run', undefined, plan);
      const minutes = Math.round((plan.warmupSeconds + plan.rounds * plan.workSeconds + (plan.rounds - 1) * plan.recoverySeconds + plan.cooldownSeconds) / 60);
      const cs: CardioSession = { id, date: entry.date, activity: plan.activity, plan, notes: entry.notes ?? '', ...(entry.name ? { name: String(entry.name) } : {}), minutes, distanceKm: null, rpe: null, avgHr: null, completed: false };
      const prev = existing.cardio.find((x) => x.id === id);
      if (prev?.completed) return c.add(at, 'an entry id that is not already a logged session', eid, 'Use a new id: a plan never overwrites a logged session.');
      out.cardio.push(cs);
      const clashes = existing.cardio.filter((x) => x.id !== id && x.date === cs.date).map((x) => ({ id: x.id, name: x.activity, kind: x.completed ? 'history' as const : 'plan' as const }));
      out.rows.push({ id, date: cs.date, name: entry.name ?? cs.activity, type: 'cardio', kind: 'plan', status: !prev ? 'new' : JSON.stringify(prev) === JSON.stringify(cs) ? 'same' : 'changed', clashes });
      return;
    }

    // Strength
    c.keys(entry, at, ['id', 'date', 'name', 'notes', 'type', 'objective', 'durationTargetMinutes', 'exercises', 'groups'], ['id', 'date', 'type', 'exercises']);
    c.str(entry.name, `${at}.name`, 200, true, 1);
    c.str(entry.notes, `${at}.notes`, 2000);
    c.str(entry.objective, `${at}.objective`, 500, true, 1);
    const duration = c.int(entry.durationTargetMinutes, `${at}.durationTargetMinutes`, 1, 600, true);
    if (!Array.isArray(entry.exercises) || !entry.exercises.length || entry.exercises.length > 100) return c.add(`${at}.exercises`, 'a list of 1–100 exercises', entry.exercises);
    const occ = new Map<string, { exerciseId: string; sets: number; index: number }>();
    const setIds = new Set<string>();
    const extIds = new Set<string>();
    const plan: Prescription[] = [];
    entry.exercises.forEach((x: any, j: number) => {
      const ep = `${at}.exercises[${j}]`;
      if (!c.keys(x, ep, ['id', 'name', 'exerciseId', 'priority', 'setup', 'notes', 'warmups', 'workingSets', 'alternatives', 'unilateral', 'progression'], ['id', 'name', 'workingSets'])) return;
      const oid = c.id(x.id, `${ep}.id`);
      c.str(x.name, `${ep}.name`, 200, false, 1);
      if (oid && occ.has(oid)) c.add(`${ep}.id`, 'an exercise id not used twice in this entry', oid);
      const byName = typeof x.name === 'string' ? find(x.name) : null;
      const byId = x.exerciseId !== undefined ? (typeof x.exerciseId === 'string' ? find(x.exerciseId) : null) : null;
      if (x.exerciseId !== undefined && !byId) c.add(`${ep}.exerciseId`, 'a catalog exercise id', x.exerciseId, 'Copy the id from the exercise list, or leave it out and give the exact name.');
      if (x.exerciseId === undefined && !byName) c.add(`${ep}.name`, 'an exact catalog exercise name', x.name, nameFix(x.name, 'Copy the name from the exercise list; version 2 does not guess close names.'));
      if (byId && byName && byId.id !== byName.id) c.add(`${ep}.exerciseId`, `the same exercise as the name ("${byName.name}")`, x.exerciseId, 'Make the name and the id agree.');
      const e = byId ?? byName;
      // The same exercise may come back later in the entry (each place is its own instance, with its own id).
      const priority = c.oneOf(x.priority, `${ep}.priority`, ['essential', 'high', 'optional'] as const, true);
      const progression = c.oneOf(x.progression, `${ep}.progression`, ['rir', 'double', 'reps', 'fixed'] as const, true);
      let unilateral: Prescription['unilateral'];
      if (x.unilateral !== undefined && c.keys(x.unilateral, `${ep}.unilateral`, ['startSide', 'sideRestSeconds'], ['startSide', 'sideRestSeconds'])) {
        const side = c.oneOf(x.unilateral.startSide, `${ep}.unilateral.startSide`, ['left', 'right', 'weaker'] as const);
        const rest = c.int(x.unilateral.sideRestSeconds, `${ep}.unilateral.sideRestSeconds`, 0, 180);
        if (side && rest !== undefined) unilateral = { startSide: side, sideRestSeconds: rest };
      }
      let setup: Prescription['setup'];
      let attachment: string | undefined;
      if (x.setup !== undefined && c.keys(x.setup, `${ep}.setup`, ['benchAngleDeg', 'equipmentProfileId', 'grip', 'attachment'])) {
        const angle = c.num(x.setup.benchAngleDeg, `${ep}.setup.benchAngleDeg`, 0, 90, true);
        const profile = x.setup.equipmentProfileId === undefined ? undefined : c.id(x.setup.equipmentProfileId, `${ep}.setup.equipmentProfileId`);
        const grip = c.str(x.setup.grip, `${ep}.setup.grip`, 100, true, 1);
        attachment = c.oneOf(x.setup.attachment, `${ep}.setup.attachment`, ATTACHMENTS.map((a) => a.id), true);
        setup = { ...(angle !== undefined ? { benchAngleDeg: angle } : {}), ...(profile ? { equipmentProfileId: profile } : {}), ...(grip ? { grip } : {}) };
      }
      const notes = c.str(x.notes, `${ep}.notes`, 1000);
      let warmups: { share: number; reps: number; rest?: number }[] = [];
      if (x.warmups !== undefined) {
        if (!Array.isArray(x.warmups) || x.warmups.length > 6) c.add(`${ep}.warmups`, 'a list of up to 6 warm-ups', x.warmups);
        else warmups = x.warmups.flatMap((w: any, k: number) => {
          const wp = `${ep}.warmups[${k}]`;
          if (!c.keys(w, wp, ['percent', 'reps', 'restSeconds'], ['percent', 'reps', 'restSeconds'])) return [];
          const pct = c.num(w.percent, `${wp}.percent`, 1, 100);
          const reps = c.int(w.reps, `${wp}.reps`, 1, 50);
          const rest = c.int(w.restSeconds, `${wp}.restSeconds`, 0, 600);
          return pct !== undefined && reps !== undefined && rest !== undefined ? [{ share: Math.round(pct) / 100, reps, rest }] : [];
        });
      }
      const alternatives: { exerciseId: string; reason: string }[] = [];
      if (x.alternatives !== undefined) {
        if (!Array.isArray(x.alternatives) || x.alternatives.length > 10) c.add(`${ep}.alternatives`, 'a list of up to 10 alternatives', x.alternatives);
        else x.alternatives.forEach((a: any, k: number) => {
          const ap = `${ep}.alternatives[${k}]`;
          if (!c.keys(a, ap, ['name', 'reason', 'loadMode'], ['name', 'reason', 'loadMode'])) return;
          const alt = typeof a.name === 'string' ? find(a.name) : null;
          if (!alt) c.add(`${ap}.name`, 'an exact catalog exercise name', a.name, nameFix(a.name, 'Copy the name from the exercise list.'));
          const reason = c.str(a.reason, `${ap}.reason`, 200, false, 1);
          c.oneOf(a.loadMode, `${ap}.loadMode`, ['independent'] as const);
          if (alt && reason) alternatives.push({ exerciseId: alt.id, reason });
        });
      }
      if (!Array.isArray(x.workingSets) || !x.workingSets.length || x.workingSets.length > 10) return c.add(`${ep}.workingSets`, 'a list of 1–10 working sets', x.workingSets);
      const sets: SetTarget[] = [];
      x.workingSets.forEach((w: any, k: number) => {
        const sp = `${ep}.workingSets[${k}]`;
        const t = readWorkingSet(c, w, sp, find);
        if (!t) return;
        if (setIds.has(t.id)) c.add(`${sp}.id`, 'a set id not used elsewhere in this entry', t.id);
        setIds.add(t.id);
        for (const [m, ext] of (t.extensions ?? []).entries()) {
          if (extIds.has(ext.id) || setIds.has(ext.id)) c.add(`${sp}.extensions[${m}].id`, 'an id not used elsewhere in this entry', ext.id);
          extIds.add(ext.id);
        }
        // A relative load points back to an earlier set of this same exercise.
        if (t.load.mode === 'relative') {
          const ref = t.load.ref;
          const before = sets.findIndex((y) => y.id === ref);
          if (ref === t.id) c.add(`${sp}.load.referenceSetId`, 'an earlier set of this exercise, not the set itself', ref);
          else if (before < 0) c.add(`${sp}.load.referenceSetId`, 'the id of an earlier working set of this same exercise', ref, x.workingSets.some((y: any) => y?.id === ref) ? 'It points to a later set: reorder the sets.' : 'No earlier set of this exercise has that id.');
        }
        sets.push(t);
      });
      if (!oid || !e || sets.length !== x.workingSets.length) return;
      occ.set(oid, { exerciseId: e.id, sets: sets.length, index: j });
      const first = sets[0];
      plan.push({
        exerciseId: e.id, occurrence: oid, sets: sets.length, minReps: first.minReps, maxReps: first.maxReps, rir: first.rir, restSeconds: first.restSeconds,
        loadKg: first.load.mode === 'fixedKg' ? first.load.kg : null,
        warmupSets: warmups.length, ...(warmups.length ? { warmups } : {}),
        setPlan: sets,
        ...(priority ? { priority } : {}), ...(setup && Object.keys(setup).length ? { setup } : {}), ...(attachment ? { attachment } : {}),
        ...(notes ? { notes } : {}), ...(alternatives.length ? { alternatives } : {}),
        ...(unilateral ? { unilateral } : {}), ...(progression ? { progression } : {}),
      });
    });

    // Groups: members contiguous and in the same order as the exercise list, equal set counts.
    const groups: ExerciseGroup[] = [];
    if (entry.groups !== undefined) {
      if (!Array.isArray(entry.groups) || entry.groups.length > 50) c.add(`${at}.groups`, 'a list of up to 50 groups', entry.groups);
      else {
        const member = new Map<string, string>();
        const gids = new Set<string>();
        entry.groups.forEach((g: any, k: number) => {
          const gp = `${at}.groups[${k}]`;
          if (!c.keys(g, gp, ['id', 'type', 'members', 'rounds', 'transitionSeconds', 'restBetweenRoundsSeconds'], ['id', 'type', 'members', 'rounds', 'transitionSeconds', 'restBetweenRoundsSeconds'])) return;
          const gid = c.id(g.id, `${gp}.id`);
          if (gid && gids.has(gid)) c.add(`${gp}.id`, 'a group id not used twice', gid);
          if (gid) gids.add(gid);
          const gtype = c.oneOf(g.type, `${gp}.type`, ['superset', 'giantSet', 'circuit'] as const);
          const rounds = c.int(g.rounds, `${gp}.rounds`, 1, 10);
          const transition = c.int(g.transitionSeconds, `${gp}.transitionSeconds`, 0, 600);
          const roundRest = c.int(g.restBetweenRoundsSeconds, `${gp}.restBetweenRoundsSeconds`, 0, 600);
          if (!Array.isArray(g.members) || g.members.length < 2 || g.members.length > 10) return c.add(`${gp}.members`, 'a list of 2–10 exercise ids from this entry', g.members);
          const idx: number[] = [];
          g.members.forEach((m: any, q: number) => {
            const o = typeof m === 'string' ? occ.get(m) : undefined;
            if (!o) return c.add(`${gp}.members[${q}]`, "the id of an exercise in this entry's list", m);
            if (member.has(m)) c.add(`${gp}.members[${q}]`, 'an exercise in one group only', m, `It is already in group "${member.get(m)}".`);
            member.set(m, gid ?? '?');
            if (rounds !== undefined && o.sets !== rounds) c.add(`${gp}.members[${q}]`, `${rounds} working sets (one per round)`, `${o.sets} sets`, 'Give every member as many sets as the group has rounds; uneven rounds are not supported yet.');
            idx.push(o.index);
          });
          if (idx.length === g.members.length && idx.some((v, q) => q > 0 && v !== idx[q - 1] + 1)) c.add(`${gp}.members`, 'exercises listed one after another, in this order, in the exercise list', g.members, 'Move the members next to each other in "exercises".');
          if (gid && gtype && rounds !== undefined && transition !== undefined && roundRest !== undefined && idx.length === g.members.length) {
            groups.push({ id: gid, type: gtype === 'giantSet' ? 'giant' : gtype, members: [...g.members], rounds, transitionSeconds: transition, roundRestSeconds: roundRest });
            for (const p of plan) if (g.members.includes(p.occurrence)) p.superset = gid;
          }
        });
      }
    }

    const session: Session = {
      id, programId: null, dayId: null, name: entry.name ?? 'Imported session', date: entry.date, plan, sets: [],
      startedAt: null, finishedAt: null, sessionRpe: null, notes: entry.notes ?? '', source: 'import',
      ...(groups.length ? { groups } : {}), ...(entry.objective ? { objective: entry.objective } : {}), ...(duration ? { durationTargetMinutes: duration } : {}),
      ...(rules.length ? { rules } : {}),
    };
    const prev = existing.sessions.find((x) => x.id === id);
    if (prev && prev.startedAt && !prev.finishedAt) return c.add(at, 'an entry that is not in progress in the app', eid, 'Finish or discard that workout first.');
    out.sessions.push(session);
    const clashes = existing.sessions
      .filter((x) => x.id !== id && x.date === session.date && !(x.startedAt && !x.finishedAt) && (x.sets.length || x.finishedAt || !x.startedAt))
      .map((x) => ({ id: x.id, name: x.name, kind: x.finishedAt || x.sets.length ? 'history' as const : 'plan' as const }));
    out.rows.push({ id, date: session.date, name: session.name, type: 'strength', kind: 'plan', status: !prev ? 'new' : JSON.stringify(prev) === JSON.stringify(session) ? 'same' : 'changed', clashes });
  });

  // Revisions: an older revision than the one imported is refused, the same one with other content too.
  const known = existing.planFiles?.[fileId];
  const hash = hashText(JSON.stringify(file));
  if (known && known.version === 2) {
    if (revision < known.revision) c.add('$.revision', `${known.revision} or more (revision ${known.revision} of this plan is already imported)`, revision, 'Ask for the latest revision, or raise "revision".');
    else if (revision === known.revision && hash !== known.hash) c.add('$.revision', `a new revision number for changed content (revision ${revision} was imported with other content)`, revision, `Set "revision" to ${known.revision + 1}.`);
  }
  if (c.problems.length) return { ...out, sessions: [], cardio: [], rows: [], rest: [], errors: c.problems.slice(0, 50).map(problemText), problems: c.problems };
  out.source = { id: fileId, revision, hash, name: typeof file.name === 'string' ? file.name : fileId, version: 2 };
  return finishImport(out, existing);
}

registerV2(parseV2);

// ---------------------------------------------------------------------------------------------------
// Running a planned set: its target, its weight and the steps chained to it

/** The target of working set `i` (0-based): the v2 set as written, or the exercise's one target. */
/**
 * The rest after a round of a superset, giant set or circuit: the group's own round rest, else the rest of
 * the member that finishes the round (its set `setIndex`). The one rule for the timer and for the screen.
 */
export function roundRest(g: { roundRestSeconds: number } | undefined, last: Prescription, setIndex: number) {
  return g?.roundRestSeconds || targetAt(last, Math.min(setIndex, last.sets - 1)).restSeconds;
}

/**
 * How a group is named on screen: its letter as a version 1 file writes it ("A"), else A, B, C… in the
 * order its groups first appear in the plan (a version 2 group id such as "arms-pair" is the file's key,
 * not a label). Members are then A1, A2.
 */
export function groupLabel(plan: Pick<Prescription, 'superset'>[], id: string) {
  if (/^[A-Za-z]$/.test(id)) return id.toUpperCase();
  const ids = [...new Set(plan.map((p) => p.superset).filter((g): g is string => !!g && !/^[A-Za-z]$/.test(g)))];
  const taken = new Set(plan.map((p) => p.superset).filter((g): g is string => !!g && /^[A-Za-z]$/.test(g)).map((g) => g.toUpperCase()));
  const free = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').filter((c) => !taken.has(c));
  return free[ids.indexOf(id)] ?? id;
}

export function targetAt(p: Prescription, i: number): SetTarget {
  const t = p.setPlan?.[i];
  if (t) return t;
  return { id: `s${i + 1}`, kind: 'working', minReps: p.minReps, maxReps: p.maxReps, rir: p.rir, restSeconds: p.restSeconds, load: p.loadKg !== null ? { mode: 'fixedKg', kg: p.loadKg } : { mode: 'auto' } };
}

/**
 * Consecutive sets that ask the same thing, as one run: the same kind, reps (or hold), RIR, rest, tempo,
 * range of motion and load, with no steps chained to them. "3 × 10–12 · RIR 2 · 1:30" instead of three
 * lines. A set with steps, or a top set, stands alone.
 */
export function setRuns(sets: SetTarget[]): { first: number; count: number; t: SetTarget }[] {
  const same = (a: SetTarget, b: SetTarget) => a.kind === b.kind && a.kind !== 'topSet' && !a.extensions?.length && !b.extensions?.length
    && a.minReps === b.minReps && a.maxReps === b.maxReps && a.rir === b.rir && a.restSeconds === b.restSeconds
    && a.tempo === b.tempo && a.rom === b.rom && a.hold?.minSeconds === b.hold?.minSeconds && a.hold?.maxSeconds === b.hold?.maxSeconds
    && JSON.stringify(a.load) === JSON.stringify(b.load);
  const out: { first: number; count: number; t: SetTarget }[] = [];
  sets.forEach((t, i) => {
    const last = out[out.length - 1];
    if (last && same(last.t, t)) last.count += 1;
    else out.push({ first: i, count: 1, t });
  });
  return out;
}

/**
 * The steps chained to working set `i`: the v2 set's own, or a v1 technique turned into the same
 * steps (on the last set or every set; warm-ups never have any).
 */
export function chainAt(p: Prescription, i: number): Extension[] {
  if (p.setPlan) return p.setPlan[i]?.extensions ?? [];
  const t = p.technique;
  if (!t || (t.on === 'last' && i !== p.sets - 1)) return [];
  return Array.from({ length: t.count }, (_, k) => (t.kind === 'drop'
    ? { id: `s${i + 1}-d${k + 1}`, kind: 'drop' as const, loadPercent: 100 - (t.dropPercent ?? 20), restBeforeSeconds: 0, rir: 0, maxReps: 30, optional: true }
    : { id: `s${i + 1}-rp${k + 1}`, kind: 'restPause' as const, restBeforeSeconds: t.restSeconds ?? 15, rir: 0, maxReps: 15, optional: true }));
}

/**
 * The weight for working set `i` from the plan: fixed, or a share of an earlier set's actual weight
 * (its planned weight, marked provisional, until it is done); null for "auto" (the app's start-weight
 * rule and history decide).
 */
export function plannedLoad(p: Prescription, i: number, done: WorkoutSet[], auto: number | null): { kg: number | null; provisional: boolean; note: string | null } {
  const t = targetAt(p, i);
  if (t.load.mode === 'fixedKg') return { kg: t.load.kg, provisional: false, note: null };
  if (t.load.mode === 'auto') return { kg: auto, provisional: false, note: null };
  const ref = t.load.ref;
  const j = (p.setPlan ?? []).findIndex((x) => x.id === ref);
  if (j < 0 || j >= i) return { kg: null, provisional: true, note: null };
  const actual = done[j]?.loadKg;
  const base = actual ?? plannedLoad(p, j, done, auto).kg;
  if (base === null || base === undefined) return { kg: null, provisional: true, note: null };
  return { kg: (base * t.load.percent) / 100, provisional: actual === undefined, note: `${t.load.percent}% of set ${j + 1}${actual === undefined ? ' (as planned; it follows what you lift)' : ''}` };
}

// ---------------------------------------------------------------------------------------------------
// Patches: typed changes to a plan already imported, checked against its revision

/** `base`: the workouts as they were when the patch was read; applying is refused if any changed since. */
export interface PatchPreview { programId: string; from: number; to: number; changes: { entryId: string; date: string; title: string; detail: string }[]; sessions: Session[]; base: Session[]; errors: string[]; problems?: Problem[] }

export function readPatch(text: string, all: Exercise[], existing: { sessions: Session[]; planFiles: Record<string, PlanFile> }): PatchPreview {
  const fail = (errors: string[], problems?: Problem[]): PatchPreview => ({ programId: '', from: 0, to: 0, changes: [], sessions: [], base: [], errors, problems });
  if (text.length > MAX_FILE_CHARS) return fail(['The file is too large.']);
  let file: any;
  try { const a = text.indexOf('{'); const b = text.lastIndexOf('}'); file = JSON.parse(a >= 0 && b > a ? text.slice(a, b + 1) : text); } catch { return fail(['The patch is not valid JSON.']); }
  const c = new Check();
  const find = exactResolver(all);
  c.keys(file, '$', ['format', 'version', 'programId', 'baseRevision', 'operations'], ['format', 'version', 'programId', 'baseRevision', 'operations']);
  if (file?.format !== 'beyond-training-patch') c.add('$.format', '"beyond-training-patch"', file?.format);
  if (file?.version !== 1) c.add('$.version', '1', file?.version, file?.version > 1 ? 'This app reads patch version 1.' : undefined);
  const programId = c.id(file?.programId, '$.programId') ?? '';
  const base = c.int(file?.baseRevision, '$.baseRevision', 1, 1_000_000);
  const known = existing.planFiles[programId];
  if (programId && !known) c.add('$.programId', 'the id of a plan imported in this app', programId, 'Import the plan first.');
  else if (known && base !== undefined && base !== known.revision) c.add('$.baseRevision', `${known.revision} (the plan's current revision)`, base, base < known.revision ? 'This patch is stale or already applied: ask for one made from the current revision.' : 'This patch is for a revision the app does not have.');
  if (!Array.isArray(file?.operations) || !file.operations.length || file.operations.length > 100) c.add('$.operations', 'a list of 1–100 operations', file?.operations);
  if (c.problems.length) return fail(c.problems.map(problemText), c.problems);

  // Work on copies; nothing is kept unless every operation applies.
  const copies = new Map<string, Session>();
  const sessionOf = (entryId: string, path: string) => {
    const id = `imp-${programId}-${entryId}`;
    if (copies.has(id)) return copies.get(id)!;
    const s = existing.sessions.find((x) => x.id === id);
    if (!s) { c.add(`${path}.entryId`, 'an entry of this plan', entryId); return null; }
    if (s.startedAt || s.finishedAt || s.sets.length) { c.add(`${path}.entryId`, 'a workout not started yet (history is never patched)', entryId); return null; }
    const copy: Session = JSON.parse(JSON.stringify(s));
    copies.set(id, copy);
    return copy;
  };
  const exerciseOf = (s: Session, oid: string, path: string) => {
    const i = s.plan.findIndex((p) => (p.occurrence ?? p.exerciseId) === oid);
    if (i < 0) c.add(`${path}.exerciseId`, "an exercise id in that entry", oid);
    return i;
  };
  const changes: PatchPreview['changes'] = [];
  file.operations.forEach((op: any, i: number) => {
    const at = `$.operations[${i}]`;
    const kind = c.oneOf(op?.operation, `${at}.operation`, ['replaceExercise', 'replaceSet', 'addExtension', 'removeExtension'] as const);
    if (!kind) return;
    const fields: Record<string, string[]> = {
      replaceExercise: ['operation', 'entryId', 'exerciseId', 'replacement', 'preservePrescription'],
      replaceSet: ['operation', 'entryId', 'exerciseId', 'setId', 'replacement'],
      addExtension: ['operation', 'entryId', 'exerciseId', 'setId', 'extension'],
      removeExtension: ['operation', 'entryId', 'exerciseId', 'setId', 'extensionId'],
    };
    if (!c.keys(op, at, fields[kind], fields[kind])) return;
    const s = sessionOf(String(op.entryId), at);
    if (!s) return;
    const k = exerciseOf(s, String(op.exerciseId), at);
    if (k < 0) return;
    const p = s.plan[k];
    const name = (id: string) => all.find((e) => e.id === id)?.name ?? id;
    if (kind === 'replaceExercise') {
      if (!c.keys(op.replacement, `${at}.replacement`, ['name'], ['name'])) return;
      if (op.preservePrescription !== true) return c.add(`${at}.preservePrescription`, 'true (sets and targets carry over; only the exercise changes)', op.preservePrescription);
      const e = typeof op.replacement.name === 'string' ? find(op.replacement.name) : null;
      if (!e) return c.add(`${at}.replacement.name`, 'an exact catalog exercise name or id', op.replacement.name);
      const was = p.exerciseId;
      // Loads do not carry over between different machines: fixed weights become "from history".
      const setPlan = p.setPlan?.map((t) => (t.load.mode === 'fixedKg' ? { ...t, load: { mode: 'auto' as const } } : t));
      s.plan[k] = { ...p, exerciseId: e.id, loadKg: null, attachment: undefined, ...(setPlan ? { setPlan } : {}) };
      // Groups list plan keys (occurrence ids), which stay; older ones listed the exercise id.
      s.groups = s.groups?.map((g) => ({ ...g, members: g.members.map((m) => (m === was && !p.occurrence ? e.id : m)) }));
      changes.push({ entryId: op.entryId, date: s.date, title: `${name(was)} → ${e.name}`, detail: `${p.sets} sets kept · weights start from ${e.name}'s own history` });
      return;
    }
    const set = (p.setPlan ?? []).findIndex((t) => t.id === op.setId);
    if (!p.setPlan || set < 0) return c.add(`${at}.setId`, 'a working set id of that exercise (a version 2 set)', op.setId);
    if (kind === 'replaceSet') {
      const t = readWorkingSet(c, op.replacement, `${at}.replacement`, find);
      if (!t) return;
      if (t.id !== op.setId) return c.add(`${at}.replacement.id`, `the same id as the set replaced ("${op.setId}")`, t.id);
      if (t.load.mode === 'relative') {
        const ref = t.load.ref;
        if (p.setPlan.findIndex((x) => x.id === ref) < 0 || p.setPlan.findIndex((x) => x.id === ref) >= set) return c.add(`${at}.replacement.load.referenceSetId`, 'an earlier set of this exercise', ref);
      }
      p.setPlan[set] = t;
      changes.push({ entryId: op.entryId, date: s.date, title: `${name(p.exerciseId)} · set ${set + 1}`, detail: `${t.minReps === t.maxReps ? t.minReps : `${t.minReps}–${t.maxReps}`} reps · RIR ${t.rir} · rest ${t.restSeconds}s` });
    } else if (kind === 'addExtension') {
      const ext = readExtension(c, op.extension, `${at}.extension`, find);
      if (!ext?.length) return;
      if (p.setPlan[set].hold) return c.add(`${at}.setId`, 'a set of reps (a hold takes no steps)', op.setId);
      const used = new Set(s.plan.flatMap((x) => (x.setPlan ?? []).flatMap((t) => [t.id, ...(t.extensions ?? []).flatMap((y) => [y.id, ...(y.series ? [y.series.id] : [])])])));
      const head = ext[0].series?.id ?? ext[0].id;
      if (used.has(head) || ext.some((y) => used.has(y.id))) return c.add(`${at}.extension.id`, 'an id not used in that entry', head);
      const list = p.setPlan[set].extensions ?? [];
      const kinds = new Set([...list, ...ext].map((y) => y.kind));
      if (kinds.has('cluster') && kinds.size > 1) return c.add(`${at}.extension`, 'a cluster on its own on a set', op.extension?.type);
      if (list.length + ext.length > 10) return c.add(`${at}.extension`, 'at most 10 steps on one set', list.length + ext.length);
      p.setPlan[set] = { ...p.setPlan[set], extensions: [...list, ...ext] };
      changes.push({ entryId: op.entryId, date: s.date, title: `${name(p.exerciseId)} · set ${set + 1}`, detail: `+ ${stepLines(ext).map((y) => y.text).join('; ')}` });
    } else {
      const list = p.setPlan[set].extensions ?? [];
      // A series (myo-reps, cluster bouts) is removed whole by its id.
      if (!list.some((y) => y.id === op.extensionId || y.series?.id === op.extensionId)) return c.add(`${at}.extensionId`, 'an extension of that set', op.extensionId);
      const rest = list.filter((y) => y.id !== op.extensionId && y.series?.id !== op.extensionId);
      p.setPlan[set] = { ...p.setPlan[set], ...(rest.length ? { extensions: rest } : { extensions: undefined }) };
      changes.push({ entryId: op.entryId, date: s.date, title: `${name(p.exerciseId)} · set ${set + 1}`, detail: `− ${op.extensionId}` });
    }
    // Keep the exercise-level fields in step with the first set.
    const f = p.setPlan[0];
    s.plan[k] = { ...p, minReps: f.minReps, maxReps: f.maxReps, rir: f.rir, restSeconds: f.restSeconds };
  });
  if (c.problems.length) return fail(c.problems.slice(0, 50).map(problemText), c.problems);
  const untouched = existing.sessions.filter((x) => copies.has(x.id));
  return { programId, from: known.revision, to: known.revision + 1, changes, sessions: [...copies.values()], base: untouched, errors: [] };
}
