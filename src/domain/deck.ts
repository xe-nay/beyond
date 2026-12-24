// The workout deck: an exercise as its run of cards, one per warm-up, working set and step chained to a set
// (drop, rest-pause, myo-reps...), each done, now or still to do; and, for any card, the same set last time.
// The workout screen draws them (tiles above, the card in the middle); nothing here draws or saves.
import { straight } from './calc.ts';
import { formatClock, secondsSpan } from './intervals.ts';
import { chainAt, plannedLoad, targetAt } from './planV2.ts';
import { addedPlates, formatWeight, loadBarbell, toDisplay, type Plate } from './plates.ts';
import { chainsOf, STEP_LABEL, stepWeight } from './steps.ts';
import type { BarSetup, Extension, Prescription, SetTarget, StepKind, Unit, WorkoutSet } from './types.ts';

export interface DeckCard {
  /** w0, s1, s1e0: the same card before and after it is logged. */
  id: string;
  kind: 'warmup' | 'set' | 'step';
  state: 'done' | 'now' | 'todo';
  /** Its number: warm-up n, working set n, step n of its set (from 1). */
  n: number;
  /** The working set it is, or belongs to (from 0); -1 for a warm-up. */
  at: number;
  /** W1, 2, TOP, BO1, D1. */
  tag: string;
  /** "Warm-up 1", "Set 2", "Top set", "Back-off 1", "Drop set 1". */
  name: string;
  /** What was logged. */
  set?: WorkoutSet;
  target?: SetTarget;
  step?: Extension;
  stepKind?: StepKind;
  /** The weight it is planned at, in kg (as logged when done). */
  kg: number;
  /** What it asks for: "8–12", "30–45 s", "≤15"; and the reps in reserve (null when it asks for none). */
  ask: string;
  rir: number | null;
  /** Its weight follows a set not done yet. */
  provisional: boolean;
  optional: boolean;
}

/** The numbers being entered, as far as the cards need them. */
interface Entry { kg: number; warmup: boolean; technique?: StepKind; step?: number; count?: number; chainOf?: number }

const span = (a: number, b: number) => (a === b ? `${a}` : `${a}–${b}`);
/** The reps in reserve a set asks for; none on a timed exercise, unless its plan writes them for each set. */
export const effortOf = (p: Prescription, t: SetTarget) => (t.hold && !holdRated(p) ? null : t.rir);
/** Whether a set done for time is rated: only where the plan writes each set out, with its RIR. */
export const holdRated = (p: Prescription) => !!p.setPlan;
/** What a set asks for: "8–12" reps, or "30–45 s" for a hold. */
export const askOf = (t: SetTarget) => (t.hold ? secondsSpan(t.hold.minSeconds, t.hold.maxSeconds) : span(t.minReps, t.maxReps));

/** A working set's tag and name: TOP "Top set", BO1 "Back-off 1", else its number. */
function setNames(p: Prescription, i: number) {
  const t = p.setPlan?.[i];
  if (t?.kind === 'topSet') return { tag: 'TOP', name: 'Top set' };
  if (t?.kind === 'backOff') { const n = p.setPlan!.slice(0, i + 1).filter((x) => x.kind === 'backOff').length; return { tag: `BO${n}`, name: `Back-off ${n}` }; }
  return { tag: `${i + 1}`, name: `Set ${i + 1}` };
}

/** The set a planned share refers to; not done yet, the weight that follows from it is provisional. */
function refOf(p: Prescription, t: SetTarget, done: WorkoutSet[]) {
  const load = t.load;
  if (load.mode !== 'relative') return null;
  const at = p.setPlan?.findIndex((x) => x.id === load.ref) ?? -1;
  return { at, percent: load.percent, provisional: !done[at] };
}
/** That share in words: "90% of the top set (provisional)". */
function shareOf(p: Prescription, t: SetTarget, done: WorkoutSet[]) {
  const r = refOf(p, t, done);
  return r && `${r.percent}% of ${p.setPlan?.[r.at]?.kind === 'topSet' ? 'the top set' : `set ${r.at + 1}`}${r.provisional ? ' (provisional)' : ''}`;
}

/** What is particular to a set beyond its reps and RIR: its share of another set, its tempo, partials. */
export const setExtras = (p: Prescription, t: SetTarget, done: WorkoutSet[]) =>
  [shareOf(p, t, done), t.tempo ? `tempo ${t.tempo}` : null, t.rom ? `lengthened ${STEP_LABEL.partials.name.toLowerCase()}` : null].filter((x): x is string => !!x);

/** A set in words: "Back-off 1 · 8–12 reps · target RIR 2 · 90% of the top set (provisional)". */
export function setLine(p: Prescription, i: number, done: WorkoutSet[]) {
  const t = targetAt(p, i);
  return [setNames(p, i).name, t.hold ? askOf(t) : `${askOf(t)} reps`, ...(effortOf(p, t) === null ? [] : [`target RIR ${t.rir}`]), ...setExtras(p, t, done)].join(' · ');
}

/** What is particular to a step: how much lighter it is, the pause before it, and whether it can be left out. */
export const stepExtras = (e: Extension) => [
  e.kind === 'mechanicalDrop' && e.variant ? e.variant : null,
  e.loadPercent !== undefined && e.loadPercent < 100 ? `−${100 - e.loadPercent}%` : 'same weight',
  e.restBeforeSeconds ? `after ${e.restBeforeSeconds} s` : 'no pause',
  e.optional ? 'optional' : null,
].filter((x): x is string => !!x);

/**
 * The cards of an exercise in order. \`ramp\` is the whole warm-up ramp, \`workKg\` the working weight, \`snap\` and
 * \`stepAt\` the equipment's own rounding, \`skipped\` the ids of steps left out on purpose. Exactly one card is
 * "now" while there is something to log, none once every set is done.
 */
export function deckOf(p: Prescription, done: WorkoutSet[], draft: Entry, o: {
  ramp: { kg: number; reps: number }[]; workKg: number; snap: (kg: number) => number; stepAt: (kg: number) => number; skipped: Set<string>;
}): DeckCard[] {
  const cards: DeckCard[] = [];
  const work = straight(done);
  const chains = chainsOf(done);
  const base = { provisional: false, optional: false };

  const warm = done.filter((x) => x.warmup);
  const asked = Math.max(o.ramp.length, warm.length + (draft.warmup ? 1 : 0));
  for (let k = 0; k < asked; k++) {
    const set = warm[k];
    const now = !set && k === warm.length && draft.warmup;
    const w = o.ramp[k];
    cards.push({ ...base, id: `w${k}`, kind: 'warmup', state: set ? 'done' : now ? 'now' : 'todo', n: k + 1, at: -1, tag: `W${k + 1}`, name: `Warm-up ${k + 1}`, set, kg: set?.loadKg ?? (now ? draft.kg : w?.kg ?? draft.kg), ask: `${w?.reps ?? 8}`, rir: null });
  }

  const live = draft.technique && work.length ? draft.chainOf ?? work.length - 1 : -1;
  for (let i = 0; i < Math.max(p.sets, work.length); i++) {
    const set = work[i];
    const t = targetAt(p, i);
    const now = !set && i === work.length && !draft.warmup && live < 0;
    const own = t.load.mode === 'auto' ? null : plannedLoad(p, i, work, null).kg;
    const kg = set?.loadKg ?? (now ? draft.kg : own !== null ? o.snap(own) : o.workKg);
    cards.push({ id: `s${i}`, kind: 'set', state: set ? 'done' : now ? 'now' : 'todo', n: i + 1, at: i, ...setNames(p, i), set, target: t, kg, ask: askOf(t), rir: effortOf(p, t), provisional: !set && !!refOf(p, t, work)?.provisional, optional: false });

    // The steps chained to the set: the ones done, then the ones to come (once the set is done, only while its chain runs).
    const logged = set ? chains[set.id] ?? [] : [];
    const planned = chainAt(p, i);
    logged.forEach((x, k) => {
      const kind = x.technique!;
      cards.push({ ...base, id: `s${i}e${k}`, kind: 'step', state: 'done', n: k + 1, at: i, tag: `${STEP_LABEL[kind].short}${k + 1}`, name: `${STEP_LABEL[kind].name} ${k + 1}`, set: x, stepKind: kind, kg: x.loadKg, ask: `${x.reps}`, rir: null });
    });
    if (set && live !== i) continue;
    // A chain started by hand has no plan behind it: its steps are all of its own kind.
    const byHand = live === i && draft.chainOf === undefined;
    const from = live === i ? (draft.step ?? 1) - 1 : 0;
    const count = byHand ? draft.count ?? 1 : planned.length;
    let w = live === i ? draft.kg : kg;
    for (let k = from; k < count; k++) {
      const e = byHand ? undefined : planned[k];
      const on = live === i && k === from;
      if (e && !on && o.skipped.has(e.id)) continue;
      const kind = on ? draft.technique! : e?.kind ?? draft.technique!;
      if (!on && e) w = stepWeight(w, e, o.snap, o.stepAt(w)) ?? w;
      cards.push({
        id: `s${i}e${Math.max(k, logged.length)}`, kind: 'step', state: on ? 'now' : 'todo', n: k + 1, at: i, tag: `${STEP_LABEL[kind].short}${k + 1}`, name: `${STEP_LABEL[kind].name} ${k + 1}`,
        step: e, stepKind: kind, kg: w, ask: e ? `≤${e.maxReps}` : '', rir: e?.rir ?? null, provisional: !set, optional: !!e?.optional,
      });
    }
  }
  return cards;
}

/**
 * The same card last time: the same warm-up, the same working set, or the same kind of step at the same place.
 * A working set there was no equal of last time takes the last one done then (\`same\` false, \`name\` says which).
 */
export function lastFor(card: Pick<DeckCard, 'kind' | 'n' | 'at' | 'stepKind'>, last: WorkoutSet[]): { set: WorkoutSet; name: string; same: boolean } | null {
  if (card.kind === 'warmup') {
    const set = last.filter((x) => x.warmup)[card.n - 1];
    return set ? { set, name: `Warm-up ${card.n}`, same: true } : null;
  }
  const work = straight(last);
  if (card.kind === 'step') {
    const owner = work[card.at];
    const set = owner && chainsOf(last)[owner.id]?.[card.n - 1];
    return set && set.technique === card.stepKind ? { set, name: `${STEP_LABEL[set.technique!].name} ${card.n}`, same: true } : null;
  }
  if (!work.length) return null;
  const i = Math.min(card.at, work.length - 1);
  return { set: work[i], name: `Set ${i + 1}`, same: i === card.at };
}

/** What is being entered against last time: the difference in weight and in reps, and whether it is more work on both counts. */
export function against(now: { kg: number; reps: number }, last: { kg: number; reps: number }) {
  const r = (v: number) => Math.round(v * 100) / 100;
  const kg = r(now.kg - last.kg), reps = now.reps - last.reps;
  return { kg, reps, beats: kg >= 0 && reps >= 0 && (kg > 0 || reps > 0) };
}

/** How a weight is made up: `words` says it, the rest is what the card draws of it, in this order. */
export interface LoadParts {
  words: string;
  /** "96% of 84.7 kg", "22 + 22", "Empty bar". */
  lead?: string; plates: Plate[];
  /** After the plates: "each side". */
  after?: string;
  /** What it comes to: "101.3 kg". */
  total?: string;
  /** What the plates cannot make: "1 kg won't load". */
  short?: string;
}
/** The plates on each side, one bell or two, the body weight moved and what is carried on top. */
export function loadParts(o: {
  kind: 'barbell' | 'dumbbell' | 'kettlebell' | 'stack' | 'bodyweight' | /** On a machine, no bar. */ 'plates'; kg: number; unit: Unit; count: 1 | 2; bar?: BarSetup; band?: boolean;
  /** Body weight exercises: the share of body weight moved, and the body weight in kg. */
  share?: number | null; weighed?: number | null;
  /** Added weight written out, not as the plates he carries. */ written?: boolean;
}): LoadParts {
  const { kg, unit } = o;
  const n = (v: number) => formatWeight(v, unit), w = (v: number) => `${n(v)} ${unit}`;
  const only = (words: string): LoadParts => ({ words, lead: words, plates: [] });
  if (o.kind === 'barbell' || o.kind === 'plates') {
    const bar = o.kind === 'plates' ? 0 : o.bar && !o.bar.fixed ? o.bar.kg : null;
    if (bar === null) return only('Fixed barbell');
    const l = loadBarbell(toDisplay(kg, unit), unit, Math.round(toDisplay(bar, unit) * 10) / 10);
    const short = l.missing > 0 ? `${l.missing} ${unit} won't load` : undefined;
    const on = l.perSide.length ? `${l.perSide.map((x) => x.weight).join(' + ')} each side` : bar ? 'Empty bar' : 'No plates';
    return { words: [on, short].filter(Boolean).join(' · '), plates: l.perSide, ...(l.perSide.length ? { after: 'each side' } : { lead: on }), short };
  }
  if (o.kind === 'dumbbell' || o.kind === 'kettlebell') return o.count === 2 ? { words: `Two, ${w(kg * 2)} in all`, lead: `${n(kg)} + ${n(kg)}`, plates: [], total: w(kg * 2) } : only(`One ${o.kind}`);
  if (o.kind === 'stack') return { words: '', plates: [] };
  const added = kg > 0 ? ` + ${w(kg)}` : kg < 0 ? ` − ${w(-kg)} of help` : '', carried = addedPlates(kg, unit);
  const on = o.written && kg > 0 ? { plates: [], after: `+ ${w(kg)}` } : { plates: carried.plates, ...(kg < 0 ? { after: `− ${n(-kg)}` } : carried.rest > 0 ? { after: `+ ${carried.rest}` } : {}) };
  if (o.band) return { words: `Band${added}`, lead: 'Band', ...on };
  if (!o.share) return { words: `Body weight${added}`, lead: 'Body weight', ...on };
  const percent = `${Math.round(o.share * 100)}%`;
  if (!o.weighed) return { words: `Moves ${percent} of your body weight${added}`, lead: `${percent} of body weight`, ...on };
  const total = w(Math.round((o.share * o.weighed + kg) * 10) / 10);
  return { words: `${percent} of ${w(o.weighed)}${added} = ${total} moved`, lead: `${percent} of ${w(o.weighed)}`, ...on, total };
}

/** The plan of an exercise on one line: "3 × 8–12 · RIR 2 · rest 2:00", or for sets written out one by one
 * "Top 6–8 @1 · 2 back-off 8–12 @2 · rest 3:00". */
export function planLine(p: Prescription) {
  const rest = `rest ${formatClock(p.restSeconds)}`;
  const sets = p.setPlan ?? (p.hold ? [targetAt(p, 0)] : undefined);
  const first = sets?.[0];
  if (first?.hold && sets!.every((x) => x.hold && askOf(x) === askOf(first))) return `${p.sets} × ${askOf(first)} · ${rest}`;
  if (!sets || sets.every((x) => x.kind === 'working' && !x.hold && x.minReps === p.minReps && x.maxReps === p.maxReps && x.rir === p.rir && x.load.mode !== 'relative'))
    return `${p.sets} × ${span(p.minReps, p.maxReps)} · RIR ${p.rir}${first?.tempo && sets!.every((x) => x.tempo === first.tempo) ? ` · tempo ${first.tempo}` : ''} · ${rest}`;
  const runs: { text: string; n: number }[] = [];
  for (const t of sets) {
    const text = `${t.kind === 'topSet' ? 'top' : t.kind === 'backOff' ? 'back-off' : 'set'} ${askOf(t)} @${t.rir}`;
    const last = runs[runs.length - 1];
    if (last?.text === text) last.n++;
    else runs.push({ text, n: 1 });
  }
  return `${runs.map((r) => (r.n > 1 ? `${r.n} ${r.text}` : r.text)).join(' · ')} · ${rest}`.replace(/^./, (c) => c.toUpperCase());
}
