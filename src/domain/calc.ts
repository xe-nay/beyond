// Training calculations. Each one is deterministic and states its assumptions in the UI.
import { DAY } from './dates.ts';
import { above, comparable, helpProfile, learnedWeights, loadRounding } from './equipment.ts';
import { secondsSpan } from './intervals.ts';
import { scaled } from './plates.ts';
import { belongs, sameInstance, setsOf } from './steps.ts';
import type { BarSetup, EquipmentProfile, Exercise, Prescription, ProfileUse, RecoveryCheck, Region, Session, Unit, WorkoutSet } from './types.ts';
import { sleepOf } from './readiness.ts';

export const REGIONS: Region[] = [
  'chest', 'deltoids', 'biceps', 'triceps', 'forearm', 'abs', 'obliques', 'trapezius',
  'upper-back', 'lower-back', 'gluteal', 'quadriceps', 'hamstring', 'adductors', 'calves',
  'tibialis', 'neck',
];

export const REGION_NAMES: Record<Region, string> = {
  chest: 'Chest', deltoids: 'Shoulders', biceps: 'Biceps', triceps: 'Triceps', forearm: 'Forearms',
  abs: 'Abs', obliques: 'Obliques', trapezius: 'Traps', 'upper-back': 'Upper back',
  'lower-back': 'Lower back', gluteal: 'Glutes', quadriceps: 'Quads', hamstring: 'Hamstrings',
  adductors: 'Adductors', calves: 'Calves', tibialis: 'Shins', neck: 'Neck',
};

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
export const working = (sets: WorkoutSet[]) => sets.filter((s) => !s.warmup);
/** Working sets without the drops and rest-pause mini-sets that follow them: what progression compares. */
export const straight = (sets: WorkoutSet[]) => sets.filter((s) => !s.warmup && !s.technique);

/**
 * Epley's load-to-reps factor, 1 + reps / 30: the one place the formula is written. e1rm uses it for the
 * strength estimate (10 reps or fewer); loadForRir and startWeight use it to move between two rep counts.
 */
const epley = (reps: number) => 1 + reps / 30;
/** Reps possible at `kg` for a lifter whose Epley max is `max` (the inverse of epley). */
const epleyReps = (max: number, kg: number) => 30 * (max / kg - 1);

/** Epley estimate, trusted only up to 10 reps; a single is its own 1RM. */
export function e1rm(loadKg: number, reps: number): number | null {
  if (!(loadKg > 0) || !Number.isInteger(reps) || reps < 1 || reps > 10) return null;
  return reps === 1 ? loadKg : loadKg * epley(reps);
}

/** Effort-adjusted estimate: reps actually possible = reps + RIR. */
export function e1rmWithRir(loadKg: number, reps: number, rir: number | null) {
  return e1rm(loadKg, Math.min(10, reps + (rir ?? 0)));
}

/**
 * The weight that should leave `targetRir` reps in reserve after `targetReps`, from a set already done
 * with its RIR. Reps possible = reps + RIR (the RIR-based RPE scale, Zourdos et al. 2016; Helms et al.
 * 2016), and load scales with reps possible as in Epley, which is how RPE charts such as the RTS table
 * are used: estimate the max from one set, then work back to the next. Trusted up to 15 reps possible on
 * both sides. Higher-rep sets (calves, abs: 18 reps at RIR 3 is 21 possible) up to 30, but only to a
 * target within 6 reps of the set: the formulas disagree more far from the max, and the ratio between
 * two nearby rep counts is what stays close among them. Null otherwise or without an RIR.
 */
export function loadForRir(set: { loadKg: number; reps: number; rir: number | null }, targetReps: number, targetRir: number) {
  if (set.rir === null || !(set.loadKg > 0) || set.reps < 1 || targetReps < 1) return null;
  const done = set.reps + set.rir;
  const want = targetReps + targetRir;
  if (done > 30 || want > 30) return null;
  if ((done > 15 || want > 15) && Math.abs(done - want) > 6) return null;
  return (set.loadKg * epley(done)) / epley(want);
}

export interface Aim { kg: number; from: WorkoutSet; when: 'today' | 'last'; floor: boolean }

/**
 * The one load suggestion for the working sets, from the latest set rated with an RIR: one done this
 * session first (warm-ups count), else the last working set from the previous session. Reps done + RIR
 * gives the reps possible, and the load for the target reps and RIR follows (Epley, as loadForRir).
 * Autoregulating by RIR this way beat fixed loading for strength (Graham & Cleather 2021, JSCR).
 * RIR calls are about a rep off and least accurate far from failure (Halperin et al. 2022; Zourdos et
 * al. 2021), so a warm-up rated 5+ only says "at least": it can raise the weight, never lower it
 * (`floor`).
 */
export function liveAim(today: WorkoutSet[], previous: WorkoutSet[], targetReps: number, targetRir: number): Aim | null {
  const rated = (x: WorkoutSet) => x.rir !== null && x.loadKg > 0 && !x.loose;
  const now = [...today].reverse().find(rated);
  const from = now ?? [...previous].reverse().find((x) => !x.warmup && rated(x));
  if (!from) return null;
  const floor = from.warmup && (from.rir ?? 0) >= 5;
  const kg = loadForRir({ ...from, rir: Math.min(from.rir!, 5) }, targetReps, targetRir);
  return kg === null ? null : { kg, from, when: now ? 'today' : 'last', floor };
}

/** RPE on the RIR-based scale (Zourdos et al. 2016): RPE = 10 − RIR, for RIR 0–4. */
export const rirToRpe = (rir: number | null) => (rir === null || rir < 0 || rir > 4 ? null : 10 - rir);

/** Total load moved in a set: two 20 kg dumbbells count as 40 kg. Help from a machine with no body weight known to take it off moves nothing that can be counted. */
export const totalLoad = (s: WorkoutSet) => Math.max(0, s.loadKg * (s.implements ?? 1) + (s.bodyKg ?? 0));
/** The weight shown for a set: per dumbbell or kettlebell, and with the body weight a bodyweight exercise moves. */
export const setKg = (s: Pick<WorkoutSet, 'loadKg' | 'bodyKg'>) => s.loadKg + (s.bodyKg ?? 0);
/** Weight × reps of one set; one-sided sets count each side's own weight and reps. */
export const setVolume = (s: WorkoutSet) => (s.sides
  ? (['l', 'r'] as const).reduce((n, k) => n + Math.max(0, s.sides![k].kg * (s.implements ?? 1) + (s.bodyKg ?? 0)) * s.sides![k].reps, 0)
  : totalLoad(s) * s.reps);
export const volumeLoad = (sets: WorkoutSet[]) => working(sets).reduce((n, s) => n + setVolume(s), 0);
/** Every rep done outside warm-ups, steps included (Progress "Reps", the report). A one-sided set counts its weaker side's reps here, while volumeLoad counts each side. */
export const totalReps = (sets: WorkoutSet[]) => working(sets).reduce((n, s) => n + s.reps, 0);

export function effortSummary(sets: WorkoutSet[]) {
  const work = straight(sets); // working sets; steps (drops, rest-pause) are not sets
  const rated = work.filter((s) => s.rir !== null);
  return {
    sets: work.length,
    reps: work.reduce((n, s) => n + s.reps, 0), // the reps of those sets, so the two agree
    rated: rated.length,
    averageRir: avg(rated.map((s) => s.rir!)),
    nearFailure: rated.filter((s) => s.rir! <= 1).length,
    coverage: work.length ? rated.length / work.length : 0,
  };
}

/** Rep drop from the first to the last working set at the same load: a within-session fatigue signal (steps left out). */
export function repDrop(sets: WorkoutSet[]) {
  const work = straight(sets);
  if (work.length < 2 || work.some((s) => s.loadKg !== work[0].loadKg)) return null;
  const first = work[0].reps;
  const last = work[work.length - 1].reps;
  return { first, last, percent: first ? ((last - first) / first) * 100 : 0 };
}

/** Fatigue index across one exercise's sets: % loss in volume per set from best to last (steps left out). */
export function fatigueIndex(sets: WorkoutSet[]) {
  const work = straight(sets);
  if (work.length < 2) return null;
  const vols = work.map((s) => setVolume(s) || s.reps);
  const best = Math.max(...vols);
  return best ? ((best - vols[vols.length - 1]) / best) * 100 : null;
}

export function sessionMinutes(s: Session) {
  if (!s.startedAt || !s.finishedAt) return null;
  const m = (Date.parse(s.finishedAt) - Date.parse(s.startedAt)) / 60000;
  return m > 0 ? m : null;
}

/** Foster's session-RPE load: minutes × session RPE (arbitrary units). */
export function sessionLoad(s: Session) {
  const m = sessionMinutes(s);
  return m && s.sessionRpe ? m * s.sessionRpe : null;
}

const within = (s: Session, from: number, to: number) => {
  const t = Date.parse(s.finishedAt ?? '');
  return t >= from && t < to;
};

export interface Signal { label: string; basis: string; level: 'watch' | 'high' }

/** Seven-day fatigue review built from recorded sets and the latest check-in. */
export function fatigueReport(sessions: Session[], checks: RecoveryCheck[], now = Date.now()) {
  const recent = sessions.filter((s) => within(s, now - 7 * DAY, now + 1));
  const effort = effortSummary(recent.flatMap((s) => s.sets));
  const signals: Signal[] = [];

  const today = new Date(now - new Date(now).getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const failed = unplannedFailures(sessions, today);
  if (failed.length) signals.push({ label: 'Failure not planned', basis: `${failed.length} exercise${failed.length === 1 ? '' : 's'} taken to 0 left in two sessions, and the next set fell short`, level: 'watch' });

  const drops = recent.flatMap((s) => groupByExercise(s.sets).map((g) => repDrop(g.sets))).filter(Boolean) as { percent: number }[];
  const meanDrop = avg(drops.map((d) => d.percent));
  if (drops.length >= 3 && meanDrop !== null && meanDrop <= -25)
    signals.push({ label: 'Reps falling across sets', basis: `Average ${Math.round(meanDrop)}% from first to last set`, level: 'watch' });

  // Against matched sets only (liftsDown): one bad day, a changed weight or another machine is not a lift going down.
  const dipping = liftsDown(sessions, today);
  if (dipping.length) signals.push({ label: 'Lifts going down', basis: `${dipping.length} exercise${dipping.length === 1 ? '' : 's'} two reps or more under usual, twice`, level: 'watch' });

  const check = [...checks].sort((a, b) => b.date.localeCompare(a.date))[0];
  const fresh = check && now - Date.parse(`${check.date}T00:00:00`) < 2 * DAY ? check : null;
  // Only what was answered counts: a check-in without sleep says nothing about sleep.
  if (fresh?.energy != null && fresh.energy <= 2) signals.push({ label: 'Low energy', basis: `${fresh.energy}/5 on ${fresh.date}`, level: 'watch' });
  if (fresh?.soreness != null && fresh.soreness >= 4) signals.push({ label: 'High soreness', basis: `${fresh.soreness}/5 on ${fresh.date}`, level: 'watch' });
  const slept = sleepOf(fresh);
  if (fresh && slept !== null && slept < 360) signals.push({ label: 'Short sleep', basis: `${Math.round(slept / 6) / 10} h on ${fresh.date}`, level: 'watch' });

  const loads = recent.map(sessionLoad).filter((x): x is number => x !== null);
  const score = Math.min(100, signals.length * 25 + (effort.coverage ? effort.nearFailure * 2 : 0));
  return {
    recent: recent.length,
    effort,
    meanDrop,
    check: fresh,
    signals,
    weeklyLoad: loads.reduce((a, b) => a + b, 0),
    score,
    status: !recent.length && !fresh ? 'Not enough data' : signals.length >= 2 ? 'Ease off' : signals.length ? 'Watch' : 'Ready',
    dipping,
    // What to consider, least costly first; a suggestion only, the plan never changes by itself.
    review: dipping.length || signals.length >= 2 ? ['Look first at what changed: sleep, food, stress, rest between sets', 'Then change one thing you can put back, and look again after two sessions'] : [],
  };
}

/** Per exercise as it was done (handle, machine, place in the workout), the first working set of each session, in order. */
function firstSets(sessions: Session[], today: string) {
  const by = new Map<string, { date: string; x: WorkoutSet }[]>();
  for (const s of [...sessions].filter((y) => y.finishedAt && !y.block?.week && y.date <= today).sort((a, b) => a.date.localeCompare(b.date))) {
    const seen: string[] = [];
    for (const x of straight(s.sets)) {
      if (seen.includes(x.exerciseId)) continue;
      seen.push(x.exerciseId);
      if (x.reps <= 0 || x.loose) continue;
      const k = `${x.exerciseId}|${x.attachment ?? ''}|${x.profileId ?? ''}|${seen.length}`;
      (by.get(k) ?? by.set(k, []).get(k)!).push({ date: s.date, x });
    }
  }
  return [...by.values()];
}
const middle = (v: number[]) => [...v].sort((a, b) => a - b)[v.length >> 1];

/**
 * Lifts that went down: the first working set of the last two sessions, each two reps or more under the median of the
 * three sessions before them, at the same weight, the same reps left, on the same equipment and in the same place of
 * the workout. One rep less is ordinary (Mitter et al.: about one rep of error at 70 %). A changed weight, a low-rep
 * target or a set in a training block says nothing here.
 */
export function liftsDown(sessions: Session[], today: string): { exerciseId: string; kg: number; base: number; last: [number, number] }[] {
  return firstSets(sessions, today).flatMap((list) => {
    const five = list.slice(-5), now = five[4]?.x;
    if (!now || five.some(({ x }) => totalLoad(x) !== totalLoad(now) || x.rir !== now.rir)) return [];
    const base = middle(five.slice(0, 3).map(({ x }) => x.reps)), last: [number, number] = [five[3].x.reps, now.reps];
    return base >= 5 && last.every((n) => n <= base - 2) ? [{ exerciseId: now.exerciseId, kg: totalLoad(now), base, last }] : [];
  });
}

/** The exercise whose first set gained most reps at the same weight between its last two sessions, the latest in the last seven days. */
export function repGain(sessions: Session[], today: string): { exerciseId: string; reps: number } | null {
  const up = firstSets(sessions, today).flatMap((list) => {
    const [a, b] = list.slice(-2);
    return b && Date.parse(today) - Date.parse(b.date) < 7 * DAY && totalLoad(a.x) === totalLoad(b.x) && b.x.reps > a.x.reps ? [{ exerciseId: b.x.exerciseId, reps: b.x.reps - a.x.reps }] : [];
  });
  return up.sort((a, b) => b.reps - a.reps)[0] ?? null;
}

/** Exercises taken to failure (0 left) where the plan wanted some left, in two sessions or more of the last 14 days, each time with a later set under its range. One left is not failure. */
export function unplannedFailures(sessions: Session[], today: string): { exerciseId: string; sessions: number; planned: number }[] {
  const by = new Map<string, { sessions: number; planned: number }>();
  for (const s of sessions) {
    if (!s.finishedAt || s.date > today || Date.parse(today) - Date.parse(s.date) >= 14 * DAY) continue;
    for (const { exerciseId, sets } of groupByExercise(straight(s.sets))) {
      const at = sets.findIndex((x) => x.rir === 0 && (x.target?.rir ?? 0) >= 1);
      if (at < 0 || !sets.slice(at + 1).some((x) => x.target && x.reps < x.target.minReps)) continue;
      by.set(exerciseId, { sessions: (by.get(exerciseId)?.sessions ?? 0) + 1, planned: sets[at].target!.rir });
    }
  }
  return [...by].filter(([, v]) => v.sessions >= 2).map(([exerciseId, v]) => ({ exerciseId, ...v }));
}

/** The last two sessions of an exercise when, at the same weight, the last set of both fell under its range after less rest than planned; never for drops, circuits or supersets. */
export function restTooShort(sessions: Session[], p: Prescription): { rests: [number, number] } | null {
  if (p.superset || p.technique || p.setPlan?.some((t) => t.extensions?.length)) return null;
  const two = sessions.filter((s) => s.finishedAt && s.sets.some((x) => x.exerciseId === p.exerciseId && !x.warmup)).sort((a, b) => a.finishedAt!.localeCompare(b.finishedAt!)).slice(-2);
  const rests = two.map((s) => {
    const own = s.sets.filter((x) => x.exerciseId === p.exerciseId && !x.warmup), last = own[own.length - 1];
    const short = own.length > 1 && own.every((x) => !x.technique) && totalLoad(last) === totalLoad(own[0]) && last.reps > 0 && last.reps < (last.target?.minReps ?? p.minReps);
    return short && last.restSeconds != null && last.restSeconds < p.restSeconds ? { rest: last.restSeconds, kg: totalLoad(last) } : null;
  });
  return rests.length === 2 && rests[0] && rests[1] && rests[0].kg === rests[1].kg ? { rests: [rests[0].rest, rests[1].rest] } : null;
}

export function groupByExercise(sets: WorkoutSet[]) {
  const map = new Map<string, WorkoutSet[]>();
  for (const s of sets) map.set(s.exerciseId, [...(map.get(s.exerciseId) ?? []), s]);
  return [...map].map(([exerciseId, list]) => ({ exerciseId, sets: list }));
}

/**
 * Consecutive working sets done the same way (weight, reps, RIR and side split), as one run: "3 × 12 kg × 15".
 * Warm-ups are left out; steps (drops, rest-pause) stay with the set before them as their own runs.
 */
export function doneRuns(sets: WorkoutSet[]): { count: number; s: WorkoutSet }[] {
  const out: { count: number; s: WorkoutSet }[] = [];
  for (const s of sets.filter((x) => !x.warmup)) {
    const last = out[out.length - 1];
    if (last && !s.technique && !last.s.technique && !s.sides && !last.s.sides && setKg(s) === setKg(last.s) && s.reps === last.s.reps
      && (s.seconds ?? null) === (last.s.seconds ?? null) && s.rir === last.s.rir && !!s.rirUnknown === !!last.s.rirUnknown && (s.implements ?? 1) === (last.s.implements ?? 1)) last.count += 1;
    else out.push({ count: 1, s });
  }
  return out;
}

export function weekStart(d = new Date()) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x;
}

export function weeklySeries(sessions: Session[], weeks = 8, now = new Date()) {
  const start = weekStart(now).getTime();
  return Array.from({ length: weeks }, (_, i) => {
    const from = start - (weeks - 1 - i) * 7 * DAY;
    const ss = sessions.filter((s) => within(s, from, from + 7 * DAY));
    return {
      from,
      sessions: ss.length,
      sets: ss.reduce((n, s) => n + straight(s.sets).length, 0), // steps are not sets
      volume: Math.round(ss.reduce((n, s) => n + volumeLoad(s.sets), 0)),
    };
  });
}

/**
 * The one strength estimate every screen uses (exercise detail, Progress, the body's performance view,
 * records): Epley, weight × (1 + reps / 30), from conventional working sets of 1 to E1RM_MAX_REPS reps.
 * Warm-ups, drops, rest-pause and other steps, timed holds and sets without weight are left out; RIR is
 * not added to the reps (it is shown beside the set instead). An estimate, not a tested max.
 */
export const E1RM_MAX_REPS = 10;
export const E1RM_RULE = `Epley: weight × (1 + reps ÷ 30), from working sets of ${E1RM_MAX_REPS} reps or fewer (no warm-ups, drops or other steps). An estimate, not a tested max.`;
/** Which sets a lift's strength is read from: working sets, not warm-ups, drops, mini-sets or timed holds. */
const strengthSet = (x: WorkoutSet) => !x.warmup && !x.technique && x.seconds === undefined;
export const estimateOf = (x: WorkoutSet) => (strengthSet(x) ? e1rm(totalLoad(x), x.reps) : null);

/** Best estimated 1RM per finished session for one exercise, with the set it came from. */
export function strengthTrend(sessions: Session[], exerciseId: string) {
  return sessions
    .filter((s) => s.finishedAt)
    .sort((a, b) => a.finishedAt!.localeCompare(b.finishedAt!))
    .flatMap((s) => {
      let best: { value: number; set: WorkoutSet } | null = null;
      for (const x of s.sets) {
        if (x.exerciseId !== exerciseId) continue;
        const v = estimateOf(x);
        if (v && (!best || v > best.value)) best = { value: v, set: x };
      }
      return best ? [{ date: s.date, value: best.value, set: best.set }] : [];
    });
}

/**
 * For a lift with no estimate (every working set above E1RM_MAX_REPS: calves, abs, high-rep machines):
 * the heaviest working set per finished workout, more reps breaking a tie. A weight lifted, not a 1RM:
 * `value` is the weight as logged (setKg, one dumbbell), the same number the set chips show. The same
 * sets as estimateOf (strengthSet). liftTrend picks one of the two for the chart.
 */
export function topSetTrend(sessions: Session[], exerciseId: string) {
  return sessions
    .filter((s) => s.finishedAt)
    .sort((a, b) => a.finishedAt!.localeCompare(b.finishedAt!))
    .flatMap((s) => {
      let top: WorkoutSet | null = null;
      for (const x of s.sets) {
        if (x.exerciseId !== exerciseId || !strengthSet(x) || !(totalLoad(x) > 0) || x.reps < 1) continue;
        if (!top || totalLoad(x) > totalLoad(top) || (totalLoad(x) === totalLoad(top) && x.reps > top.reps)) top = x;
      }
      return top ? [{ date: s.date, value: setKg(top), set: top }] : [];
    });
}

/**
 * What a lift's chart shows, one kind only (never the two mixed): the estimated 1RM when it covers at
 * least half of the workouts the lift was trained in (and two of them once there are two); otherwise the
 * top set per workout. A leg press done at 15 reps for months with one set of 5 is charted by its top set, not by a
 * single estimate.
 */
export function liftTrend(sessions: Session[], exerciseId: string) {
  const e1 = strengthTrend(sessions, exerciseId);
  const top = topSetTrend(sessions, exerciseId);
  return e1.length >= Math.min(2, top.length) && e1.length * 2 >= top.length && e1.length > 0 ? { kind: 'e1rm' as const, points: e1 } : { kind: 'top' as const, points: top };
}

export function bestSet(sessions: Session[], exerciseId: string, before?: string) {
  let best: { set: WorkoutSet; e1rm: number; date: string } | null = null;
  for (const s of sessions) {
    if (before && s.date >= before) continue;
    for (const set of s.sets) {
      if (set.exerciseId !== exerciseId) continue;
      const v = estimateOf(set);
      if (v && (!best || v > best.e1rm)) best = { set, e1rm: v, date: s.date };
    }
  }
  return best;
}



/**
 * The most recent finished session that had working sets of this instance of the exercise (see steps.ts:
 * the same plan key, else the same place among that exercise's entries), optionally only sets that pass
 * `same` (the same machine profile, the same attachment): its date and every set of it, warm-ups and
 * steps included.
 */
export function previousInstance(sessions: Session[], p: Prescription, place: number, excludeId?: string, same: (x: WorkoutSet) => boolean = () => true): { date: string; sets: WorkoutSet[] } | null {
  const sorted = sessions.filter((s) => s.finishedAt && s.id !== excludeId).sort((a, b) => b.finishedAt!.localeCompare(a.finishedAt!));
  for (const s of sorted) {
    const mine = sameInstance(s, p, place).filter(same);
    if (straight(mine).length) return { date: s.date, sets: mine };
  }
  return null;
}

export interface Advice { kind: 'increase' | 'reps' | 'hold' | 'reduce' | 'start' | 'confirm'; title: string; basis: string; nextKg: number | null; reps?: number }

export interface StartWeight {
  kg: number | null;
  kind: 'start' | 'program' | 'increase' | 'reps' | 'reduce' | 'extend' | 'confirm';
  basis: string;
  /** extend: the reps to build to at this weight before the next one; confirm: the reps predicted at the bigger weight. */
  reps?: number;
  /** confirm: the next available weight, a bigger step than the cap; never filled in without you choosing it. */
  upKg?: number;
}

/** How start weights are worked out for one exercise (all optional). */
export interface StartOptions {
  /** The sets of this exercise (this instance of it) in a session; by default every set of the exercise. */
  pick?: (s: Session) => WorkoutSet[];
  /** The next weight up the equipment allows from a weight (a machine profile), or null at the top. */
  up?: (kg: number) => number | null;
  /** The largest change at once, in percent (10 by default). */
  capPct?: number;
  /** The machine takes weight off the body: there is always more help to take. */
  help?: boolean;
}

/** A weight in the basis of a suggestion: what is added to the body, or taken off it by a machine that helps. */
const said = (n: number, bw: boolean) => (n < 0 ? `${-n} kg of help` : !bw ? `${Math.round(n * 100) / 100} kg` : n > 0 ? `+${n} kg` : 'body weight');

/**
 * The weight to start an exercise with, from last session's working sets and how hard they were:
 * - Reps + RIR = reps possible (the RIR-based RPE scale, Zourdos et al. 2016; Helms et al. 2016), and
 *   load scales with reps possible as in Epley (loadForRir). Each set at last time's working weight
 *   gives the load for the reps you train at (last time's typical reps, kept inside the range) with the
 *   planned RIR; the median of those is the suggestion, so one odd set does not swing it. Harder sets
 *   than planned move it down; it goes up only once every planned set reached the top of the range:
 *   autoregulating by RIR this way beat fixed loading (Graham & Cleather 2021, JSCR).
 * - Double progression on top (the rule the rep range describes): every set at the top of the range
 *   with the planned RIR or more means at least one step up; most sets under the bottom, at least one
 *   step down. A change is at most 10% at once (beyond a single step).
 * - Without any RIR logged, double progression alone: same weight and add reps, a step up at the top
 *   of the range, a step down when most sets fell short. Sets without an RIR are judged by their reps
 *   only and the reason says so; the plan's RIR is never put in their place.
 * - A step up bigger than the cap (3.75 → 5 kg on a cable is +33%) is never filled in by itself: the
 *   reps predicted at the heavier weight (reps + RIR → Epley, a lower bound when RIR was not logged)
 *   decide between offering it to confirm ("confirm") and staying to build reps first ("extend", with
 *   the reps that should make the heavier weight work at the bottom of the range).
 * Last time's working weight is the one most of its sets used; sets under 3 reps are left out, so a
 * mis-entry or an aborted set does not count. Bodyweight exercises (`bw`) count added load from 0 and
 * use double progression only. `round` snaps to what the equipment allows. The exercise's progression
 * rule (Prescription.progression) can make it pure double progression, reps only, or fixed.
 */
export function startWeight(p: Prescription, sessions: Session[], stepKg = 2.5, bw = false, round = (kg: number) => Math.round(kg / stepKg) * stepKg, opts: StartOptions = {}): StartWeight {
  if (p.loadKg) return { kg: p.loadKg, kind: 'program', basis: 'Weight set in the program.' };
  const pick = opts.pick ?? ((x: Session) => x.sets.filter((y) => y.exerciseId === p.exerciseId));
  const last = sessions
    .filter((x) => x.finishedAt)
    .sort((a, b) => b.finishedAt!.localeCompare(a.finishedAt!))
    .map((x) => straight(pick(x)).filter((y) => y.reps >= 3 && (bw || y.loadKg !== 0)))
    .find((sets) => sets.length);
  if (!last) {
    return bw
      ? { kg: null, kind: 'start', basis: `Do clean reps up to ${p.maxReps}, stopping with about ${p.rir} left.` }
      : { kg: null, kind: 'start', basis: `Pick a load you can lift ${p.maxReps} times with about ${p.rir} reps left.` };
  }
  const uses = new Map<number, number>();
  for (const x of last) uses.set(x.loadKg, (uses.get(x.loadKg) ?? 0) + 1);
  const load = [...uses].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0][0];
  // The lightest a step down may reach: nothing added, but always more help.
  const least = load < 0 || opts.help ? -Infinity : 0;
  const at = last.filter((x) => x.loadKg === load);
  // A weight off the usual step (3.75 kg on a cable with 1.25 kg plates) means finer steps are there.
  const fine = !opts.up && Math.abs(load / stepKg - Math.round(load / stepKg)) > 1e-6;
  if (fine) { stepKg /= 2; round = (n: number) => Math.round(n / stepKg) * stepKg; }
  // With a machine profile, its own next weight is the step.
  if (opts.up) { const u = opts.up(load); if (u !== null) stepKg = u - load; }
  const kg = (n: number) => said(n, bw);
  const done = at.map((x) => `${x.reps}${x.rir === null ? '' : ` @${x.rir >= 5 ? '5+' : x.rir}`}`).join(', ');
  const unrated = at.filter((x) => x.rir === null).length;
  const rule = p.progression ?? 'rir';
  if (rule === 'fixed') return { kg: load, kind: 'reps', basis: `Last time ${kg(load)} × ${done}: the plan keeps this exercise fixed.` };
  // Unrated sets are judged by reps alone: they neither confirm nor deny the planned RIR.
  const enough = (x: WorkoutSet) => x.rir === null || x.rir >= p.rir;
  const topped = at.length >= p.sets && at.every((x) => x.reps >= p.maxReps && enough(x));
  const short = at.filter((x) => x.reps < p.minReps).length * 2 >= at.length && at.some((x) => x.reps < p.minReps);
  const median = (xs: number[]) => { const v = [...xs].sort((a, b) => a - b); const m = v.length >> 1; return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2; };
  const reps = Math.min(p.maxReps, Math.max(p.minReps, Math.round(median(at.map((x) => x.reps)))));
  const rated = bw || rule === 'double' || rule === 'reps' ? [] : at.filter((x) => x.rir !== null);
  const ests = rated.map((x) => loadForRir({ ...x, rir: Math.min(x.rir!, 5) }, reps, p.rir)).filter((x): x is number => x !== null);
  const noRir = unrated ? ` (${unrated === at.length ? 'no RIR logged' : `${unrated} set${unrated === 1 ? '' : 's'} without RIR`}: judged by reps only)` : '';

  let next = load;
  let why: string;
  if (ests.length) {
    // The RIR estimate, kept within 10% of last time's weight.
    const est = Math.min(load * 1.1, Math.max(load * 0.9, median(ests)));
    next = round(est);
    why = `for ${reps} reps at RIR ${p.rir} that is about ${kg(Math.round(est * 10) / 10)} (reps + RIR, Epley${unrated ? `; ${unrated} set${unrated === 1 ? '' : 's'} without RIR judged by reps only` : ''})`;
    if (!topped && next > load) { next = load; why += `; a step up once every set reaches ${p.maxReps} with ${p.rir} left`; }
    if (topped && next < load + stepKg) { next = load + stepKg; why += `; every set reached the top of the range, so at least a step up`; }
    if (short && next > load - stepKg) { next = Math.max(least, load - stepKg); why += `; most sets fell under ${p.minReps} reps, so at least a step down`; }
  } else if (topped) {
    next = load + stepKg;
    why = `every set reached ${p.maxReps}+ reps${noRir || '; log RIR for a weight matched to it'}`;
  } else if (short) {
    next = Math.max(least, load - stepKg);
    why = `most sets fell under ${p.minReps} reps${noRir}`;
  } else {
    why = `same weight, add reps; a step up once every set reaches ${p.maxReps}${noRir}`;
  }
  if (rule === 'reps' && next > load) { next = load; why = `the plan progresses this exercise by reps: stay and add reps (every set at ${p.maxReps}+ means the range is done)`; }
  let kind: StartWeight['kind'] = next > load + 1e-9 ? 'increase' : next < load - 1e-9 ? 'reduce' : 'reps';
  const cap = (opts.capPct ?? 10) / 100;
  if (kind === 'increase' && !bw && load > 0 && (next - load) / load > cap + 1e-9) {
    // The step up is bigger than the cap. Predict the reps at the heavier weight from the sets done:
    // reps + RIR possible (a lower bound without RIR), Epley both ways.
    const possible = at.map((x) => x.reps + (x.rir === null ? 0 : Math.min(5, x.rir)));
    const e1 = load * epley(median(possible));
    const lowerBound = at.every((x) => x.rir === null);
    const predicted = Math.floor(epleyReps(e1, next) - p.rir);
    const pct = Math.round(((next - load) / load) * 1000) / 10; // 3.75 → 5 kg is +33.3%, not a rounded 33
    const head = `Last time ${kg(load)} × ${done}: the next weight, ${kg(next)}, is ${pct}% heavier (more than the ${Math.round(cap * 100)}% a step should be)`;
    if (predicted >= p.minReps) {
      return { kg: load, kind: 'confirm', upKg: next, reps: predicted, basis: `${head}; you should get ${lowerBound ? 'at least ' : 'about '}${predicted} reps there at RIR ${p.rir}. Take it if it feels right, or stay and add reps.` };
    }
    // Reps to reach at this weight so the heavier one gives the bottom of the range at the planned RIR.
    const need = next * epley(p.minReps + p.rir);
    const target = Math.min(30, Math.max(p.maxReps + 1, Math.ceil(epleyReps(need, load) - p.rir)));
    return { kg: load, kind: 'extend', reps: target, basis: `${head}; at it you would get ${lowerBound ? 'perhaps' : 'about'} ${Math.max(0, predicted)} reps at RIR ${p.rir}, under ${p.minReps}. Stay at ${kg(load)} and build to ${target} reps first${lowerBound ? ' (log RIR for a closer estimate)' : ''}.` };
  }
  return { kg: next, kind, basis: `Last time ${kg(load)} × ${done}: ${why}.` };
}

/** The start-of-exercise advice, from the same rule as the weight it fills in (startWeight). */
export function progression(sessions: Session[], p: Prescription, stepKg = 2.5, bw = false, round?: (kg: number) => number, opts?: StartOptions): Advice {
  const w = startWeight({ ...p, loadKg: null }, sessions, stepKg, bw, round, opts);
  const kg = (n: number) => said(n, bw);
  if (w.kind === 'start') return { kind: 'start', title: bw ? 'Find your reps' : 'Find your working weight', basis: w.basis, nextKg: p.loadKg };
  if (w.kind === 'increase') return { kind: 'increase', title: bw && w.kg! <= 0 ? `Less help: ${w.kg! < 0 ? kg(w.kg!) : 'none'}` : bw ? `Add ${stepKg} kg (vest or belt) or a harder variation` : `Go up to ${kg(w.kg!)}`, basis: w.basis, nextKg: w.kg };
  if (w.kind === 'reduce') return { kind: 'reduce', title: w.kg! < 0 ? `Hold, or take ${kg(w.kg!)}` : bw && (w.kg ?? 0) <= 0 ? 'Hold, or use an easier variation' : `Hold or drop to ${kg(w.kg!)}`, basis: w.basis, nextKg: w.kg };
  if (w.kind === 'confirm') return { kind: 'confirm', title: `${kg(w.upKg!)} is a big step: your call`, basis: w.basis, nextKg: w.upKg!, reps: w.reps };
  if (w.kind === 'extend') return { kind: 'reps', title: `Stay at ${kg(w.kg!)}, build to ${w.reps} reps`, basis: w.basis, nextKg: w.kg, reps: w.reps };
  return { kind: 'reps', title: `Stay at ${kg(w.kg!)}, add reps`, basis: w.basis, nextKg: w.kg };
}

/**
 * The one way screens get an exercise's start weight, its advice and its planned warm-ups (the workout
 * screen, Today, the exercise page): the equipment's real steps and snapping (equipment.loadRounding, a
 * machine profile when the exercise has one), this instance's own history (`pick`, steps.sameInstance),
 * and comparable sets only. Calling progression/planSets/startWeight directly from a screen is refused by
 * the architecture check: their built-in 2.5 kg defaults exist only for tests.
 */
export function startFor(history: Session[], p: Prescription, o: {
  kind: 'barbell' | 'dumbbell' | 'kettlebell' | 'stack' | 'bodyweight'; unit: Unit;
  /** The machine profile in use and how earlier sets compare (equipment.profileOf). */
  use?: ProfileUse; profile?: EquipmentProfile;
  /** Which occurrence of the exercise in its workout (steps.ordinal): the same exercise twice keeps two histories. */
  place?: number;
  /** The bar it is done with (equipment.barOf): its weight is where the plates start from. */
  bar?: BarSetup;
  /** Weights already logged in the workout under way: real positions of the stack too. */
  today?: number[];
  /** A machine that takes weight off the body: its weights are under zero, and none of them adds any. */
  help?: boolean;
}) {
  if (o.help && p.loadKg) p = { ...p, loadKg: -Math.abs(p.loadKg) };
  // This instance's own sets, on the same equipment only (a machine's weights do not compare with another's).
  const pick = (s: Session) => sameInstance(s, p, o.place ?? 0).filter((x) => !x.loose && comparable(x, o.profile ? o.use : undefined));
  // A stack without a profile: the weights logged on it, when they show the usual steps are not its own.
  const machine = (o.help ? helpProfile(o.profile) : o.profile) ?? (o.kind === 'stack' ? learnedWeights([...[...history].sort((a, b) => a.date.localeCompare(b.date)).map((s) => pick(s).map((x) => x.loadKg)), o.today ?? []], o.unit) : undefined);
  const usual = loadRounding(o.kind, o.unit, machine, o.bar && !o.bar.fixed ? o.bar.kg : undefined);
  const r = o.help ? { ...usual, snap: (kg: number) => Math.min(0, usual.snap(kg)) } : usual;
  const last = history
    .filter((s) => s.finishedAt)
    .sort((a, b) => b.finishedAt!.localeCompare(a.finishedAt!))
    .map((s) => straight(pick(s)).find((x) => x.loadKg !== 0))
    .find(Boolean);
  const step = r.step(last?.loadKg ?? p.loadKg ?? 20);
  const opts: StartOptions = { pick, help: o.help, ...(machine ? { up: (kg: number) => above(machine, kg) } : o.kind === 'barbell' && o.bar && !o.bar.fixed ? { up: (kg: number) => r.snap(kg + r.step(kg)) } : {}) };
  return {
    step: r.step, snap: r.snap,
    /** The weights it can be set to, when known: its machine profile, or learned from what was logged. */
    machine,
    advice: progression(history, p, step, o.kind === 'bodyweight', r.snap, opts),
    planned: planSets(p, history, r.snap, step, opts),
  };
}

export type PRKind = 'first' | 'weight' | 'e1rm' | 'reps' | 'volume';
export interface PR {
  exerciseId: string; kind: PRKind; value: number; previous: number | null; reps: number;
  /** All the weight moved (both dumbbells); records compare this. */
  loadKg: number;
  /** The weight as it is shown on a set: per dumbbell, with how many were held. */
  kg: number; implements: 1 | 2;
  /** The set the record beats, shown the same way (none for a first time). */
  was: { kg: number; implements: 1 | 2; reps: number } | null;
}

/** The better of two sets: more weight moved, then more reps. */
const better = (a: WorkoutSet, b: WorkoutSet) => (totalLoad(b) > totalLoad(a) || (totalLoad(b) === totalLoad(a) && b.reps > a.reps) ? b : a);

/** What was done of an exercise on one day on one machine (none set: no `profileId`). */
export interface MachineDay { key: string; date: string; profileId?: string; ids: string[]; count: number; best: WorkoutSet }
/** An exercise's logged sets by day and by the machine they were done on, the latest first. */
export function machineDays(sessions: Pick<Session, 'id' | 'date' | 'sets'>[], exerciseId: string): MachineDay[] {
  const by = new Map<string, MachineDay>();
  for (const { id, date, sets } of sessions) for (const x of sets) {
    if (x.exerciseId !== exerciseId) continue;
    const key = `${id}|${x.profileId ?? ''}`, g = by.get(key);
    if (!g) { by.set(key, { key, date, ...(x.profileId ? { profileId: x.profileId } : {}), ids: [x.id], count: x.warmup ? 0 : 1, best: x }); continue; }
    g.ids.push(x.id);
    // A warm-up is the best one only while there is nothing else.
    g.best = x.warmup && g.count ? g.best : !x.warmup && !g.count ? x : better(g.best, x);
    if (!x.warmup) g.count += 1;
  }
  return [...by.values()].sort((a, b) => b.date.localeCompare(a.date));
}

/**
 * Records a session sets, against every finished session before it (earlier dates, or earlier the same
 * day). Each exercise gets at most one record, the strongest kind it earned:
 * - first: the exercise was never logged before (a baseline)
 * - weight: heavier than any earlier set
 * - e1rm: a better estimated max (estimateOf: Epley, 10 reps or fewer)
 * - reps: more reps than ever at this weight or heavier
 * - volume: the best single set, weight x reps
 * Dumbbell weights count both bells; warm-ups are ignored. Estimates as everywhere (estimateOf, 10 reps or fewer).
 */
export function personalRecords(sessions: Session[], session: Session): PR[] {
  const end = session.finishedAt ?? '9999';
  const prior = sessions.filter((s) => s.id !== session.id && s.finishedAt && (s.date < session.date || (s.date === session.date && s.finishedAt < end)));
  return groupByExercise(straight(session.sets)).flatMap(({ exerciseId, sets }) => {
    const all = sets.filter((x) => x.reps > 0 && !x.loose);
    if (!all.length) return [];
    // Like with like: one machine's weights are not another's.
    const on = all.reduce(better).profileId, done = all.filter((x) => x.profileId === on);
    const ever = prior.flatMap((s) => straight(s.sets).filter((x) => x.exerciseId === exerciseId && x.reps > 0 && !x.loose)), before = ever.filter((x) => x.profileId === on);
    if (ever.length && !before.length) return [];
    const top = done.reduce(better);
    const shown = (x: WorkoutSet) => ({ kg: setKg(x), implements: x.implements ?? 1, reps: x.reps });
    const pr = (kind: PRKind, value: number, previous: number | null, x = top, was?: WorkoutSet): PR[] => [{ exerciseId, kind, value, previous, loadKg: totalLoad(x), ...shown(x), was: was ? shown(was) : null }];
    const best = (of: (x: WorkoutSet) => number, from = before) => from.reduce((a, b) => (of(b) > of(a) ? b : a));
    if (!before.length) return pr('first', totalLoad(top), null);

    const heaviest = Math.max(...before.map(totalLoad));
    if (totalLoad(top) > heaviest + 0.01) return pr('weight', totalLoad(top), heaviest, top, best(totalLoad));

    // The same estimate as everywhere else (estimateOf: 10 reps or fewer).
    const est = (x: WorkoutSet) => estimateOf(x) ?? 0;
    const bestE = Math.max(...before.map(est));
    const e = done.reduce((a, b) => (est(b) > est(a) ? b : a));
    if (est(e) > bestE + 0.01) return pr('e1rm', est(e), bestE || null, e, bestE ? best(est) : undefined);

    for (const x of done) {
      const asHeavy = before.filter((y) => totalLoad(y) >= totalLoad(x) - 0.01);
      const most = Math.max(0, ...asHeavy.map((y) => y.reps));
      if (x.reps > most) return pr('reps', x.reps, most || null, x, asHeavy.length ? best((y) => y.reps, asHeavy) : undefined);
    }
    const bestV = Math.max(...before.map(setVolume));
    const v = done.reduce((a, b) => (setVolume(b) > setVolume(a) ? b : a));
    if (setVolume(v) > bestV + 0.01) return pr('volume', setVolume(v), bestV, v, best(setVolume));
    return [];
  });
}

/** Rest before set i: as recorded, or worked out from the time since the previous set (up to 30 min). */
export function restBefore(sets: WorkoutSet[], i: number) {
  if (sets[i].restSeconds !== null && sets[i].restSeconds !== undefined) return sets[i].restSeconds;
  if (i === 0) return null;
  const s = (Date.parse(sets[i].completedAt) - Date.parse(sets[i - 1].completedAt)) / 1000;
  return s > 0 && s <= 1800 ? Math.round(s) : null;
}

/**
 * Warm-up ramps by number of warm-up sets: share of the working weight and reps. Two sets follow
 * Ribeiro et al. (2021: 40% and 80% of the training load before 3 x 6), with fewer reps on the heavier
 * one; their review found single warm-ups work best when heavier, hence 70% for one.
 */
const RAMPS: [number, number][][] = [
  [],
  [[0.7, 5]],
  [[0.4, 6], [0.8, 4]],
  [[0.4, 8], [0.6, 5], [0.8, 3]],
  [[0.4, 8], [0.55, 5], [0.7, 3], [0.85, 1]],
  [[0.4, 8], [0.5, 5], [0.6, 4], [0.75, 2], [0.85, 1]],
];

export interface PlannedSets {
  workKg: number | null; // per dumbbell when two are used
  basis: string; // where the working weight comes from
  warmups: { kg: number | null; reps: number; share: number }[];
  working: { reps: string; timed: boolean; rir: number; restSeconds: number }[];
}

/**
 * The sets of one planned exercise with weights: the warm-up ramp up to the working weight, then the
 * working sets. The working weight is the program's, else the one that should leave the target RIR
 * at the middle of the rep range from the latest set logged with an RIR (see loadForRir), else the
 * last weight used. `round` snaps a weight to what the equipment allows.
 */
export function planSets(p: Prescription, sessions: Session[], round: (kg: number) => number, stepKg = 2.5, opts?: StartOptions): PlannedSets {
  const w = startWeight(p, sessions, stepKg, false, round, opts);
  const workKg = w.kg === null ? null : w.kind === 'program' ? w.kg : round(w.kg);
  const basis = w.kg === null ? 'No weight yet: pick one you can lift for the reps with the RIR left, then the next plan suggests from it.' : w.basis;
  const ramp: [number, number][] = p.warmups?.length ? p.warmups.map((w) => [w.share, w.reps]) : RAMPS[Math.min(5, p.warmupSets ?? 0)];
  return {
    workKg,
    basis,
    warmups: ramp.map(([share, reps]) => ({ share, reps, kg: workKg === null ? null : round(scaled(workKg, share)) })),
    working: Array.from({ length: p.sets }, (_, i) => {
      const t = p.setPlan?.[i] ?? p;
      return { reps: t.hold ? secondsSpan(t.hold.minSeconds, t.hold.maxSeconds) : t.minReps === t.maxReps ? `${t.minReps}` : `${t.minReps}–${t.maxReps}`, timed: !!t.hold, rir: t.rir, restSeconds: t.restSeconds };
    }),
  };
}

/**
 * Warm-ups still ahead of an exercise's first working set: the next one's number, how many there are
 * and its reps; null once a working set is logged or there are none. Before the workout screen has
 * set anything up for the exercise this comes from the plan, so the first set is never shown as
 * "Set 1" while its warm-ups are still to do.
 */
export function warmupAhead(session: Session, which: string | number, history: Session[]) {
  const i = typeof which === 'number' ? which : session.plan.findIndex((x) => x.exerciseId === which);
  const p = session.plan[i];
  if (!p) return null;
  const mine = setsOf(session, i);
  if (straight(mine).length) return null;
  const d = session.drafts?.[p.occurrence ?? p.exerciseId];
  const ramp = planSets(p, history, (kg) => kg).warmups;
  const logged = mine.filter((x) => x.warmup).length;
  // A draft says what the screen is set to: a warm-up, or (switched off there) the working set.
  if (d ? !d.warmup : logged >= ramp.length) return null;
  const of = Math.max(ramp.length, logged + 1);
  return { n: logged + 1, of, reps: d?.reps ?? ramp[logged]?.reps ?? 8 };
}

/**
 * Seconds of a session still to go, from what is left of its plan: each working set about 45 s of
 * lifting plus its planned rest (as the plan cards estimate), each warm-up not yet done about 30 s plus
 * 60 s, each drop or rest-pause mini-set about 20 s plus its pause. With the time already spent this
 * gives the session's progress by time: elapsed / (elapsed + left).
 */
export function sessionLeft(plan: Prescription[], sets: WorkoutSet[]): number {
  let t = 0;
  for (const [i, p] of plan.entries()) {
    const mine = sets.filter((x) => belongs(x, plan, i));
    const doneStraight = straight(mine).length;
    const sets_ = Math.max(0, p.sets - doneStraight);
    const warmPlanned = p.warmups?.length ?? p.warmupSets ?? 0;
    const warm = doneStraight ? 0 : Math.max(0, warmPlanned - mine.filter((x) => x.warmup).length);
    if (p.setPlan) {
      // Plan v2: each remaining set with its own rest and its own chained steps.
      // A hold takes its seconds instead of about 45 s of reps; steps with a pause add it.
      for (const x of p.setPlan.slice(doneStraight)) t += (x.hold ? x.hold.maxSeconds + 15 : 45) + x.restSeconds + (x.extensions ?? []).reduce((n, e) => n + 20 + (e.restBeforeSeconds > 0 ? e.restBeforeSeconds : 5), 0);
      if (p.unilateral) t += p.setPlan.slice(doneStraight).reduce((n, x) => n + (x.hold ? x.hold.maxSeconds : 45) + p.unilateral!.sideRestSeconds, 0);
      t += warm * 90;
      continue;
    }
    const tech = p.technique ? (p.technique.on === 'all' ? sets_ : sets_ ? 1 : 0) * p.technique.count : 0;
    t += sets_ * ((p.hold ? p.hold.maxSeconds + 15 : 45) + p.restSeconds) + warm * 90 + tech * (20 + (p.technique?.kind === 'restPause' ? p.technique.restSeconds ?? 15 : 5));
  }
  return t;
}
