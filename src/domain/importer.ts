// One dated training file for plans and history. Entries with a "performed" block become history;
// the rest become scheduled sessions. Also reads the earlier "kinetic-training" v1 files.
import { findMachine, MACHINES, readSettings } from './machines.ts';
import { parseAttachment } from './attachments.ts';
import { defaultImplements } from './equipment.ts';
import { paceInText, readPace } from './track.ts';
import type { CardioSegment, CardioSession, Exercise, IntervalPlan, MachineSettings, PaceRange, Prescription, Session, Technique, WorkoutSet } from './types.ts';
import { counted, LONGEST, MOST_SECONDS } from './timed.ts';

/** Something already in the app on the same date and of the same type as an imported entry. */
export interface Clash { id: string; name: string; kind: 'plan' | 'history' }
export interface ImportRow {
  id: string; // id the entry gets in the app
  date: string;
  name: string;
  type: 'strength' | 'cardio' | 'rest';
  kind: 'plan' | 'history';
  status: 'new' | 'same' | 'changed'; // changed: this entry was imported before and differs now
  clashes: Clash[];
}

export interface ImportResult {
  sessions: Session[];
  cardio: CardioSession[];
  rows: ImportRow[];
  errors: string[];
  rest: string[]; // dates the file marks as rest days
  period: { from: string; until: string } | null; // first and last date in the file
  /** What the app already plans inside the period (not started), which "replace" removes. */
  plannedInPeriod: { id: string; date: string; name: string; type: 'strength' | 'cardio' }[];
  /** Workouts and cardio already done inside the period; always kept. */
  doneInPeriod: number;
  /** Version 2: each problem with its place in the file (the same as `errors`, structured). */
  problems?: { path: string; expected: string; got?: unknown; fix?: string }[];
  /** The plan file and revision, kept by the app to check later revisions and patches. */
  source?: { id: string; revision: number; hash: string; name: string; version: 1 | 2 };
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** Everyday names that would otherwise land on a variant. */
const ALIASES: Record<string, string> = {
  'squat': 'squat', 'back-squat': 'squat', 'deadlift': 'deadlift', 'bench': 'bench-press', 'bench-press': 'bench-press',
  'overhead-press': 'ohp', 'military-press': 'ohp', 'shoulder-press': 'ohp', 'ohp': 'ohp',
  'barbell-row': 'barbell-row', 'bent-over-row': 'barbell-row', 'row': 'barbell-row',
  'hip-thrust': 'hip-thrust', 'bicep-curl': 'bicep-curl', 'biceps-curl': 'bicep-curl', 'curl': 'bicep-curl',
  'dip': 'dips', 'dips': 'dips', 'chin-up': 'chin-ups', 'chin-ups': 'chin-ups', 'calf-raise': 'machine-calf-raise',
  'lateral-raise': 'lateral-raise', 'lateral-raises': 'lateral-raise', 'side-lateral-raise': 'lateral-raise',
  'pull-up': 'pull-up', 'pull-ups': 'pull-up', 'pullups': 'pull-up', 'push-up': 'push-up', 'push-ups': 'push-up', 'pushups': 'push-up',
};

const words = (s: string) => slug(s).split('-').filter(Boolean).map((w) => (w.length > 3 && w.endsWith('s') ? w.slice(0, -1) : w));

/** Built once per catalog (it never changes while the app runs). */
const once = <T,>(build: (all: Exercise[]) => T) => {
  const made = new WeakMap<Exercise[], T>();
  return (all: Exercise[]): T => {
    let v = made.get(all);
    if (v === undefined) made.set(all, (v = build(all)));
    return v;
  };
};

/** The JSON in a text, tolerating a reply pasted from a chat: code fences or a sentence around it. Throws when there is none. */
export function readJson(text: string) {
  const a = text.indexOf('{');
  const b = text.lastIndexOf('}');
  return JSON.parse(a >= 0 && b > a ? text.slice(a, b + 1) : text);
}

/**
 * What an imported entry meets on its day (its own earlier import excepted), for the choice of what to keep:
 * a workout or a run meets others of its kind, logged or planned; a rest day only what is planned.
 */
type Day = { sessions: Session[]; cardio: CardioSession[] };
export const clashesOf = {
  strength: (on: Day, date: string, id: string) => on.sessions
    .filter((x) => x.id !== id && x.date === date && !(x.startedAt && !x.finishedAt) && (x.sets.length || x.finishedAt || !x.startedAt))
    .map((x) => ({ id: x.id, name: x.name, kind: x.finishedAt || x.sets.length ? 'history' as const : 'plan' as const })),
  cardio: (on: Day, date: string, id: string) => on.cardio
    .filter((x) => x.id !== id && x.date === date)
    .map((x) => ({ id: x.id, name: x.activity, kind: x.completed ? 'history' as const : 'plan' as const })),
  /** Replaces what is only planned that day (never what was done), including an entry imported before under the same id. */
  rest: (on: Day, date: string, id: string) => [
    ...on.sessions.filter((x) => !x.startedAt && (x.date === date || x.id === id)).map((x) => ({ id: x.id, name: x.name, kind: 'plan' as const })),
    ...on.cardio.filter((x) => !x.completed && (x.date === date || x.id === id)).map((x) => ({ id: x.id, name: x.name ?? x.activity, kind: 'plan' as const })),
  ],
};
/** A rest day read from a plan file. */
export function addRest(out: ImportResult, on: Day, entry: { date: string; name?: string }, id: string) {
  out.rest.push(entry.date);
  out.rows.push({ id, date: entry.date, name: entry.name ?? 'Rest day', type: 'rest', kind: 'plan', status: 'new', clashes: clashesOf.rest(on, entry.date, id) });
}
/** Compared with the entry imported before under the same id. */
export const statusOf = (prev: unknown, next: unknown) => (!prev ? 'new' as const : JSON.stringify(prev) === JSON.stringify(next) ? 'same' as const : 'changed' as const);

/** Finds an exercise by our id, a free-exercise-db id, its name, or failing that the shortest name holding every word ("bench press" → Barbell Bench Press). */
export const resolver = once(function resolver(all: Exercise[]) {
  const byId = new Map(all.map((e) => [e.id, e]));
  const byName = new Map(all.map((e) => [slug(e.name), e]));
  const indexed = all.map((e) => ({ e, w: words(e.name) }));
  // Extra words cost 1 each; a plain equipment word costs less, and the main catalog wins ties.
  const cost = (w: string[], want: string[], id: string) =>
    w.filter((x) => !want.includes(x)).reduce((n, x) => n + (x === 'barbell' ? 0.3 : x === 'dumbbell' ? 0.5 : 1), 0) + (id.startsWith('f-') ? 0.1 : 0);
  return (ref: string) => {
    const key = ALIASES[slug(ref)] ?? ref;
    const hit = byId.get(key) ?? byId.get(slug(key)) ?? byId.get(`f-${slug(key)}`) ?? byName.get(slug(key));
    if (hit) return hit;
    const want = words(key);
    if (!want.length) return null;
    let best: { e: Exercise; c: number } | null = null;
    for (const x of indexed) {
      if (!want.every((w) => x.w.includes(w))) continue;
      const c = cost(x.w, want, x.e.id);
      if (!best || c < best.c) best = { e: x.e, c };
    }
    return best?.e ?? null;
  };
});

/** The cardio activities the app knows, and everyday words for them. */
export const CARDIO_ACTIVITIES = ['Running', 'Walking', 'Cycling', 'Rowing', 'Swimming', 'Elliptical', 'Stairs', 'HIIT'] as const;
const ACTIVITY_WORDS: Record<string, (typeof CARDIO_ACTIVITIES)[number]> = {
  run: 'Running', running: 'Running', jog: 'Running', jogging: 'Running', 'run-walk': 'Running', treadmill: 'Running',
  walk: 'Walking', walking: 'Walking', hike: 'Walking', hiking: 'Walking',
  cycle: 'Cycling', cycling: 'Cycling', bike: 'Cycling', biking: 'Cycling', spin: 'Cycling',
  row: 'Rowing', rowing: 'Rowing', rower: 'Rowing', swim: 'Swimming', swimming: 'Swimming',
  elliptical: 'Elliptical', 'cross-trainer': 'Elliptical', stairs: 'Stairs', stair: 'Stairs', 'stair-climber': 'Stairs', stairmaster: 'Stairs',
  hiit: 'HIIT', circuit: 'HIIT',
};

const PHASES = ['warmup', 'work', 'recovery', 'cooldown'] as const;

/** An "intervals" block as a plan, or a sentence saying what is wrong with it. */
export function readIntervals(iv: any): IntervalPlan | string {
  // The machine, when there is one, sets the activity unless one it allows is given.
  const machine = iv.machine === undefined || iv.machine === null || iv.machine === '' ? undefined : findMachine(iv.machine);
  if (iv.machine && !machine) return `machine "${iv.machine}" is not one of ${MACHINES.map((m) => m.id).join(', ')}.`;
  const name = String(iv.activityType ?? iv.activity ?? machine?.activities[0] ?? 'Running');
  const activity = CARDIO_ACTIVITIES.find((a) => a.toLowerCase() === name.toLowerCase()) ?? ACTIVITY_WORDS[slug(name)];
  if (!activity) return `activityType "${name}" is not one of ${CARDIO_ACTIVITIES.join(', ')}.`;
  if (machine && !machine.activities.includes(activity)) return `a ${machine.name} session is ${machine.activities.join(' or ')}, not ${activity}.`;
  // Seconds, or the same field in minutes ("warmupMinutes": 5).
  const time = (key: string, lo: number, hi: number): number | string => {
    const v = iv[`${key}Seconds`] ?? (iv[`${key}Minutes`] !== undefined ? +iv[`${key}Minutes`] * 60 : undefined);
    if (v === undefined || v === null) return 0;
    const n = Math.round(+v);
    return Number.isFinite(n) && n >= lo && n <= hi ? n : `${key}Seconds must be a number from ${lo} to ${hi}.`;
  };
  const warmupSeconds = time('warmup', 0, 3600);
  const workSeconds = time('work', 5, 14400);
  const recoverySeconds = time('recovery', 0, 3600);
  const cooldownSeconds = time('cooldown', 0, 3600);
  for (const v of [warmupSeconds, workSeconds, recoverySeconds, cooldownSeconds]) if (typeof v === 'string') return v;
  const unit = String(iv.paceUnit ?? 'km').toLowerCase().startsWith('mi') ? 'mi' : 'km';
  // A pace as written: a number is seconds per km; text without a unit takes the paceUnit. undefined = unreadable.
  const paceOf = (raw: unknown, cue: unknown) => {
    const text = typeof raw === 'string' && unit === 'mi' && !/\/|per/i.test(raw) ? `${raw} /mi` : raw;
    const own = readPace(text);
    return own === undefined ? undefined : own ?? paceInText(typeof cue === 'string' ? cue : '');
  };
  // On a treadmill a pace is a belt speed: 7:30 /km is 8 km/h (no GPS to coach it indoors).
  const withSpeed = (settings: MachineSettings | undefined, pace: PaceRange | null) =>
    pace && machine?.id === 'treadmill' && !settings?.speedKmh ? { ...settings, speedKmh: { lo: 3600 / pace.slow, hi: 3600 / pace.fast } } : settings;

  // Segments: the main part as steps in order, each with its own time, effort, pace and machine settings.
  let segments: CardioSegment[] | undefined;
  if (iv.segments !== undefined && iv.segments !== null) {
    if (!Array.isArray(iv.segments) || !iv.segments.length) return 'segments must be a list such as [{ "minutes": 10, "settings": { "inclinePct": 6 } }].';
    if (iv.segments.length > 40) return 'segments can have at most 40 steps.';
    segments = [];
    for (const [i, g] of (iv.segments as any[]).entries()) {
      const at = `segments[${i + 1}]`;
      if (!g || typeof g !== 'object' || Array.isArray(g)) return `${at} must be an object such as { "minutes": 10 }.`;
      const raw = g.seconds ?? (g.minutes !== undefined ? +g.minutes * 60 : undefined);
      const seconds = Math.round(+raw);
      if (raw === undefined || !Number.isFinite(seconds) || seconds < 5 || seconds > 14400) return `${at} needs "seconds" (5 to 14400) or "minutes".`;
      const kind = g.kind ?? g.type;
      if (kind !== undefined && !['work', 'recovery', 'easy', 'rest'].includes(String(kind).toLowerCase())) return `${at}: kind must be "work" or "recovery".`;
      let settings: MachineSettings | undefined;
      if (g.settings !== undefined && g.settings !== null) {
        if (!machine) return `${at}: settings need a "machine" (${MACHINES.map((m) => m.id).join(', ')}).`;
        const read = readSettings(machine, g.settings, `${at}.settings`);
        if (typeof read === 'string') return read;
        if (Object.keys(read).length) settings = read;
      }
      const pace = paceOf(g.pace, g.cue);
      if (pace === undefined) return `${at}: pace ${JSON.stringify(g.pace)} is not a pace. Write "7:30", "7:15-8:15" or "7:30 /km".`;
      const cue = g.cue === undefined || g.cue === null ? '' : String(g.cue);
      settings = withSpeed(settings, pace);
      segments.push({
        seconds,
        ...(['recovery', 'easy', 'rest'].includes(String(kind ?? '').toLowerCase()) ? { kind: 'recovery' as const } : {}),
        ...(cue ? { cue } : {}), ...(pace ? { pace } : {}), ...(settings ? { settings } : {}),
      });
    }
  }
  if (!workSeconds && !segments) return 'cardio needs workSeconds (or workMinutes), or segments.';
  const rounds = iv.rounds === undefined ? 1 : Math.round(+iv.rounds);
  if (!Number.isFinite(rounds) || rounds < 1 || rounds > 50) return 'rounds must be a whole number from 1 to 50.';
  const countdown = iv.countdownSeconds ?? iv.countdown ?? 5;
  if (!Number.isFinite(+countdown) || +countdown < 0 || +countdown > 30) return 'countdownSeconds must be 0 to 30.';

  const plan: IntervalPlan = {
    activity, warmupSeconds: warmupSeconds as number,
    // With segments, "work" is their total: what older screens and the history show.
    workSeconds: segments ? segments.reduce((n, g) => n + g.seconds, 0) : (workSeconds as number), recoverySeconds: recoverySeconds as number,
    rounds, cooldownSeconds: cooldownSeconds as number,
    workCue: String(iv.workCue ?? ''), recoveryCue: String(iv.recoveryCue ?? ''),
    ...(iv.warmupCue ? { warmupCue: String(iv.warmupCue) } : {}), ...(iv.cooldownCue ? { cooldownCue: String(iv.cooldownCue) } : {}),
    countdown: Math.round(+countdown),
    ...(unit === 'mi' ? { paceUnit: 'mi' as const } : {}),
    ...(machine ? { machine: machine.id } : {}),
    ...(segments ? { segments } : {}),
  };
  for (const k of PHASES) {
    const raw = iv[`${k}Settings`];
    if (raw === undefined || raw === null) continue;
    if (!machine) return `${k}Settings needs a "machine" (${MACHINES.map((m) => m.id).join(', ')}).`;
    const settings = readSettings(machine, raw, `${k}Settings`);
    if (typeof settings === 'string') return settings;
    if (Object.keys(settings).length) plan[`${k}Settings`] = settings;
  }
  for (const k of PHASES) {
    const raw = iv[`${k}Pace`];
    // Without a pace field, a pace written in the cue ("Easy walk 10:00–12:00 min/km") counts.
    const pace = paceOf(raw, iv[`${k}Cue`]);
    if (pace === undefined) return `${k}Pace ${JSON.stringify(raw)} is not a pace. Write "7:30", "7:15-8:15" or "7:30 /km".`;
    if (pace) plan[`${k}Pace`] = pace;
    const settings = withSpeed(plan[`${k}Settings`], pace);
    if (settings) plan[`${k}Settings`] = settings;
  }
  return plan;
}

/**
 * A drop set or rest-pause from an import: { "type": "dropSet", "count": 2, "dropPercent": 20, "on":
 * "last" } or { "type": "restPause", "count": 3, "restSeconds": 15 }; "dropSets": 2 is short for a
 * drop set. Undefined without one; a sentence when the type is unknown.
 */
export function readTechnique(x: any): Technique | undefined | string {
  const t = x?.technique ?? (x?.dropSets ? { type: 'drop', count: x.dropSets } : x?.restPause ? { type: 'restPause', ...(typeof x.restPause === 'object' ? x.restPause : {}) } : undefined);
  if (!t) return undefined;
  const type = String(t.type ?? t.kind ?? '').toLowerCase().replace(/[^a-z]/g, '');
  const kind = ['drop', 'dropset', 'drops', 'stripset'].includes(type) ? 'drop' : ['restpause', 'myo', 'myoreps', 'cluster'].includes(type) ? 'restPause' : null;
  if (!kind) return `technique type "${t.type ?? t.kind}" is not "dropSet" or "restPause".`;
  const num = (v: unknown, d: number, lo: number, hi: number) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
  const on = ['all', 'every', 'each'].includes(String(t.on ?? '').toLowerCase()) ? 'all' : 'last';
  return kind === 'drop'
    ? { kind, count: num(t.count ?? t.drops, 2, 1, 5), dropPercent: num(t.dropPercent ?? t.percent, 20, 5, 50), on }
    : { kind, count: num(t.count ?? t.miniSets, 3, 1, 5), restSeconds: num(t.restSeconds, 15, 5, 60), on };
}

/** Warm-ups from an import: [{ "percent": 50, "reps": 8 }, ...]; null when absent or unreadable. */
function warmups(v: unknown): { share: number; reps: number }[] | null {
  if (!Array.isArray(v) || !v.length) return null;
  const out = v.slice(0, 6).flatMap((w: any) => {
    const pct = Number(w?.percent ?? (w?.share !== undefined ? Number(w.share) * 100 : NaN));
    const reps = Math.round(Number(w?.reps));
    return pct > 0 && pct <= 100 && reps >= 1 && reps <= 30 ? [{ share: Math.round(pct) / 100, reps }] : [];
  });
  return out.length ? out : null;
}

export function parseTrainingFile(text: string, all: Exercise[], existing: { sessions: Session[]; cardio: CardioSession[]; planFiles?: Record<string, { id: string; revision: number; hash: string; name: string; version: 1 | 2; at: string }> }): ImportResult {
  const out: ImportResult = { sessions: [], cardio: [], rows: [], errors: [], rest: [], period: null, plannedInPeriod: [], doneInPeriod: 0 };
  if (text.length > 2_000_000) return { ...out, errors: ['The file is too large (over 2 MB).'] };
  let file: any;
  try {
    file = readJson(text);
  } catch {
    return { ...out, errors: ['The file is not valid JSON.'] };
  }
  if (file?.format === 'beyond-training' && file?.version === 2) return v2Reader ? v2Reader(file, all, existing) : { ...out, errors: ['Version 2 files are not supported here.'] };
  if (file?.format === 'beyond-training-patch') return { ...out, errors: ['This is a patch (changes to a plan already imported): it is read by the patch preview, not as a plan.'] };
  if (!['beyond-training', 'kinetic-training'].includes(file?.format) || typeof file?.version !== 'number')
    return { ...out, errors: ['Unknown format. Expected "beyond-training", version 1 or 2.'] };
  if (file.version > 2) return { ...out, errors: [`This file is version ${file.version}; this app reads versions 1 and 2. Update the app, or ask for a version 2 file.`] };
  if (file.version !== 1) return { ...out, errors: ['Unknown format. Expected "beyond-training", version 1 or 2.'] };
  if (!Array.isArray(file.entries) || !file.entries.length) return { ...out, errors: ['The file has no entries.'] };

  const find = resolver(all);
  const ids = new Set<string>();
  const today = new Date().toISOString().slice(0, 10);
  const fileId = String(file.id ?? 'import');

  file.entries.forEach((entry: any, i: number) => {
    const where = `Entry ${i + 1}${entry?.name ? ` (${entry.name})` : ''}`;
    if (!entry?.id || ids.has(entry.id)) return out.errors.push(`${where}: missing or duplicate id.`);
    ids.add(entry.id);
    if (!DATE.test(entry.date ?? '') || Number.isNaN(Date.parse(entry.date))) return out.errors.push(`${where}: date must be YYYY-MM-DD.`);
    const type = entry.type ?? 'strength';
    if (type !== 'strength' && type !== 'cardio' && type !== 'rest') return out.errors.push(`${where}: type must be "strength", "cardio" or "rest".`);
    const done = !!entry.performed;
    if (done && entry.date > today) return out.errors.push(`${where}: a future date cannot have results.`);
    const id = `imp-${fileId}-${entry.id}`;

    if (type === 'rest') {
      if (done) return out.errors.push(`${where}: a rest day has no results.`);
      return addRest(out, existing, entry, id);
    }

    if (type === 'cardio') {
      const read = readIntervals(entry.intervals ?? {});
      if (typeof read === 'string') return out.errors.push(`${where}: ${read}`);
      const plan = read;
      const p = entry.performed;
      const c: CardioSession = {
        id, date: entry.date, activity: plan.activity, plan, notes: entry.notes ?? '', ...(entry.name ? { name: String(entry.name) } : {}),
        // Without minutes, a finished session counts its planned length.
        minutes: done && +p.minutes > 0 ? +p.minutes : Math.round((plan.warmupSeconds + plan.rounds * plan.workSeconds + (plan.rounds - 1) * plan.recoverySeconds + plan.cooldownSeconds) / 60),
        distanceKm: done ? p.distanceKm ?? null : null,
        rpe: done ? p.rpe ?? null : null,
        avgHr: done ? p.avgHr ?? null : null,
        completed: done,
      };
      const prev = existing.cardio.find((x) => x.id === id);
      out.cardio.push(c);
      out.rows.push({ id, date: c.date, name: entry.name ?? c.activity, type: 'cardio', kind: done ? 'history' : 'plan', status: statusOf(prev, c), clashes: clashesOf.cardio(existing, c.date, id) });
      return;
    }

    if (!entry.exercises?.length && !entry.performed?.sets?.length) return out.errors.push(`${where}: a workout needs "exercises" or performed "sets".`);
    const plan: Prescription[] = [];
    for (const x of entry.exercises ?? []) {
      const e = find(x.exerciseId ?? x.name ?? '');
      if (!e) return out.errors.push(`${where}: unknown exercise "${x.exerciseId ?? x.name}".`);
      const technique = readTechnique(x);
      if (typeof technique === 'string') return out.errors.push(`${where}: ${x.name ?? x.exerciseId}: ${technique}`);
      // Kept in reps when the file says so; otherwise a timed exercise's reps are read as its seconds, so they can go higher.
      const inReps = x.countIn === 'reps', most = e.timed && !inReps ? MOST_SECONDS : 50;
      const minReps = clamp(+x.minReps || 8, 1, most), from = +x.minSeconds || +x.seconds || +x.maxSeconds, hold = from ? { minSeconds: clamp(from, 1, MOST_SECONDS), maxSeconds: clamp(+x.maxSeconds || from, clamp(from, 1, MOST_SECONDS), MOST_SECONDS) } : undefined;
      plan.push(counted({
        exerciseId: e.id,
        sets: clamp(+x.sets || 3, 1, 10),
        minReps,
        maxReps: clamp(+x.maxReps || +x.minReps || 12, minReps, most),
        rir: clamp(x.rir ?? 2, 0, 5),
        restSeconds: clamp(+x.restSeconds || 120, 15, 600),
        loadKg: x.loadKg ?? null,
        warmupSets: Array.isArray(x.warmups) && x.warmups.length ? Math.min(6, x.warmups.length) : clamp(+x.warmupSets || 0, 0, 5),
        ...(warmups(x.warmups) ? { warmups: warmups(x.warmups)! } : {}),
        superset: x.superset || undefined,
        ...(technique ? { technique } : {}),
        ...(parseAttachment(x.attachment) ? { attachment: parseAttachment(x.attachment) } : {}),
        ...(inReps ? { hold: null } : hold ? { hold } : {}),
      }, e));
    }
    let sets: WorkoutSet[] = [];
    if (done) {
      const p = entry.performed;
      sets = (p.sets ?? []).map((s: any, n: number) => {
        const e = find(s.exerciseId ?? s.name ?? '');
        return e && {
          // As reported: seconds where the file gives them, or its reps.
          id: `${id}-s${n}`, exerciseId: e.id, ...(+s.seconds > 0 ? { reps: 0, seconds: clamp(Math.round(+s.seconds), 1, LONGEST) } : { reps: +s.reps || 0 }), loadKg: +s.loadKg || 0, rir: typeof s.rir === 'number' ? clamp(s.rir, 0, 10) : null, implements: s.implements === 1 || s.implements === 2 ? s.implements : defaultImplements(e),
          warmup: !!s.warmup, ...(/^(drop|dropset)$/i.test(String(s.type ?? '')) ? { technique: 'drop' as const } : /^(restpause|rest-pause|myo|myorep)$/i.test(String(s.type ?? '')) ? { technique: 'restPause' as const } : {}), completedAt: s.completedAt ?? `${entry.date}T12:00:00Z`, restSeconds: s.actualRestSeconds ?? null,
        };
      });
      if (sets.some((s) => !s)) return out.errors.push(`${where}: a performed set names an unknown exercise.`);
    }
    const session: Session = {
      id, programId: null, dayId: null, name: entry.name ?? 'Imported session', date: entry.date, plan, sets,
      startedAt: done ? entry.performed.startedAt ?? `${entry.date}T12:00:00Z` : null,
      finishedAt: done ? entry.performed.finishedAt ?? `${entry.date}T13:00:00Z` : null,
      sessionRpe: done ? entry.performed.sessionRpe ?? null : null,
      notes: entry.notes ?? '', source: 'import',
    };
    const prev = existing.sessions.find((x) => x.id === id);
    if (prev && prev.startedAt && !prev.finishedAt) return out.errors.push(`${where}: already in progress in the app.`);
    out.sessions.push(session);
    out.rows.push({ id, date: session.date, name: session.name, type: 'strength', kind: done ? 'history' : 'plan', status: statusOf(prev, session), clashes: clashesOf.strength(existing, session.date, id) });
  });

  if (!out.errors.length) out.source = { id: fileId, revision: 1, hash: textHash(JSON.stringify(file)), name: String(file.name ?? fileId), version: 1 };
  return finishImport(out, existing);
}

/** A stable short hash of a text (FNV-1a). */
export function textHash(text: string) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0');
}

/** Version 2 files are read by planV2.ts, which registers itself here (keeps the two files from importing each other). */
let v2Reader: ((file: any, all: Exercise[], existing: Parameters<typeof parseTrainingFile>[2]) => ImportResult) | null = null;
export const registerV2 = (fn: typeof v2Reader) => { v2Reader = fn; };

/** Exact lookup only (catalog id, documented alias or exact name): version 2 never guesses an exercise. */
export const exactResolver = once(function exactResolver(all: Exercise[]) {
  const byId = new Map(all.map((e) => [e.id, e]));
  const byName = new Map(all.map((e) => [slug(e.name), e]));
  return (ref: string) => {
    const key = ALIASES[slug(ref)] ?? ref;
    return byId.get(key) ?? byId.get(slug(key)) ?? byId.get(`f-${slug(key)}`) ?? byName.get(slug(key)) ?? null;
  };
});

/** Sorts the rows and works out the period, what it plans already and what is done there (both versions). */
export function finishImport(out: ImportResult, existing: { sessions: Session[]; cardio: CardioSession[] }): ImportResult {
  out.rows.sort((a, b) => a.date.localeCompare(b.date));
  // A workout this same file brings is not something its rest days replace.
  const brought = new Set(out.rows.filter((r) => r.type !== 'rest').map((r) => r.id));
  for (const r of out.rows) if (r.type === 'rest') r.clashes = r.clashes.filter((c) => !brought.has(c.id));
  if (out.rows.length) {
    const from = out.rows[0].date;
    const until = out.rows[out.rows.length - 1].date;
    out.period = { from, until };
    // An id the file now uses for a rest day does not protect the workout it named before.
    const ids = new Set(out.rows.filter((r) => r.type !== 'rest').map((r) => r.id));
    const inside = (d: string) => d >= from && d <= until;
    out.plannedInPeriod = [
      ...existing.sessions.filter((x) => inside(x.date) && !x.startedAt && !ids.has(x.id)).map((x) => ({ id: x.id, date: x.date, name: x.name, type: 'strength' as const })),
      ...existing.cardio.filter((c) => inside(c.date) && !c.completed && !ids.has(c.id)).map((c) => ({ id: c.id, date: c.date, name: c.name ?? c.activity, type: 'cardio' as const })),
    ];
    out.doneInPeriod = existing.sessions.filter((x) => inside(x.date) && x.finishedAt).length + existing.cardio.filter((c) => inside(c.date) && c.completed).length;
  }
  return out;
}

/** Every date from `from` to `until`, both included. */
export function datesBetween(from: string, until: string) {
  const out: string[] = [];
  for (let d = new Date(`${from}T12:00:00Z`); d.toISOString().slice(0, 10) <= until; d.setUTCDate(d.getUTCDate() + 1)) out.push(d.toISOString().slice(0, 10));
  return out;
}

export type Choice = 'mine' | 'import' | 'both';
/** A row needs a decision when it would overwrite or sit next to something already logged. */
export const needsChoice = (r: ImportRow) => (r.type === 'rest' ? r.clashes.length > 0 : r.status === 'changed' || (r.status === 'new' && r.clashes.length > 0));

/**
 * What to add and what to remove.
 * - keep: the app's plans stay; each conflicting day follows its choice (default: keep mine).
 * - replace: everything planned in the file's period goes and the file's plan takes its place; days
 *   with nothing in the file become rest days. Logged workouts always stay.
 */
export function applyChoices(result: ImportResult, choices: Record<string, Choice>, mode: 'keep' | 'replace' = 'keep') {
  if (mode === 'replace' && result.period) {
    const busy = new Set(result.rows.filter((r) => r.type !== 'rest').map((r) => r.date));
    return {
      sessions: result.sessions,
      cardio: result.cardio,
      remove: result.plannedInPeriod.map((x) => x.id),
      rest: { ...result.period, days: datesBetween(result.period.from, result.period.until).filter((d) => !busy.has(d)) },
    };
  }
  const take = new Set<string>();
  const remove = new Set<string>();
  const rest: string[] = [];
  for (const r of result.rows) {
    if (r.type === 'rest') {
      // "Import" (the default when nothing clashes) makes the day a rest day and removes what was planned
      // there; "Mine" keeps the planned workout ("Both" means the same for a rest day).
      const c = needsChoice(r) ? choices[r.id] ?? 'mine' : 'import';
      if (c !== 'import') continue;
      rest.push(r.date);
      r.clashes.forEach((x) => remove.add(x.id));
      continue;
    }
    if (r.status === 'same') continue;
    const c = needsChoice(r) ? choices[r.id] ?? 'mine' : 'import';
    if (c === 'mine') continue;
    take.add(r.id);
    if (c === 'import') r.clashes.forEach((x) => remove.add(x.id));
  }
  return {
    sessions: result.sessions.filter((x) => take.has(x.id)),
    cardio: result.cardio.filter((x) => take.has(x.id)),
    remove: [...remove],
    rest: { from: null, until: null, days: rest },
  };
}

/** A blank week template from a program, to edit and re-import. */
export function weekTemplate(name: string, start: Date, days: { weekday: number; name: string; exercises: Prescription[] }[]) {
  return {
    format: 'beyond-training',
    version: 1,
    id: `week-${start.toISOString().slice(0, 10)}`,
    name,
    entries: days.map((d) => {
      const date = new Date(start);
      date.setDate(date.getDate() + d.weekday);
      return {
        id: `${slug(d.name)}-${date.toISOString().slice(0, 10)}`,
        date: date.toISOString().slice(0, 10),
        name: d.name,
        type: 'strength',
        exercises: d.exercises.map(({ exerciseId, sets, minReps, maxReps, rir, restSeconds, loadKg, hold }) => ({ exerciseId, sets, ...(hold ? hold : { minReps, maxReps, ...(hold === null ? { countIn: 'reps' } : {}) }), rir, restSeconds, loadKg })),
      };
    }),
  };
}

/** A workout or cardio session already logged in the app that an import would overwrite or remove. */
export interface LoggedAtRisk { id: string; date: string; name: string; type: 'strength' | 'cardio'; sets: number }
interface Applied { sessions: Session[]; cardio: CardioSession[]; remove: string[]; rest: { from: string | null; until: string | null; days: string[] } }
const logged = (x: Session) => x.sets.length > 0 || !!x.finishedAt;

/**
 * What an import is about to take away that holds logs: anything it removes, and anything it
 * overwrites because the file reuses its id (a plan imported before and then trained, say).
 */
export function logsAtRisk(applied: Applied, existing: { sessions: Session[]; cardio: CardioSession[] }): LoggedAtRisk[] {
  const gone = new Set([...applied.remove, ...applied.sessions.map((x) => x.id), ...applied.cardio.map((x) => x.id)]);
  return [
    ...existing.sessions.filter((x) => gone.has(x.id) && logged(x)).map((x) => ({ id: x.id, date: x.date, name: x.name, type: 'strength' as const, sets: x.sets.filter((y) => !y.warmup).length })),
    ...existing.cardio.filter((c) => gone.has(c.id) && c.completed).map((c) => ({ id: c.id, date: c.date, name: c.name ?? c.activity, type: 'cardio' as const, sets: 0 })),
  ].sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * The import with these logged entries left as they are: they are not removed, and the file's entry
 * for that day (same id, or the same kind of session on that date) is not imported; the day is not
 * made a rest day either.
 */
export function keepLogs(applied: Applied, keep: string[], existing: { sessions: Session[]; cardio: CardioSession[] }): Applied {
  if (!keep.length) return applied;
  const k = new Set(keep);
  const liftDays = new Set(existing.sessions.filter((x) => k.has(x.id)).map((x) => x.date));
  const runDays = new Set(existing.cardio.filter((c) => k.has(c.id)).map((c) => c.date));
  return {
    sessions: applied.sessions.filter((x) => !k.has(x.id) && !liftDays.has(x.date)),
    cardio: applied.cardio.filter((c) => !k.has(c.id) && !runDays.has(c.date)),
    remove: applied.remove.filter((id) => !k.has(id)),
    rest: { ...applied.rest, days: applied.rest.days.filter((d) => !liftDays.has(d) && !runDays.has(d)) },
  };
}
