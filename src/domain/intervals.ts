// Cardio interval timeline and the countdown schedule shared by cardio and rest timers.
import { indoorPlan, spokenChange } from './machines.ts';
import { cueWords, paceInText, spokenPace } from './track.ts';
import type { CardioSegment, IntervalPlan, MachineSettings, PaceRange } from './types.ts';

export type PhaseKind = 'warmup' | 'work' | 'recovery' | 'cooldown';
/** A step of the session. Segments carry their place in the round: step 2 of steps 4. */
export interface Phase { kind: PhaseKind; round: number; seconds: number; cue: string; pace: PaceRange | null; start: number; end: number; settings?: MachineSettings; step?: number; steps?: number }

/** The segments of a plan that has them (each at least 5 s), else null. */
export const segmentsOf = (plan: Pick<IntervalPlan, 'segments'>): CardioSegment[] | null => {
  const list = (plan.segments ?? []).filter((x) => x && x.seconds > 0);
  return list.length ? list : null;
};

/** The cue a phase shows; warm-up and cool-down have a default. */
export function phaseCue(plan: IntervalPlan, kind: PhaseKind) {
  if (kind === 'warmup') return plan.warmupCue || 'Easy';
  if (kind === 'cooldown') return plan.cooldownCue || 'Ease down';
  return kind === 'work' ? plan.workCue : plan.recoveryCue;
}

/** A phase's pace window: the plan's own, or one written in its cue ("4:30 /km"). */
export function phasePace(plan: IntervalPlan, kind: PhaseKind): PaceRange | null {
  const own = { warmup: plan.warmupPace, work: plan.workPace, recovery: plan.recoveryPace, cooldown: plan.cooldownPace }[kind];
  return own ?? paceInText(phaseCue(plan, kind));
}

export function timeline(plan: IntervalPlan): Phase[] {
  const out: Phase[] = [];
  let t = 0;
  const push = (p: Omit<Phase, 'start' | 'end'>) => {
    if (p.seconds <= 0) return;
    out.push({ ...p, start: t, end: t + p.seconds });
    t += p.seconds;
  };
  const add = (kind: PhaseKind, round: number, seconds: number) => {
    const settings = plan[`${kind}Settings`];
    push({ kind, round, seconds, cue: phaseCue(plan, kind), pace: phasePace(plan, kind), ...(settings ? { settings } : {}) });
  };
  const segs = segmentsOf(plan);
  add('warmup', 0, plan.warmupSeconds);
  for (let r = 1; r <= plan.rounds; r++) {
    if (segs) {
      segs.forEach((g, i) => push({
        kind: g.kind === 'recovery' ? 'recovery' : 'work', round: r, seconds: g.seconds, cue: g.cue ?? '',
        pace: g.pace ?? paceInText(g.cue ?? ''), step: i + 1, steps: segs.length, ...(g.settings && Object.keys(g.settings).length ? { settings: g.settings } : {}),
      }));
    } else add('work', r, plan.workSeconds);
    if (r < plan.rounds) add('recovery', r, plan.recoverySeconds);
  }
  add('cooldown', 0, plan.cooldownSeconds);
  return out;
}

const LABELS: Record<PhaseKind, string> = { warmup: 'Warm-up', work: 'Work', recovery: 'Recover', cooldown: 'Cool-down' };

/**
 * A phase's name on screen, in the island and in notifications: "Work 2/6", "Recover 2/6",
 * "Segment 2/4", "Segment 2/4 · round 1/3".
 */
export function phaseTitle(plan: Pick<IntervalPlan, 'rounds'>, p: Phase | null | undefined): string {
  if (!p) return 'Done';
  if (p.step) return `Segment ${p.step}/${p.steps}${plan.rounds > 1 ? ` · round ${p.round}/${plan.rounds}` : ''}`;
  return `${LABELS[p.kind]}${p.round && plan.rounds > 1 ? ` ${p.round}/${plan.rounds}` : ''}`;
}

/**
 * The progress dots under the clock: one per round, or one per segment when a single round is made of
 * segments. current is 1-based (0 before the first), done counts the finished ones.
 */
export function progressDots(plan: Pick<IntervalPlan, 'rounds'>, phases: Phase[], index: number) {
  const p = phases[index];
  const steps = phases.find((x) => x.steps)?.steps ?? 0;
  if (plan.rounds <= 1 && steps > 1) {
    return { count: steps, current: p?.step ?? 0, done: phases.slice(0, index).filter((x) => x.step).length };
  }
  // A round is done once its last work or segment phase has passed (classic recovery sits between rounds).
  const last = new Map<number, number>();
  phases.forEach((x, i) => { if (x.round && (x.kind === 'work' || x.step)) last.set(x.round, i); });
  const done = [...last.values()].filter((i) => i < index).length;
  const current = !p || !p.round ? 0 : p.round;
  return { count: plan.rounds, current: p?.kind === 'cooldown' ? 0 : current, done };
}

/** A length as the voice says it: "45 seconds", "2 minutes", "2 minutes 30". */
export function spokenTime(seconds: number) {
  const s = Math.round(seconds);
  if (s <= 90) return s === 1 ? '1 second' : `${s} seconds`;
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60, minutes = `${m} ${m === 1 ? 'minute' : 'minutes'}`;
  // A quarter, a half or three quarters of a minute belong to the sentence ("2 minutes 30"); any other time is two of them.
  const parts = [h && (h === 1 ? '1 hour' : `${h} hours`), m && (r % 15 || h || m > 20 ? minutes : `${minutes}${r ? ` ${r}` : ''}`), r && (r % 15 || h || m > 20 || !m) && (r === 1 ? '1 second' : `${r} seconds`)];
  return parts.filter(Boolean).join('. ');
}

/** The pace to hold, "Aim for 7 45": the middle of its window. */
export const spokenAim = (r: PaceRange, unit: 'km' | 'mi' = 'km') => `Aim for ${spokenPace((r.fast + r.slow) / 2, unit)}`;

/**
 * What the voice coach says as a phase starts, in short sentences, each one a recording of its own (yondVoice.ts): the round, the
 * phase, its length, how many rounds are left, the cue, the machine and the pace. With no phase (index past the end), the closing line.
 */
export function announce(plan: IntervalPlan, phases: Phase[], index: number, paced = true) {
  const p = phases[index];
  if (!p) return 'Workout complete. You earned it.';
  const say: string[] = [], left = plan.rounds - p.round;
  if (plan.rounds > 1 && p.round > 0 && (p.step ? p.step === 1 : p.kind === 'work')) say.push(!left ? 'Last round' : plan.rounds > 12 ? `Round ${p.round}` : `Round ${p.round} of ${plan.rounds}`);
  if (p.kind === 'cooldown') say.push(plan.rounds > 1 ? 'All rounds done' : 'Work done');
  const steps = p.steps ?? 1;
  say.push(steps > 1 ? (p.step === steps ? 'Last segment' : steps > 6 ? `Segment ${p.step}` : `Segment ${p.step} of ${steps}`) : p.step && p.kind === 'recovery' ? 'Easy' : LABELS[p.kind], spokenTime(p.seconds));
  if (p.kind === 'recovery' && !p.step && left) say.push(`${left} ${left === 1 ? 'round' : 'rounds'} to go`);
  const cue = cueWords(p.cue);
  if (cue && !say.includes(cue)) say.push(cue);
  // On a machine, what to set it to: all of it at the start, then only what changes.
  const set = spokenChange(phases[index - 1]?.settings, p.settings);
  if (set) say.push(set);
  if (paced && p.pace && !indoorPlan(plan)) say.push(spokenAim(p.pace, plan.paceUnit ?? 'km'));
  return `${say.join('. ')}.`;
}

/** Halfway through a long phase: the minutes left when they are whole ones, else a word to hold on. */
export function halfway(kind: PhaseKind, remaining: number) {
  const m = Math.round(remaining / 60), whole = Math.abs(remaining - m * 60) < 3 && m >= 2 && m <= 30;
  return `Halfway. ${whole ? `${m} minutes left` : kind === 'work' ? "Don't slow down now" : 'Breathe'}.`;
}

/**
 * A heads-up before the machine has to change, so there is time to reach the console: "Coming up. Incline 12 percent". Null when the
 * next phase changes no setting.
 */
export function upNext(phases: Phase[], index: number): string | null {
  const p = phases[index];
  const n = phases[index + 1];
  if (!p || !n?.settings) return null;
  const change = spokenChange(p.settings, n.settings);
  return change ? `Coming up. ${change}.` : null;
}

/** Roughly how far a plan goes at the middle of each phase's pace window, in km; null without paces. */
export function plannedKm(phases: Phase[]) {
  if (!phases.some((p) => p.pace)) return null;
  return phases.reduce((n, p) => n + (p.pace ? p.seconds / ((p.pace.fast + p.pace.slow) / 2) : 0), 0);
}

export const totalSeconds = (plan: IntervalPlan) => timeline(plan).reduce((n, p) => n + p.seconds, 0);

/** A running clock that survives pauses: elapsed = banked + (now − resumedAt). */
export interface Clock { banked: number; resumedAt: number | null }
export const elapsed = (c: Clock, now = Date.now()) => c.banked + (c.resumedAt === null ? 0 : (now - c.resumedAt) / 1000);
export const pause = (c: Clock, now = Date.now()): Clock => ({ banked: elapsed(c, now), resumedAt: null });
export const resume = (c: Clock, now = Date.now()): Clock => (c.resumedAt === null ? { ...c, resumedAt: now } : c);

export function position(phases: Phase[], seconds: number) {
  const index = phases.findIndex((p) => p.end > seconds);
  if (index < 0) return { index: phases.length, phase: null, remaining: 0, progress: 1 };
  const phase = phases[index];
  return { index, phase, remaining: phase.end - seconds, progress: (seconds - phase.start) / phase.seconds };
}

/** Jumps to the start of the next phase. */
export function skip(c: Clock, phases: Phase[], now = Date.now()): Clock {
  const p = position(phases, elapsed(c, now));
  const target = p.phase ? p.phase.end : elapsed(c, now);
  return { banked: target, resumedAt: c.resumedAt === null ? null : now };
}

/**
 * Which beep to play for a given whole second remaining. A countdown of N gives a short
 * tick at N…1 seconds and the long tone at 0, so "5" sounds 5-4-3-2-1-GO.
 */
export function beepFor(remaining: number, countdown: number): 'tick' | 'end' | null {
  const s = Math.ceil(remaining - 1e-6);
  if (s <= 0) return 'end';
  return countdown > 0 && s <= countdown ? 'tick' : null;
}

export const formatClock = (s: number) => {
  const v = Math.max(0, Math.ceil(s));
  const h = Math.floor(v / 3600);
  const m = Math.floor((v % 3600) / 60);
  const sec = String(v % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
};

/** A range of seconds as it is read: "45 s", "30–60 s", and from two minutes on "5:00–10:00". */
export const secondsSpan = (a: number, b = a) => { const long = Math.max(a, b) >= 120, one = (v: number) => (long ? formatClock(v) : `${v}`); return `${one(a)}${a === b ? '' : `–${one(b)}`}${long ? '' : ' s'}`; };

/** Pace in min/km from a distance and minutes. */
export function pace(minutes: number, km: number | null) {
  if (!km || km <= 0 || minutes <= 0) return null;
  const p = minutes / km;
  return `${Math.floor(p)}:${String(Math.round((p % 1) * 60)).padStart(2, '0')} /km`;
}

/** Energy estimate from MET values (Compendium of Physical Activities): kcal = MET × kg × hours. */
export const METS: Record<string, number> = {
  Running: 9.8, Walking: 3.5, Cycling: 7.5, Rowing: 7, Swimming: 6, Elliptical: 5, Stairs: 8.8, HIIT: 8, Treadmill: 8, Other: 5,
};
/** Who the estimate is for: with an average heart rate, sex and age, the heart rate drives it. */
export interface KcalPerson { sex: 'male' | 'female' | null; birthYear: number | null }

/**
 * Energy of a cardio session. With an average heart rate (90–200 bpm, from a watch or strap), sex and
 * age it uses Keytel et al. 2005 (J Sports Sci 23:289, from heart rate during submaximal exercise):
 * men kJ/min = −55.0969 + 0.6309·HR + 0.1988·kg + 0.2017·age; women −20.4022 + 0.4472·HR − 0.1263·kg
 * + 0.074·age. Otherwise MET × kg × hours.
 */
export function cardioKcal(activity: string, minutes: number, weightKg: number | null, avgHr?: number | null, who?: KcalPerson, year = new Date().getFullYear()) {
  if (!weightKg) return null;
  const age = who?.birthYear ? year - who.birthYear : null;
  if (avgHr && avgHr >= 90 && avgHr <= 200 && age && who?.sex) {
    const kj = who.sex === 'male'
      ? -55.0969 + 0.6309 * avgHr + 0.1988 * weightKg + 0.2017 * age
      : -20.4022 + 0.4472 * avgHr - 0.1263 * weightKg + 0.074 * age;
    if (kj > 0) return Math.round((kj / 4.184) * minutes);
  }
  return Math.round((METS[activity] ?? 5) * weightKg * (minutes / 60));
}
