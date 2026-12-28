// The workout: the exercises along the top, the open one's sets as tiles, the set now as a card with its load
// drawn and last time's same set on it, and its numbers on wheels under it. Everything else (options, the whole
// workout, setup, numbers, tips) opens from the card. What is asked for and logged is decided here; the pieces
// that draw it are in src/components/deck.
import { useRouter } from 'expo-router';
import { useScreenOn } from '../src/keepAwake';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { defaultImplements, exercise, helps, loadKind, withBand } from '../src/catalog';
import { AttachmentPicker } from '../src/components/AttachmentPicker';
import { shortDate } from '../src/components/DayFlash';
import { CardBack } from '../src/components/deck/CardBack';
import { DeckCard, type CardView } from '../src/components/deck/DeckCard';
import { HELD_ROOM, HeldCard, type Held } from '../src/components/deck/HeldCard';
import { Strikes } from '../src/components/Lightning';
import { useHoldClock } from '../src/components/deck/holdClock';
import { HoldButton } from '../src/components/deck/HoldTime';
import { NumberPad, type PadField } from '../src/components/deck/NumberPad';
import { Numbers } from '../src/components/deck/Numbers';
import { Group, Option } from '../src/components/deck/Options';
import { Overview } from '../src/components/deck/Overview';
import { SetTiles, Tile, type TileView } from '../src/components/deck/SetTiles';
import { Sheet } from '../src/components/deck/Sheet';
import { RestButton, RestLevel } from '../src/components/deck/RestLevel';
import { YondPop } from '../src/components/YondPop';
import { useTalk, YondBand } from '../src/components/YondTalk';
import { proverbAt } from '../src/domain/proverbs';
import { bigStepLine, heard, holdLine, PAIN, painIn, proverbLine, remember, restLine, ruleLine, startLine, talkOf, warmLine, weightLine, type Line, type Talk, type WeightAsk } from '../src/domain/yond';
import { RirWheel, type Effort } from '../src/components/deck/RirWheel';
import { stopWheels, Wheel, type WheelProps } from '../src/components/deck/Wheel';
import { ExerciseStrip } from '../src/components/ExerciseStrip';
import { menu } from '../src/components/holdMenu';
import { Icon } from '../src/components/Icon';
import { SessionVolume } from '../src/components/SessionVolume';
import { Field, sideOf, type Side } from '../src/components/Panel';
import { Button, Press, Row, Segmented, Stepper, T, thud, Toggle } from '../src/components/ui';
import { Pull, Tuck, useAway } from '../src/components/Tuck';
import { leave } from '../src/nav';
import { currentExercise } from '../src/components/WorkoutDock';
import { confirmRemove } from '../src/confirm';
import { attachment, defaultAttachment, takesAttachment } from '../src/domain/attachments';
import { bodyKg, bodyShare } from '../src/domain/bodyweight';
import { liveAim, previousInstance, sessionLeft, setKg, startFor, straight, volumeLoad, warmupAhead } from '../src/domain/calc';
import { against, askOf, deckOf, effortOf, holdRated, lastFor, loadParts, planLine, setExtras, setLine, stepExtras, type DeckCard as Card } from '../src/domain/deck';
import { barKey, barOf, comparable, loadRounding, profileOf, typedWeight, weightChoices } from '../src/domain/equipment';
import { formatClock } from '../src/domain/intervals';
import { drawnAs, movementOf } from '../src/domain/movement';
import { chainAt, groupLabel, plannedLoad, roundRest, targetAt } from '../src/domain/planV2';
import { formatWeight, scaled, toDisplay, toKg } from '../src/domain/plates';
import { appSuggestion, metricsOf, suggest, type Suggestion } from '../src/domain/rules';
import { eachSide, fromSides, repsText } from '../src/domain/sides';
import { dropFromPlan, keyOf, movePlan, ordinal, setsOf, STEP_LABEL, stepWeight, stopsAfter } from '../src/domain/steps';
import { LONGEST, MOST_SECONDS, mostHeld, nextSeconds, ranFor } from '../src/domain/timed';
import type { StepKind, Unit, WorkoutSet } from '../src/domain/types';
import { prepareAudio } from '../src/sound';
import { latestWeight, nowMs, restLeft, secondsSince, today, useStore } from '../src/store';
import { colors, radius, space, type } from '../src/theme';

type SheetName = 'options' | 'overview' | 'handle' | 'numbers' | 'setup' | 'move' | 'bar' | 'tips';

// One-sided exercises: kg and reps are the left side's; repsR / kgR the right side's when they differ
// (kgR set means each side has its own weight, and `side` is the one the weight control is setting).
// A drop or rest-pause chain in progress: technique, which mini-set is next (step of count), the drop
// in percent or the pause in seconds; workKg keeps the working weight to come back to.
// A timed set: `seconds` to go for (on a logged set being changed, the seconds done), and when its timer was started (epoch ms, kept so a closed app resumes it).
// rirUnknown: effort deliberately left unrated ("?"), logged as unknown, never as the plan's RIR.
interface Draft { kg: number; reps: number; rir: number | null; warmup: boolean; implements: 1 | 2; workKg?: number; repsR?: number; kgR?: number; side?: 'l' | 'r'; attachment?: string; technique?: StepKind; step?: number; count?: number; pct?: number; pause?: number; chainOf?: number; rirUnknown?: boolean; seconds?: number; holdFrom?: number; addRest?: number; auto?: boolean }

/** An error on the workout screen shows what happened, with Try again and Close; the workout is kept. */
export { ErrorScreen as ErrorBoundary } from '../src/components/ErrorScreen';

// Rest after a warm-up set: shorter between warm-ups, a little longer before the first working set.
// App defaults; studies on warm-ups set the loads, not these rests.
/** What is put on the body, or taken off it, with its sign; neither is the body weight alone. */
const bodyLoad = (kg: number, unit: Unit, band: boolean) => (kg > 0 ? `+${formatWeight(kg, unit)}` : kg < 0 ? `−${formatWeight(-kg, unit)}` : band ? 'Band' : 'BW');
const WARM_REST = 60;
const LAST_WARM_REST = 90;

/** The workout screen while a workout is open; back to where it was opened from once it is not. */
export default function Workout() {
  const router = useRouter();
  const open = useStore((s) => s.sessions.some((x) => x.id === s.activeSession));
  useEffect(() => {
    if (!open) leave(router);
  }, [open]);
  return <Tuck onAway={() => leave(router)}>{open ? <WorkoutScreen /> : <View style={{ flex: 1, backgroundColor: colors.black }} />}</Tuck>;
}

function WorkoutScreen() {
  useScreenOn('workout');
  const away = useAway();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const s = useStore();
  // Shown only while the workout is open (Workout above).
  const session = s.sessions.find((x) => x.id === s.activeSession)!;
  const history = useMemo(() => s.sessions.filter((x) => x.finishedAt), [s.sessions]);
  // The exercise open: where the workout was left (the session keeps it), else the next one to do.
  const [index, setIndex] = useState(() => {
    const x = useStore.getState().sessions.find((y) => y.id === useStore.getState().activeSession);
    return Math.max(0, x ? currentExercise(x)?.index ?? 0 : 0);
  });
  // The rest whose proverb was sent away, and the exercise about to be opened, a moment after the last set of this one.
  const [quiet, setQuiet] = useState(-1), [moving, setMoving] = useState<number | null>(null);
  useEffect(() => {
    if (moving === null) return;
    const t = setTimeout(() => { setIndex(moving); setMoving(null); }, 350);
    return () => clearTimeout(t);
  }, [moving]);
  // Pain was told: he stops everything else. The exercise he was asked about, and the weights already talked over.
  const [hurts, setHurts] = useState(false);
  const [asked, setAsked] = useState<string | null>(null);
  const [settled, setSettled] = useState<string[]>([]);
  // A logged set being changed: its numbers are kept here, apart from the next set's, so leaving it changes nothing.
  const [edit, setEdit] = useState<{ id: string; key: string; draft: Draft } | null>(null);
  const [sheet, setSheet] = useState<SheetName | null>(null);
  const [pad, setPad] = useState<string | null>(null);
  const [turned, setTurned] = useState(false);
  const [pulse, setPulse] = useState(0);
  // The rest put aside to see the workout under it; the next rest opens again.
  const [folded, setFolded] = useState(false);
  const resting = s.rest.endsAt !== null || s.rest.paused !== null;
  const [rested, setRested] = useState(resting);
  if (rested !== resting) { setRested(resting); if (resting) setFolded(false); }
  // A coach rule's suggestion after a set (plan v2 rules): taken or dismissed, never applied by itself.
  const [advice2, setAdvice2] = useState<(Suggestion & { exerciseId: string; source?: 'plan' | 'app' }) | null>(null);
  // One log per tap: a second tap within a moment (or a double tap) is ignored.
  const lastLog = useRef<ReturnType<typeof setTimeout>>(undefined);
  /** The rest is over the whole workout. */
  const covered = useRef(false);
  // The set whose timer was just stopped, until its seconds are saved; `of`: its exercise.
  const [held, setHeld] = useState<(Held & { of: string }) | null>(null);
  const [, tick] = useState(0);
  const tileX = useRef(0);
  const { width: screenW, height: screenH } = useWindowDimensions();
  const short = screenH - insets.top - insets.bottom < 700;

  useEffect(() => {
    prepareAudio();
    // Under the rest nothing of it is seen: it is drawn again when the rest is put aside or over.
    const id = setInterval(() => { if (!covered.current) tick((n) => n + 1); }, 1000);
    return () => clearInterval(id);
  }, []);
  // The session keeps which exercise is open: the Lock Screen and the dock show it, a reopened workout starts on it.
  const openEntry = session.plan[Math.min(index, session.plan.length - 1)];
  const openKey = openEntry ? keyOf(openEntry) : undefined;
  useEffect(() => {
    const x = useStore.getState().sessions.find((y) => y.id === session.id);
    if (x && openKey && x.current !== openKey) s.patchSession(x.id, { current: openKey });
  }, [openKey, session.id]);

  const plan = session.plan;
  const idx = Math.min(index, plan.length - 1);
  const p = plan[idx];
  // This entry's key (an exercise can be in the workout more than once) and its place among them.
  const key = p ? keyOf(p) : '';
  const place = p ? ordinal(plan, idx) : 0;
  const repeated = p ? plan.filter((x) => x.exerciseId === p.exerciseId).length > 1 : false;
  const ex = p ? exercise(p.exerciseId) : undefined;
  const kind = loadKind(ex);
  const help = p ? helps(p.exerciseId) : false, band = p ? withBand(p.exerciseId) : false;
  const oneSide = eachSide(ex);
  const unit = s.profile.unit;
  // Bodyweight exercises count the share of body weight they move (see domain/bodyweight.ts).
  const share = bodyShare(ex);
  const weighed = latestWeight(s);
  const bodyNow = share && weighed ? Math.round(share.share * weighed * 10) / 10 : 0;
  // A set's weight as shown; a bodyweight set with nothing to count says what it is instead of 0.
  const kgText = (kg: number) => (kind === 'bodyweight' && kg <= 0 ? bodyLoad(kg, unit, band) : formatWeight(kg, unit));
  // A logged set's weight: "12", or "12|14" when the two sides had their own weights.
  const weightText = (x: WorkoutSet) => (x.sides && x.sides.l.kg !== x.sides.r.kg ? `${kgText(x.sides.l.kg + (x.bodyKg ?? 0))}|${kgText(x.sides.r.kg + (x.bodyKg ?? 0))}` : kgText(setKg(x)));
  const done = useMemo(() => (session.plan[idx] ? setsOf(session, idx) : []), [session, idx]);
  const editing = edit && edit.key === key && done.some((x) => x.id === edit.id) ? edit.id : null;
  const doneWork = straight(done);
  // The next working set's own target (plan v2 writes each set out; otherwise the exercise's one target).
  const tgt = p ? targetAt(p, Math.min(doneWork.length, Math.max(0, p.sets - 1))) : null;
  // The machine or equipment profile this exercise uses: its weights, and only sets on it are compared.
  const { use, profile } = p ? profileOf(p.exerciseId, s.profileUse, s.equipmentProfiles) : { use: undefined, profile: undefined };
  // The bar it is done with: a 9 kg Smith bar, a fixed barbell for curls, or as set by hand.
  const bar = useMemo(() => barOf(ex, s.bars, unit), [ex, s.bars, unit]);
  const last = useMemo(() => (p ? previousInstance(history, p, place, session.id, (x) => comparable(x, profile ? use : undefined)) : null), [history, p, place, session.id, profile, use]);
  const prev = straight(last?.sets ?? []);
  // Last sessions' rule: only before today's first working set; after it, the live suggestion speaks.
  // The equipment's step at a weight, in kg (the profile's weights, else plates and dumbbell steps), and a weight snapped to it.

  // Start weight, its reason and the warm-up ramp: the one path (calc.startFor) with this instance's own
  // history on the same equipment, stepping and snapping as the equipment allows.
  const start = useMemo(() => (p ? startFor(history, p, { kind, unit, use, profile, place, bar, today: done.map((x) => x.loadKg), help }) : null), [history, p, help, kind, unit, use, profile, place, bar, done]);
  const stepAt = start?.step ?? (() => 0);
  const snap = start?.snap ?? ((kg: number) => kg);
  const advice = start && !doneWork.length ? start.advice : null;
  const planned = start?.planned ?? null;
  const warmLogged = done.filter((x) => x.warmup).length;

  // Where the numbers start: this session's last set (the weight carries forward), else the same
  // set from last time, else the coach's suggestion, else the program, else a sensible default.
  const prevAt = (i: number) => prev[i] ?? prev[prev.length - 1];
  const fallbackKg = () => {
    if (!p) return 0;
    // A set planned as a share of an earlier one (back-off), or at a fixed weight: as planned.
    const own = plannedLoad(p, Math.min(doneWork.length, p.sets - 1), doneWork, null);
    if (own.kg !== null && (p.setPlan?.[doneWork.length]?.load.mode ?? 'auto') !== 'auto') return snap(own.kg);
    const before = doneWork[doneWork.length - 1];
    if (before) return before.loadKg;
    if (planned?.workKg) return planned.workKg;
    if (advice?.kind === 'increase' && advice.nextKg) return advice.nextKg;
    if (prevAt(0)) return prevAt(0).loadKg;
    if (p.loadKg !== null) return help ? -Math.abs(p.loadKg) : p.loadKg;
    return kind === 'barbell' ? 20 : kind === 'bodyweight' ? 0 : kind === 'kettlebell' ? 12 : 10;
  };
  const drafts = session.drafts ?? {};
  const baseKg = fallbackKg();
  const firstWarm = planned && !doneWork.length && !warmLogged ? planned.warmups[0] : undefined;
  const computedDraft: Draft = {
    kg: firstWarm ? snap(scaled(baseKg, firstWarm.share)) : baseKg,
    reps: firstWarm ? firstWarm.reps : prevAt(doneWork.length)?.reps ?? doneWork[doneWork.length - 1]?.reps ?? tgt?.maxReps ?? p?.maxReps ?? 10,
    // Warm-ups start at "5+" in reserve; rated lower, they feed the suggestion for the working sets.
    // Effort is entered, never copied from the plan (a planned RIR logged as actual would mislead the
    // suggestions); warm-ups start at "5+".
    rir: firstWarm ? 5 : null,
    warmup: !!firstWarm,
    implements: doneWork[doneWork.length - 1]?.implements ?? prevAt(0)?.implements ?? defaultImplements(ex),
    ...(firstWarm ? { workKg: baseKg } : {}),
    // A timed hold starts from last time's seconds, else the bottom of the plan's range.
    ...(tgt?.hold ? { seconds: prevAt(doneWork.length)?.seconds ?? tgt.hold.minSeconds } : {}),
  };
  // What the screen shows: the numbers you set, else the computed ones above. Computed numbers are also
  // saved, marked automatic, so the Lock Screen and the dock show them; while automatic they follow the
  // plan, a swap or a machine change, and the first number you change makes them yours.
  const savedDraft = p ? drafts[key] : undefined;
  const draft: Draft = savedDraft && !savedDraft.auto ? savedDraft : computedDraft;
  // What the wheels belong to: a set logged, skipped or opened for a change is another one, and they let go.
  const of = [key, done.length, editing ?? '', draft.warmup, draft.technique ?? '', draft.step ?? ''].join('|');
  // What is on screen: the logged set being changed, else the next one.
  const shown: Draft = editing ? edit!.draft : draft;
  const holding = editing ? shown.seconds !== undefined : !!tgt?.hold && !draft.warmup && !draft.technique;
  // Its timer: started, it runs to the target and on until it is stopped; forgotten on, not into the record for ever.
  const longest = mostHeld(tgt?.hold), goFor = shown.seconds ?? tgt?.hold?.minSeconds ?? 0;
  const running = holding && !editing && !!shown.holdFrom;
  const clock = useHoldClock(running ? shown.holdFrom : undefined, goFor, longest);
  const ran = running ? ranFor(shown.holdFrom!, nowMs(), longest) : 0;
  // The working weight, also while a warm-up is being entered; the warm-ups ramp up to it.
  // Cable pulldowns and rows: the bar or handle, as last used for this exercise unless changed.
  const attach = takesAttachment(ex)
    ? shown.attachment ?? [...[...done].reverse(), ...[...prev].reverse()].find((x) => x.attachment)?.attachment ?? p?.attachment ?? defaultAttachment(ex)
    : undefined;
  const workingKg = draft.warmup ? draft.workKg ?? baseKg : draft.kg;
  const ramp = (planned?.warmups ?? []).map((w) => ({ ...w, kg: snap(scaled(workingKg, w.share)) }));
  const workReps = prevAt(doneWork.length)?.reps ?? doneWork[doneWork.length - 1]?.reps ?? p?.maxReps ?? 10;
  // The one suggestion: the working weight for the next set's reps at the program's RIR, live from the
  // latest set rated with an RIR (this session's, warm-ups included, else last time's); see liveAim.
  // During the warm-ups it updates the working weight they ramp to.
  const rirNext = tgt?.rir ?? p?.rir ?? 2;
  const aim = (() => {
    if (!p || kind === 'bodyweight' || holding || editing) return null;
    const reps = draft.warmup ? workReps : draft.reps;
    // Loads compare only with the same attachment (sets logged before attachments were kept count too).
    const same = (x: WorkoutSet) => !attach || !x.attachment || x.attachment === attach;
    // Today's rated sets only (drops and rest-pause mini-sets left out): before them the start weight
    // speaks. One set moves the weight at most one step, as RIR calls are about a rep off.
    // At the next set's own RIR: a plan can ask set 1 for RIR 2 and set 2 for RIR 1.
    const a = liveAim(done.filter((x) => same(x) && !x.technique), [], reps, rirNext);
    if (!a) return null;
    const st = stepAt(workingKg || a.kg);
    const kg = Math.min(workingKg + st, Math.max(workingKg - st, snap(a.kg)));
    // A warm-up rated 5+ only shows the weight is at least that easy: it never lowers the plan.
    if (a.floor && kg <= workingKg) return null;
    // An exercise that goes up in reps (a lighter workout too) keeps its weight as the ceiling.
    if ((p.progression === 'reps' || p.progression === 'fixed') && kg > workingKg) return null;
    return { ...a, kg, reps };
  })();
  const setDraft = (patch: Partial<Draft>) => {
    if (!p) return;
    // Onto what is saved by now, not what was drawn: two wheels stopped at once each keep their number.
    const drafts = useStore.getState().sessions.find((x) => x.id === session.id)?.drafts;
    const latest = drafts?.[key] as (Draft & { auto?: boolean }) | undefined;
    s.patchSession(session.id, { drafts: { ...drafts, [key]: { ...(latest && !latest.auto ? latest : draft), ...patch, auto: undefined } } });
  };
  /** The weight of this set is talked over: he said it once, or you chose your own. */
  const spot = `${key}|${done.length}`;
  /** A weight you kept once is not brought up again in this exercise. */
  const refused = (to: number) => `${key}>${to}`;
  const settle = (what = spot) => setSettled((x) => (x.includes(what) ? x : [...x, what]));
  // A number of the set on screen: the next one's, or the logged one's being changed.
  const change = (patch: Partial<Draft>) => {
    if (!editing) { if ('kg' in patch || 'kgR' in patch) settle(); return setDraft(patch); }
    setEdit((e) => e && { ...e, draft: { ...e.draft, ...patch } });
  };
  // The computed numbers saved as automatic (see draft above): the Lock Screen and the dock read the saved
  // ones, and before this a warm-up showed there without its weight.
  const autoText = p && (!savedDraft || savedDraft.auto) ? JSON.stringify({ ...computedDraft, auto: true }) : null;
  useEffect(() => {
    if (!autoText) return;
    const now = useStore.getState().sessions.find((x) => x.id === session.id);
    if (!now || JSON.stringify(now.drafts?.[key]) === autoText) return;
    s.patchSession(session.id, { drafts: { ...now.drafts, [key]: JSON.parse(autoText) } });
  }, [autoText, key]);
  // Left and right as entered (one-sided exercises); the set keeps both, its load and reps the weaker side's.
  const split = shown.kgR !== undefined;
  const left = { kg: shown.kg, reps: shown.reps };
  const right = { kg: shown.kgR ?? shown.kg, reps: shown.repsR ?? shown.reps };
  const entered = oneSide ? fromSides(left, right) : { loadKg: shown.kg, reps: shown.reps };
  const settingRight = split && shown.side === 'r';

  const elapsed = session.startedAt ? secondsSince(Date.parse(session.startedAt)) : 0;
  // Progress by time: time spent against time spent plus the time the rest of the plan should take.
  const toGo = sessionLeft(plan, session.sets);
  const timeShare = elapsed + toGo > 0 ? elapsed / (elapsed + toGo) : 0;

  // The steps chained to a working set, and the one a chain in progress is at (a chain started by hand
  // uses the same drop or pause on every step).
  const stepsOf = (d: Draft) => (d.chainOf !== undefined && p ? chainAt(p, d.chainOf) : []);
  const stepAtNow = (d: Draft) => stepsOf(d)[(d.step ?? 1) - 1];
  // A step's weight from the step before it (drops lighter, rounded to the equipment; null when there
  // is nothing lighter); rest-pause, myo-reps, clusters and partials keep it.
  const dropFrom = (kg: number, pct: number) => stepWeight(kg, { kind: 'drop', loadPercent: pct }, snap, stepAt(kg));
  const weightFor = (kg: number, e: ReturnType<typeof chainAt>[number]) => stepWeight(kg, e, snap, stepAt(kg)) ?? kg;
  // A step's starting reps: a cluster bout its planned reps; a mini-set a third of the set; a drop or a
  // variation as many as the set.
  const repsFor = (e: ReturnType<typeof chainAt>[number], fromReps: number) => (e.kind === 'cluster' ? e.maxReps
    : e.kind === 'restPause' || e.kind === 'myoRep' ? Math.min(e.maxReps, Math.max(3, Math.round(fromReps / 3)))
    : e.kind === 'partials' ? Math.min(e.maxReps, 5) : Math.min(e.maxReps, fromReps));
  const chainStart = (steps: ReturnType<typeof chainAt>, from: { kg: number; reps: number }, of: number) => {
    const first = steps[0];
    if (first.restBeforeSeconds > 0) s.startRest(first.restBeforeSeconds, p!.exerciseId, session.id, true); else s.stopRest();
    return {
      technique: first.kind, step: 1, count: steps.length, chainOf: of, workKg: from.kg, rir: null, rirUnknown: undefined,
      pct: 100 - (first.loadPercent ?? 80), pause: first.restBeforeSeconds,
      kg: weightFor(from.kg, first),
      reps: repsFor(first, from.reps),
    } satisfies Partial<Draft>;
  };
  // Ends a chain (all steps done, skipped or ended): back to the working weight, then the normal rest.
  const endChain = (d: Draft, ended = false) => {
    const of = d.chainOf ?? doneWork.length - 1;
    if (ended && d.chainOf !== undefined) {
      const rest = stepsOf(d).slice((d.step ?? 1) - 1);
      const cur = useStore.getState().sessions.find((x) => x.id === session.id)?.skipped ?? [];
      if (rest.length) s.patchSession(session.id, { skipped: [...cur, ...rest.map((x) => ({ id: x.id, at: new Date().toISOString(), reason: 'chain ended' }))] });
    }
    // The next set's weight: as planned when it has one (a back-off from the set just done), else back to the working weight.
    const nextKg = of + 1 < p!.sets && targetAt(p!, of + 1).load.mode !== 'auto' ? plannedLoad(p!, of + 1, straight(setsOf(useStore.getState().sessions.find((x) => x.id === session.id)!, idx)), null).kg : null;
    setDraft({ technique: undefined, step: undefined, count: undefined, pct: undefined, pause: undefined, chainOf: undefined, kg: nextKg !== null ? snap(nextKg) : d.workKg ?? baseKg, workKg: undefined, reps: prev[of + 1]?.reps ?? targetAt(p!, Math.min(of + 1, p!.sets - 1)).maxReps, rir: null, rirUnknown: undefined });
    afterSet(of);
  };
  // Skips the chain's current step on purpose (kept with the session), then the next step or the rest.
  const skipStep = () => {
    if (!p || !draft.technique) return;
    const ext = stepAtNow(draft);
    if (ext) s.patchSession(session.id, { skipped: [...(session.skipped ?? []), { id: ext.id, at: new Date().toISOString(), reason: 'skipped' }] });
    nextStep(draft, draft.kg);
  };
  const nextStep = (d: Draft, lastKg: number) => {
    const step = (d.step ?? 1) + 1;
    if (step > (d.count ?? 1)) return endChain(d);
    const ext = stepsOf(d)[step - 1];
    const kindOf = ext?.kind ?? d.technique!;
    const pct = ext ? 100 - (ext.loadPercent ?? 80) : d.pct ?? 20;
    const pause = ext?.restBeforeSeconds ?? (kindOf === 'drop' ? 0 : d.pause ?? 15);
    if (pause > 0) s.startRest(pause, p!.exerciseId, session.id, true); else s.stopRest();
    // A series step keeps the reps just done (a cluster its planned bout); a new kind of step starts from its own target.
    const reps = ext ? (ext.kind === d.technique && ext.kind !== 'cluster' ? Math.min(ext.maxReps, d.reps) : repsFor(ext, d.reps)) : d.reps;
    setDraft({ step, technique: kindOf, pct, pause, kg: ext ? weightFor(lastKg, ext) : kindOf === 'drop' ? dropFrom(lastKg, 100 - pct) ?? lastKg : lastKg, rir: null, rirUnknown: undefined, reps });
  };

  // The rest after the warm-up now: as the plan writes it, else the app's own. Never the working sets', in a superset either.
  const warmRest = p?.warmups?.[warmLogged]?.rest ?? (ramp[warmLogged + 1] ? WARM_REST : LAST_WARM_REST);
  /** A double tap counts once: it logs one set, and starts a timer without stopping it. */
  const once = () => {
    clearTimeout(lastLog.current);
    lastLog.current = setTimeout(() => { lastLog.current = undefined; }, 700);
  };
  // "Skip rest" stands where the set is logged: a second tap on it, or one as the rest runs out, is not for the set.
  useLayoutEffect(() => {
    if (covered.current && !resting) once();
    covered.current = resting && !folded && !editing;
  }, [resting, folded, editing]);
  const complete = () => {
    if (!p) return;
    if (lastLog.current) return;
    once();
    // A timed set is its seconds: those its timer ran, else those it was set to.
    const held = holding ? (running ? ranFor(shown.holdFrom!, nowMs(), longest) : goFor) : undefined;
    const effort = { rir: shown.rir, ...(shown.rir === null && shown.rirUnknown ? { rirUnknown: true as const } : {}) };
    if (editing) {
      s.updateSet(session.id, editing, { ...entered, ...(attach ? { attachment: attach } : {}), ...effort, ...(shown.rir !== null || !shown.rirUnknown ? { rirUnknown: undefined } : {}), warmup: shown.warmup, implements: shown.implements, ...(held !== undefined ? { seconds: held, reps: 0 } : {}) });
      setEdit(null);
      return;
    }
    // What the plan asked of this set, kept with it whatever the plan becomes.
    const ext = draft.technique ? stepAtNow(draft) : undefined;
    const target = draft.warmup ? undefined : draft.technique
      ? { kind: 'extension' as const, minReps: 1, maxReps: ext?.maxReps ?? 30, rir: ext?.rir ?? 0, ...(ext ? { extensionId: ext.id } : {}), ...(ext?.variant ? { variant: ext.variant } : {}) }
      : tgt ? { setId: tgt.id, kind: tgt.kind, minReps: tgt.minReps, maxReps: tgt.maxReps, rir: tgt.rir, kg: plannedLoad(p, doneWork.length, doneWork, null).kg, ...(tgt.tempo ? { tempo: tgt.tempo } : {}), ...(tgt.hold ? { holdSeconds: [tgt.hold.minSeconds, tgt.hold.maxSeconds] as [number, number] } : {}), ...(tgt.rom ? { rom: tgt.rom } : {}) } : undefined;
    const logged = s.logSet(session.id, {
      exerciseId: p.exerciseId, ...(p.occurrence ? { instanceId: p.occurrence } : {}), ...entered, ...(held !== undefined ? { reps: 0, seconds: held } : {}),
      ...(attach ? { attachment: attach } : {}), ...effort, warmup: draft.warmup, implements: kind === 'dumbbell' || kind === 'kettlebell' ? draft.implements : undefined,
      ...(draft.technique ? { technique: draft.technique } : {}), ...(ext?.variant ? { variant: ext.variant } : {}), ...(target ? { target } : {}), ...(profile ? { profileId: profile.id } : {}),
    });
    // Its seconds are shown at once, to be changed or thrown away; the rest runs meanwhile.
    if (held !== undefined && card) setHeld({ id: logged.id, chip: card.name, name: ex!.name, seconds: held, target: goFor, rated: holdRated(p), of: key });
    thud();
    setFolded(false);
    setPulse((n) => n + 1);
    // Inside a chain: the next step straight away, or back to the plan after the last. A myo-rep series
    // ends when a mini-set falls under the plan's floor (the steps left are kept as skipped, with why).
    if (draft.technique) {
      if (ext && stopsAfter(ext, entered.reps)) {
        const rest = stepsOf(draft).slice(draft.step ?? 1).filter((x) => x.series?.id === ext.series?.id);
        if (rest.length) s.patchSession(session.id, { skipped: [...(useStore.getState().sessions.find((x) => x.id === session.id)?.skipped ?? []), ...rest.map((x) => ({ id: x.id, at: new Date().toISOString(), reason: `reps under ${ext.stopBelowReps}` }))] });
        const after = stepsOf(draft).slice(draft.step ?? 1).filter((x) => x.series?.id !== ext.series?.id);
        if (!after.length) return endChain(draft);
        return nextStep({ ...draft, step: (draft.count ?? 1) - after.length }, draft.kg);
      }
      return nextStep(draft, draft.kg);
    }
    if (draft.warmup) {
      const nextWarm = ramp[warmLogged + 1];
      if (s.timer.autoStart) s.startRest(warmRest, p.exerciseId, session.id);
      setDraft(nextWarm
        ? { kg: nextWarm.kg, reps: nextWarm.reps, rir: 5, rirUnknown: undefined, repsR: undefined, kgR: undefined, side: undefined }
        : { warmup: false, kg: draft.workKg ?? baseKg, reps: workReps, rir: null, rirUnknown: undefined, workKg: undefined, repsR: undefined, kgR: undefined, side: undefined });
      // In a superset, giant set or circuit the warm-ups alternate like the sets: the next member with a
      // warm-up left, then back to the first member with a working set left.
      if (p.superset) {
        const after = useStore.getState().sessions.find((x) => x.id === session.id)!;
        const members = plan.map((x, i) => ({ x, i })).filter(({ x }) => x.superset === p.superset);
        const order = [...members.filter(({ i }) => i > idx), ...members.filter(({ i }) => i <= idx)];
        const to = order.find(({ i }) => warmupAhead(after, i, history)) ?? members.find(({ x, i }) => straight(setsOf(after, i)).length < x.sets);
        if (to && to.i !== idx) setIndex(to.i);
      }
      return;
    }
    const index0 = doneWork.length; // this set's number, from 0
    // Coach rules from the plan: a suggestion to take or leave, never applied by itself.
    const fired = new Set((session.adjustments ?? []).map((x) => `${x.rule}:${x.exerciseId}`));
    const due = session.rules?.length && tgt ? suggest(session.rules, metricsOf({ reps: entered.reps, rir: draft.rir }, tgt), { exerciseId: p.exerciseId, occurrence: p.occurrence }, fired)[0] : undefined;
    // A skip with nothing optional left to skip is not worth asking about.
    const optionalLeft = Array.from({ length: Math.max(0, p.sets - index0) }, (_, k) => chainAt(p, index0 + k)).flat().filter((x) => x.optional);
    if (due && !(due.action === 'skipOptionalExtensions' && !optionalLeft.length)) setAdvice2({ ...due, exerciseId: p.exerciseId, source: 'plan' });
    else {
      // The app's own suggestion, only for a repeated deviation (rules.appSuggestion).
      const own = appSuggestion(doneWork[doneWork.length - 1], { rir: draft.rir }, tgt, p.exerciseId, fired);
      if (own) setAdvice2(own);
    }
    // Drop and rest-pause steps chained to this set start right away (optional ones skipped when a
    // coach suggestion to skip them was taken).
    const skipOptional = (session.skipped ?? []).some((x) => x.id === `optional-extensions:${p.exerciseId}` || x.id === `optional-extensions:${key}`);
    const steps = chainAt(p, index0).filter((x) => !(skipOptional && x.optional));
    if (steps.length) return setDraft(chainStart(steps, { kg: draft.kg, reps: entered.reps }, index0));
    // The next set: its planned weight when it has one (a back-off from what was just lifted), else the
    // same weight; reps from what that set did last time, else its target.
    const nextT = index0 + 1 < p.sets ? targetAt(p, index0 + 1) : null;
    const nextKg = nextT && nextT.load.mode !== 'auto' ? plannedLoad(p, index0 + 1, [...doneWork, { ...doneWork[0], loadKg: entered.loadKg }], null).kg : null;
    setDraft({ reps: prev[index0 + 1]?.reps ?? (nextT && p.setPlan ? nextT.maxReps : draft.reps), repsR: undefined, rir: null, rirUnknown: undefined, holdFrom: undefined, ...(nextT?.hold ? { seconds: prev[index0 + 1]?.seconds ?? (nextT.hold.minSeconds === tgt?.hold?.minSeconds ? goFor : nextT.hold.minSeconds) } : {}), ...(nextKg !== null ? { kg: snap(nextKg) } : {}) });
    afterSet(index0);
  };

  // A drop set or rest-pause started by hand after the set just logged: as the plan's technique says
  // when there is one, else 20% lighter twice, or three mini-sets after 15 s.
  const startDrop = (kindOf: 'drop' | 'restPause') => {
    if (!p) return;
    const from = doneWork[doneWork.length - 1];
    if (!from) return;
    const t = p.technique?.kind === kindOf ? p.technique : undefined;
    s.stopRest();
    if (kindOf === 'restPause') s.startRest(t?.restSeconds ?? 15, p.exerciseId, session.id, true);
    const pct = t?.dropPercent ?? 20;
    setDraft({ technique: kindOf, step: 1, count: t?.count ?? (kindOf === 'drop' ? 2 : 3), pct, pause: t?.restSeconds ?? 15, workKg: from.loadKg, chainOf: undefined,
      kg: kindOf === 'drop' ? dropFrom(from.loadKg, 100 - pct) ?? from.loadKg : from.loadKg, reps: kindOf === 'drop' ? from.reps : Math.max(3, Math.round(from.reps / 3)), rir: null, warmup: false });
  };

  // After a working set (or the end of its chain): rest, then groups and the next exercise. In a group
  // (superset, giant set, circuit) the next member follows after its short transition; the round's
  // rest comes after the last member.
  const afterSet = (setNo = doneWork.length) => {
    if (!p) return;
    const after = useStore.getState().sessions.find((x) => x.id === session.id)!;
    const left = (i: number) => plan[i].sets - straight(setsOf(after, i)).length;
    // Extra rest taken from a suggestion during a chain is added here, to the normal rest, never to a pause.
    const extra = useStore.getState().sessions.find((x) => x.id === session.id)?.drafts?.[key]?.addRest ?? 0;
    if (extra) setDraft({ addRest: undefined });
    const rest = targetAt(p, Math.min(setNo, p.sets - 1)).restSeconds + extra;
    const group = p.superset ? after.groups?.find((g) => g.id === p.superset) : undefined;
    if (p.superset) {
      const members = plan.map((x, i) => ({ x, i })).filter(({ x, i }) => x.superset === p.superset && left(i) > 0);
      const nextIn = members.find(({ i }) => i > index) ?? members[0];
      if (nextIn && nextIn.i !== index) {
        setIndex(nextIn.i);
        if (nextIn.i > index) {
          if (group?.transitionSeconds && s.timer.autoStart) s.startRest(group.transitionSeconds, plan[nextIn.i].exerciseId, session.id);
          return;
        }
      }
    }
    // Nothing left anywhere in the workout: no rest to count down.
    const anyLeft = plan.some((_, i) => left(i) > 0);
    if (s.timer.autoStart && left(index) >= 0 && anyLeft) s.startRest(group ? roundRest(group, p, setNo) + extra : rest, p.exerciseId, session.id);
    if (left(index) <= 0) {
      const nextIdx = plan.findIndex((_, i) => i > index && left(i) > 0);
      if (nextIdx >= 0) setMoving(nextIdx);
    }
  };

  // Takes or leaves a coach suggestion; the answer is kept with the session either way.
  const answer = (a: Suggestion & { exerciseId: string; source?: 'plan' | 'app' }, accepted: boolean) => {
    setAdvice2(null);
    const now = new Date().toISOString();
    s.patchSession(session.id, {
      adjustments: [...(session.adjustments ?? []), { at: now, rule: a.rule, exerciseId: a.exerciseId, text: a.text, accepted }],
      ...(accepted && a.action === 'skipOptionalExtensions' ? { skipped: [...(session.skipped ?? []), { id: `optional-extensions:${a.exerciseId}`, at: now, reason: `rule ${a.rule}` }] } : {}),
    });
    if (!accepted) return;
    if (a.action === 'addRestSeconds' && a.amount) {
      // During a drop or rest-pause chain the timer is the chain's own pause: the extra goes on the normal rest after it.
      if (draft.technique) setDraft({ addRest: (draft.addRest ?? 0) + a.amount });
      else s.startRest(Math.max(5, Math.round(restLeft() + a.amount)), a.exerciseId, session.id, true);
    }
    if (a.action === 'changeLoadPercent' && a.amount && p) setDraft({ kg: snap(draft.kg * (1 + a.amount / 100)) });
  };
  // The side to start with: as the plan says, or the weaker side last time (fewer reps), else left.
  const startSide = (() => {
    const u = p?.unilateral;
    if (!u) return null;
    if (u.startSide !== 'weaker') return u.startSide;
    const sd = prev.find((x) => x.sides)?.sides;
    return sd && sd.r.reps < sd.l.reps ? 'right' : 'left';
  })();
  // The set's timer: started, the rest is over; stopped, the set is logged with its seconds and the next rest begins.
  const startHold = () => { once(); s.stopRest(); setHeld(null); setDraft({ holdFrom: nowMs() }); };
  const saveHeld = (seconds: number, effort: Effort) => {
    if (held) s.updateSet(session.id, held.id, { seconds, rir: effort.rir, rirUnknown: effort.rir === null && effort.rirUnknown ? true : undefined });
    setHeld(null);
  };
  /** The set just timed is thrown away, and its exercise is ready to start again, to the same target. */
  const againHeld = () => {
    if (!held) return;
    s.deleteSet(session.id, held.id);
    s.stopRest();
    const at = plan.findIndex((x) => keyOf(x) === held.of), kept = useStore.getState().sessions.find((x) => x.id === session.id)?.drafts;
    if (kept?.[held.of]) s.patchSession(session.id, { drafts: { ...kept, [held.of]: { ...kept[held.of], seconds: held.target, holdFrom: undefined } } });
    if (at >= 0) setIndex(at);
    setAdvice2(null);
    setHeld(null);
  };

  /** Opens a logged set to change it: its own numbers on the wheels, the next set's kept as they are. */
  const editSet = (set: WorkoutSet, of = key) => {
    setMoving(null);
    stopWheels();
    const sd = set.sides;
    const base = { rir: set.rir, rirUnknown: set.rirUnknown, warmup: set.warmup, implements: set.implements ?? 1, attachment: set.attachment };
    setTurned(false);
    setEdit({ id: set.id, key: of, draft: sd
      ? { ...base, kg: sd.l.kg, reps: sd.l.reps, repsR: sd.r.reps, kgR: sd.r.kg !== sd.l.kg ? sd.r.kg : undefined }
      : { ...base, kg: set.loadKg, reps: set.reps, ...(set.seconds !== undefined ? { seconds: set.seconds } : {}) } });
  };


  // ---- the cards ----
  const skipped = new Set((session.skipped ?? []).map((x) => x.id));
  const cards = p ? deckOf(p, done, draft, { ramp, workKg: workingKg, snap, stepAt, skipped }) : [];
  const now = cards.find((c) => c.state === 'now');
  const card = editing ? cards.find((c) => c.set?.id === editing) : now;
  const paired = kind === 'dumbbell' || kind === 'kettlebell';
  const tintOf = (c: Card) => (c.kind === 'set' ? (c.target?.kind === 'topSet' ? colors.lime : colors.cyan) : colors.amber);
  const rirText = (r: number | null, unknown?: boolean) => (r === null ? (unknown ? '?' : '–') : r >= 5 ? '5+' : String(r));
  const doneText = (x: WorkoutSet, weight = `${x.implements === 2 ? '2×' : ''}${weightText(x)}`) => `${weight} × ${x.seconds !== undefined ? `${x.seconds}s` : repsText(x)}`;
  /** From the warm-ups to the working sets. A warm-up's RIR 5 stays behind: a working set's is never filled in. */
  const toWorking = (): Partial<Draft> => ({ warmup: false, kg: draft.workKg ?? draft.kg, reps: workReps, rir: null, rirUnknown: undefined, workKg: undefined });
  /** Where a tap on a warm-up or set still to do goes: into the warm-ups, or on to the working sets. */
  const goTo = (c: Card) => {
    if (draft.technique) return undefined;
    if (c.kind === 'warmup') return () => { setEdit(null); setDraft({ warmup: true, workKg: draft.warmup ? draft.workKg : draft.kg, kg: c.kg, reps: +c.ask }); };
    if (c.kind === 'set' && draft.warmup && c.at === doneWork.length) return () => { setEdit(null); setDraft(toWorking()); };
    return undefined;
  };
  const tiles: TileView[] = cards.map((c) => {
    const x = c.set, on = c === now;
    const weight = kgText(c.kg + bodyNow), unitText = weight === 'BW' || weight === 'Band' ? '' : ` ${unit}`;
    const words = c.kind === 'warmup' ? `${c.tag}, warm-up` : c.kind === 'step' ? c.name : setLine(p!, c.at, doneWork);
    const asks = c.kind === 'step' && c.step ? `${weight}${unitText}, up to ${c.step.maxReps} reps, RIR ${c.step.rir}, ${stepExtras(c.step).join(', ')}` : `${weight}${unitText}`;
    return {
      id: c.id, state: c.state, editing: !!x && x.id === editing, step: c.kind === 'step', tint: x && c.kind === 'set' ? colors.lime : tintOf(c), head: c.kind === 'set' && /^\d/.test(c.tag) ? `Set ${c.tag}` : c.tag,
      big: x ? weightText(x) : `${c.provisional ? '≈' : ''}${weight}`,
      small: x ? `${x.implements === 2 ? '2 ' : ''}× ${x.seconds !== undefined ? `${x.seconds}s` : repsText(x)}` : c.kind === 'step' && c.step?.restBeforeSeconds ? `${c.ask} · ${c.step.restBeforeSeconds}s` : c.ask ? `× ${c.ask}` : '',
      rir: x ? x.rir : c.rir,
      label: x ? `${words}, done: ${weightText(x)} ${unit} × ${x.seconds !== undefined ? `${x.seconds} seconds` : `${x.reps} reps`}, RIR ${x.rir ?? (x.rirUnknown ? 'not assessed' : 'not rated')}. Tap to change it` : `${words}: ${asks}${c.provisional ? ', provisional' : ''}${on ? ', now' : ', to do'}`,
      onPress: x ? () => (editing === x.id ? setEdit(null) : editSet(x)) : on ? (editing ? () => setEdit(null) : undefined) : goTo(c),
    };
  });

  // ---- last time's same set, over the wheels ----
  const then = card && last ? lastFor(card, last.sets) : null;
  const compare = (n: number, of: string) => (n === 0 ? '=' : `${n > 0 ? '+' : '−'}${Math.abs(n)} ${of}`);
  /** Its weight as the wheel shows it: what was carried on top for a body weight exercise. */
  const lastWeight = (x: WorkoutSet) => (kind === 'bodyweight' ? bodyLoad(x.loadKg, unit, band) : `${x.implements === 2 ? '2×' : ''}${weightText(x)}`);
  const lastText = (x: WorkoutSet) => doneText(x, lastWeight(x));
  const lastView: CardView['last'] = (() => {
    if (!last || (!then && card?.kind === 'warmup')) return undefined;
    if (!then) return { title: 'Last time', when: '', sets: [], parts: [], rir: null, rirText: '', beats: false, note: 'this set was not done' };
    const x = then.set;
    const nowReps = holding ? (running ? ran : goFor) : entered.reps;
    const vs = against({ kg: entered.loadKg, reps: nowReps }, { kg: x.loadKg, reps: x.seconds ?? x.reps });
    // Seconds against a set once counted in reps (or the other way) say nothing of each other.
    const alike = holding === (x.seconds !== undefined);
    const kgDiff = Math.round((toDisplay(entered.loadKg, unit) - toDisplay(x.loadKg, unit)) * 100) / 100;
    const reps = x.sides ?? { l: { reps: x.reps }, r: { reps: x.reps } };
    return {
      title: `Last time · ${then.name} · ${shortDate(last.date)}`, when: shortDate(last.date), rir: x.rir, rirText: rirText(x.rir, x.rirUnknown), beats: alike && vs.beats,
      // The other sets of its kind: warm-ups beside a warm-up, the working sets with their steps beside those.
      sets: last.sets.filter((y) => !!y.warmup === !!x.warmup).map((y) => ({ id: y.id, text: lastText(y), rir: y.rir, now: y.id === x.id })),
      parts: [
        { text: lastWeight(x), diff: compare(kgDiff, unit) },
        ...(oneSide && !holding ? [{ text: `${reps.l.reps} left`, diff: compare(left.reps - reps.l.reps, 'left') }, { text: `${reps.r.reps} right`, diff: compare(right.reps - reps.r.reps, 'right') }]
          : [{ text: x.seconds !== undefined ? `${x.seconds} s` : alike ? String(x.reps) : `${x.reps} reps`, diff: !alike ? '' : compare(vs.reps, x.seconds !== undefined ? 's' : Math.abs(vs.reps) === 1 ? 'rep' : 'reps') }]),
      ],
    };
  })();

  // ---- the wheels ----
  const machine = start?.machine ?? profile;
  const kgOn = settingRight ? right.kg : left.kg;
  // The weights to choose from stay the same while the set does, so nothing moves under a finger.
  const listOf = JSON.stringify([key, kind, unit, machine?.weights ?? null, bar ?? null]);
  const [list, setList] = useState<{ of: string; now: number; kg: number[] }>({ of: '', now: 0, kg: [] });
  const near = (all: number[]) => all.findIndex((x) => Math.abs(x - kgOn) < 0.02);
  // A list made for this very weight always fits, so it is never made twice in a row.
  const fits = list.of === listOf && (Object.is(list.now, kgOn) || (near(list.kg) >= 0 && (!!machine || near(list.kg) < list.kg.length - 2)));
  const choices = fits ? list.kg : weightChoices(kind, unit, { profile: machine, bar, now: kgOn, help });
  if (!fits) setList({ of: listOf, now: kgOn, kg: choices });
  const kgAt = Math.max(0, near(choices));
  const kgItems = useMemo(() => choices.map((x) => (kind === 'bodyweight' ? bodyLoad(x, unit, band) : formatWeight(x, unit))), [choices, kind, unit, band]);
  const setWeight = (kg: number): Partial<Draft> => (settingRight ? { kgR: kg } : { kg });
  const setLeft = (n: number): Partial<Draft> => (oneSide ? { reps: n, repsR: shown.repsR ?? shown.reps } : { reps: n });
  const tint = card ? tintOf(card) : colors.lime;
  const wheelH = short ? 126 : 150;
  const kgHead = help ? `help ${unit}` : kind === 'bodyweight' ? `added ${unit}` : split ? `${unit} · ${settingRight ? 'right' : 'left'}` : `${unit}${paired && shown.implements === 2 ? ' each' : ''}`;
  const rated = !holding || (!!editing && !!p && holdRated(p)), count = 2 + (oneSide && !holding ? 1 : 0) + (rated ? 1 : 0);
  // What the set asks for, on the wheel it is asked of.
  const asks = card?.target, inGoal = (n: number, lo0: number, hi0: number) => n >= lo0 && n <= hi0;
  const repsGoal = (n: number) => (asks && !asks.hold ? { goal: { text: `goal ${askOf(asks)}`, met: inGoal(n, asks.minReps, asks.maxReps) } } : {});
  const wheel = (at: number, id: string, w: Omit<WheelProps, 'tint' | 'height' | 'of' | 'onPick' | 'onHold' | 'side'>, to: (i: number) => Partial<Draft>) => (
    <Wheel key={id} {...w} side={sideOf(at, count)} tint={tint} height={wheelH} of={`${of}|${id === 'kg' ? shown.side ?? '' : ''}`} onPick={(i) => change(to(i))} onHold={() => setPad(id)} />
  );
  const secondItems = longest === LONGEST ? HOUR : SECONDS;
  const wheels = (
    <Row gap={8} style={{ paddingHorizontal: space.lg }}>
      {wheel(0, 'kg', { label: `Weight, ${kgHead}`, heading: kgHead, items: kgItems, index: kgAt, spoken: `${kgItems[kgAt]} ${unit}`, flex: 1.15, ...(split ? { onHeading: () => change({ side: settingRight ? 'l' : 'r' }) } : {}) }, (i) => setWeight(choices[i]))}
      {holding ? wheel(1, 'seconds', { ...(asks?.hold ? { goal: { text: `goal ${askOf(asks).replace(/ s$/, '')}`, met: inGoal(goFor, asks.hold.minSeconds, Math.max(asks.hold.maxSeconds, goFor)) } } : {}), label: editing ? 'Seconds done' : 'Seconds to go for', heading: editing ? 'seconds' : 'target · s', items: secondItems, index: Math.min(longest, goFor) }, (i) => ({ seconds: i }))
        : wheel(1, 'reps', { ...repsGoal(left.reps), label: oneSide ? 'Reps, left side' : 'Reps', heading: oneSide ? 'left' : 'reps', items: REPS, index: Math.min(100, left.reps) }, setLeft)}
      {oneSide && !holding && wheel(2, 'repsR', { ...repsGoal(right.reps), label: 'Reps, right side', heading: 'right', items: REPS, index: Math.min(100, right.reps) }, (i) => ({ repsR: i }))}
      {/* A timed set is rated once it is done, beside its seconds. */}
      {rated && <RirWheel side="right" {...(p && asks && effortOf(p, asks) !== null ? { goal: { text: `goal ${asks.rir}`, met: shown.rir === asks.rir } } : {})} rir={shown.rir} rirUnknown={shown.rirUnknown} tint={tint} height={wheelH} of={`${of}|`} onPick={change} onHold={() => setPad('rir')} />}
    </Row>
  );

  // ---- typing instead ----
  const lo = card?.target?.minReps ?? Math.max(1, left.reps - 2), hi = card?.target?.maxReps ?? left.reps + 2;
  const quickReps = [...new Set(Array.from({ length: 5 }, (_, i) => (hi - lo < 4 ? Math.max(1, hi - 3) + i : Math.round(lo + ((hi - lo) * i) / 4))))].map((v) => ({ value: v, text: String(v) }));
  const quickFrom = Math.max(0, Math.min(choices.length - 5, kgAt - 2));
  const h0 = tgt?.hold?.minSeconds ?? 20;
  const fields: PadField[] = [
    { key: 'kg', name: kgHead, text: kgItems[kgAt], decimals: true, on: toDisplay(kgOn, unit), quick: choices.slice(quickFrom, quickFrom + 5).map((v, i) => ({ value: toDisplay(v, unit), text: kgItems[quickFrom + i] })) },
    ...(holding ? [{ key: 'seconds', name: 'seconds', text: String(goFor), on: goFor, quick: [0, 10, 20, 30, 40].map((d) => ({ value: h0 + d, text: `${h0 + d}s` })) }]
      : [{ key: 'reps', name: oneSide ? 'left' : 'reps', text: String(left.reps), on: left.reps, quick: quickReps }, ...(oneSide ? [{ key: 'repsR', name: 'right', text: String(right.reps), on: right.reps, quick: quickReps }] : [])]),
  ];
  const typed = (k: string, v: number) => change(k === 'kg' ? setWeight((help ? -1 : 1) * typedWeight(Math.abs(v), unit) || 0) : k === 'seconds' ? { seconds: Math.min(longest, Math.round(v)) } : k === 'repsR' ? { repsR: Math.min(100, Math.round(v)) } : setLeft(Math.min(100, Math.round(v))));
  const stepBy = (k: string, d: 1 | -1) => (k === 'kg' ? change(setWeight(choices[Math.max(0, Math.min(choices.length - 1, kgAt + d))])) : typed(k, Math.max(0, k === 'seconds' ? goFor + d : (k === 'repsR' ? right.reps : left.reps) + d)));

  // ---- what Yond says, the group ----
  const current = draft.warmup ? workingKg : draft.kg;
  const takeAim = (kg: number) => setDraft(draft.warmup ? { workKg: kg } : { kg });
  const longer = holding && tgt?.hold ? nextSeconds(prev.flatMap((x) => x.seconds ?? []), tgt.hold) : null;
  /** A weight as he says it. */
  const kgSaid = (kg: number) => `${formatWeight(Math.abs(kg), unit)} ${unit}${help && kg ? ' of help' : ''}`;
  // Pain today: no weights, no praise, nothing else but the workout as you do it.
  const hurt = painIn(session).length > 0, before = prevAt(0);
  // The weight he means for this set: from a set done today, or the start last time's sets give.
  const said = (to: number, from: WorkoutSet, when: WeightAsk['when'], reps: number, now0 = current): WeightAsk => ({
    key, name: ex!.name, now: kgSaid(now0), to: kgSaid(to), up: to > now0, warmup: !!draft.warmup, from: `${kgSaid(from.loadKg)} × ${from.reps}`, left: from.rir === null ? null : rirText(from.rir), when, goal: `${reps} reps, ${rirNext} left` });
  const other: { line: Line; to: number; stay: number } | null = !now || editing || hurt || holding || draft.technique || !p ? null
    : aim ? (aim.kg === current ? null : { line: weightLine(said(aim.kg, aim.from, aim.when === 'last' ? 'last' : 'today', aim.reps)), to: aim.kg, stay: current })
    : !advice || advice.nextKg === null || !before ? null
    : advice.kind === 'confirm' && current !== advice.nextKg ? { line: bigStepLine(key, kgSaid(advice.nextKg), kgSaid(current), undefined, advice.basis), to: advice.nextKg, stay: current }
    // Already on the wheel: he says what changed since last time, and it can be put back.
    : (advice.kind === 'increase' || advice.kind === 'reduce') && current === advice.nextKg && before.loadKg !== current ? { line: weightLine(said(current, before, 'last', tgt?.minReps ?? workReps, before.loadKg)), to: current, stay: before.loadKg } : null;
  /** What he says when he is asked and has nothing to change. */
  const onAsk: Line | null = !now || editing || hurt ? null : holding ? startLine(key, 'hold', longer?.title ?? 'First time', longer?.basis ?? 'Go as long as you can keep it clean. The next time starts from what you reach.')
    : aim ? holdLine(said(aim.kg, aim.from, aim.when === 'last' ? 'last' : 'today', aim.reps)) : advice ? startLine(key, last ? advice.kind : 'start', advice.title, advice.basis) : null;
  const coach = advice2 && p && (advice2.exerciseId === p.exerciseId || advice2.exerciseId === key) ? advice2 : null;
  const coachChange = !coach || !p || !ex ? '' : coach.action === 'skipOptionalExtensions'
    ? `Skips on ${ex.name}: ${Array.from({ length: Math.max(0, p.sets - doneWork.length) }, (_, k) => chainAt(p, doneWork.length + k).filter((x) => x.optional).map((x) => `${STEP_LABEL[x.kind].one} on set ${doneWork.length + k + 1}`)).flat().filter((x, i, a) => a.indexOf(x) === i).join(', ') || 'nothing optional is left'}. Required steps stay; other exercises are not touched.`
    : coach.action === 'addRestSeconds' ? `Adds ${coach.amount} s to ${draft.technique ? 'the normal rest after this chain (never to its pause)' : 'this rest only'}.`
    : `Next set: ${formatWeight(draft.kg, unit)} → ${formatWeight(snap(draft.kg * (1 + (coach.amount ?? 0) / 100)), unit)} ${unit}, this exercise only.`;
  // A superset, giant set or circuit: its round, the short transition between its exercises and the rest after the round.
  const group = (() => {
    if (!p?.superset) return null;
    const g = session.groups?.find((x) => x.id === p.superset);
    const members = plan.map((x, i) => ({ x, i })).filter(({ x }) => x.superset === p.superset);
    if (members.length < 2) return null;
    const doneOf = (i: number) => straight(setsOf(session, i)).length;
    const rounds = g?.rounds ?? Math.max(...members.map(({ x }) => x.sets));
    const round = Math.min(rounds, Math.min(...members.map(({ i }) => doneOf(i))) + 1);
    // The rest the timer runs after the round (planV2.roundRest, as afterSet): the member that finishes
    // this round is the last one that still has a set in it.
    const finisher = [...members].reverse().find(({ x }) => x.sets >= round) ?? members[members.length - 1];
    const letter = groupLabel(plan, p.superset);
    const to = members[(members.findIndex(({ i }) => i === idx) + 1) % members.length];
    return {
      text: `${g?.type === 'giant' ? 'Giant set' : g?.type === 'circuit' ? 'Circuit' : 'Superset'} ${letter} · round ${round} of ${rounds}`,
      rests: `${g?.transitionSeconds ? `${g.transitionSeconds} s between · ` : ''}${formatClock(roundRest(g, plan[finisher.i], round - 1))} after the round`,
      label: `${members.map(({ x, i }, k) => `${letter}${k + 1}: ${exercise(x.exerciseId)?.name ?? x.exerciseId}${doneOf(i) >= round ? ', done this round' : i === idx ? ', now' : ''}`).join('; ')}. Tap for the next one`,
      onPress: () => open(to.i),
    };
  })();

  // ---- the card ----
  const setup = p ? [p.setup?.benchAngleDeg !== undefined ? `Bench ${p.setup.benchAngleDeg}°` : null, p.setup?.grip, p.setup?.equipmentProfileId, p.notes].filter((x): x is string => !!x) : [];
  const side = startSide ? `Start with your ${startSide} side` : null;
  const startWith = side && `${side}${p!.unilateral!.sideRestSeconds ? ` · ${p!.unilateral!.sideRestSeconds}s between sides` : ''}`;
  const mySetup = p ? s.setups[p.exerciseId] ?? '' : '';
  const view: CardView | null = !p || !ex || !card ? null : (() => {
    const t = card.target, drawn = drawnAs(ex.load, kind, profile?.kind);
    const chain = card.kind === 'set' ? chainAt(p, card.at).filter((e, k, a) => !e.series || k === 0 || a[k - 1].series?.id !== e.series.id) : [];
    const nothingLighter = !editing && card.kind === 'step' && card.stepKind === 'drop' && (done[done.length - 1]?.loadKg ?? Infinity) <= draft.kg;
    const facts = [
      ...(nothingLighter ? ['Nothing lighter here: set a weight or skip'] : []),
      ...(card.kind === 'warmup' && workingKg > 0 && !editing ? [`${Math.round((shown.kg / workingKg) * 100)}% of ${formatWeight(workingKg, unit)} ${unit}`] : []),
      ...(t ? setExtras(p, t, doneWork) : []), ...(card.step ? stepExtras(card.step) : []),
      ...(chain.length ? [`then ${chain.map((e) => STEP_LABEL[e.kind].name).join(', ')}`] : []),
    ];
    const rests = card.kind === 'warmup' ? group && !editing && `${formatClock(warmRest)} rest after it` : group?.rests;
    const lines = [side, facts.join(' · '), rests].filter((x): x is string => !!x);
    const machineText = profile ? [profile.name, profile.gym, ...Object.entries(profile.settings ?? {}).slice(0, 2).map(([k, v]) => `${k} ${v}`)].filter(Boolean).join(' · ') : '';
    const pills: CardView['pills'] = [];
    const restLeftNow = editing ? restLeft() : 0;
    if (restLeftNow > 0) pills.push({ text: `Rest ${formatClock(restLeftNow)}`, icon: 'timer', tint: colors.cyan, label: 'Back to the rest', onPress: () => { setEdit(null); setFolded(false); } });
    if (draft.technique && !editing) pills.push({ text: 'Skip step', icon: 'forward.end', onPress: skipStep }, { text: 'End chain', icon: 'xmark', onPress: () => endChain(draft, true) });
    if (profile?.unavailable) pills.push({ text: 'Machine unavailable', tint: colors.amber, icon: 'exclamationmark.triangle.fill', label: `${profile.name} is unavailable: swap the exercise or pick another machine`, onPress: () => goMachine() });
    if (p.unilateral?.sideRestSeconds) pills.push({ text: `Between sides · ${p.unilateral.sideRestSeconds}s`, label: `Rest between sides, ${p.unilateral.sideRestSeconds} seconds`, icon: 'timer', tint: colors.cyan, onPress: () => restNow(p.unilateral!.sideRestSeconds, true) });
    if (attach) pills.push({ text: attachment(attach)?.name ?? attach, label: `Handle: ${attachment(attach)?.full ?? attach}. Change it`, onPress: () => setSheet('handle') });
    if (mySetup || setup.length) pills.push({ text: mySetup || setup[0], icon: 'slider.horizontal.3', label: `Setup: ${[mySetup, ...setup].filter(Boolean).join(', ')}`, onPress: () => setSheet('setup') });
    else if (kind === 'stack' && !profile && ex.load !== 'thing') pills.push({ text: 'Set the machine', icon: 'gearshape', label: 'Machine or equipment profile: set its weights', onPress: () => goMachine() });
    // Standing in his pose he carries nothing: added weight is written.
    const written = drawn === 'athlete' && kind === 'bodyweight' && kgOn > 0 && movementOf(ex).move === 'hero';
    return {
      chip: editing ? `Changing ${card.name[0].toLowerCase()}${card.name.slice(1)}` : card.name, name: `${ex.name}${repeated ? ` #${place + 1}` : ''}`, tint,
      goal: t ? { big: t.hold ? askOf(t).replace(/ s$/, '') : askOf(t), unit: t.hold ? 'seconds' : 'reps', rir: effortOf(p, t) } : card.step ? { big: `${card.step.maxReps}`, unit: 'reps at most', rir: card.step.rir } : card.kind === 'warmup' ? { big: card.ask, unit: 'easy reps', rir: null } : { big: 'Max', unit: 'reps', rir: null },
      spoken: `${card.kind === 'set' ? setLine(p, card.at, doneWork) : card.name}${chain.length ? `. Set ${card.at + 1}, then ${chain.map((e) => STEP_LABEL[e.kind].name).join(', ')}, then ${formatClock(t!.restSeconds)} rest` : ''}`,
      group: group ?? undefined, facts: lines.join('\n'),
      load: { machine: machineText, ...(written ? { added: `+${formatWeight(kgOn, unit)} ${unit}` } : {}), parts: loadParts({ written, kind: drawn === 'plates' ? 'plates' : kind, kg: kgOn, unit, count: shown.implements, bar, band, share: share?.share, weighed }) },
      art: drawn === 'athlete'
        ? { body: { e: ex, per: holding ? 5 : 1, addedKg: kind === 'bodyweight' ? kgOn : 0, unit } }
        : { load: { kind: drawn === 'plates' ? 'plates' : kind, kg: kgOn, unit, count: paired ? shown.implements : 1, bar, stack: kind === 'stack' ? choices : undefined } },
      ...(other || onAsk ? { yond: { lit: !!other && !settled.includes(spot) && !settled.includes(refused(other.to)), onPress: () => setAsked(asked === key ? null : key),
        label: `Ask Yond: ${other ? `${kgSaid(other.to)} for ${aim?.reps ?? tgt?.minReps ?? workReps} reps at RIR ${rirNext}` : onAsk!.say}` } } : {}),
      pills, last: lastView, ...(running ? { held: { clock, now: ran } } : {}),
    };
  })();

  // ---- moving about ----
  const open = (i: number) => { stopWheels(); setMoving(null); setIndex(i); setEdit(null); setTurned(false); };
  const goMachine = () => { setSheet(null); router.push({ pathname: '/equipment', params: { exercise: p.exerciseId } }); };
  const goSwap = (i: number) => { setSheet(null); router.push({ pathname: '/swap', params: { session: session.id, index: i } }); };
  const goSets = () => { setSheet(null); router.push({ pathname: '/prescription', params: { session: session.id, index } }); };
  const addExercise = () => { setSheet(null); router.push({ pathname: '/library', params: { pick: 'session' } }); };
  const addSet = () => s.patchPlan(session.id, idx, { sets: p.sets + 1 });
  const move = (from: number, to: number) => {
    const x = useStore.getState().sessions.find((y) => y.id === session.id);
    if (!x) return;
    const openNow = plan[idx] ? keyOf(plan[idx]) : undefined;
    const next = movePlan(x, from, to);
    // The open exercise stays open wherever it moved (kept in the same update, so the Lock Screen never shows another).
    s.patchSession(session.id, { ...next, ...(openNow ? { current: openNow } : {}) });
    const at = next.plan.findIndex((q) => keyOf(q) === openNow);
    if (at >= 0) setIndex(at);
  };
  const remove = (i: number) => {
    const x = plan[i];
    const n = setsOf(session, i).length;
    confirmRemove(`Remove ${exercise(x.exerciseId)?.name ?? x.exerciseId}?`, n ? `Its ${n} logged set${n === 1 ? '' : 's'} today are deleted with it.` : 'It is taken out of this workout only; the plan for other days is not changed.', 'Remove', () => {
      const y = useStore.getState().sessions.find((z) => z.id === session.id);
      if (!y) return;
      const openNow = plan[idx] ? keyOf(plan[idx]) : undefined;
      const next = dropFromPlan(y, i);
      const at = next.plan.findIndex((q) => keyOf(q) === openNow);
      const to = at >= 0 ? at : Math.min(i, Math.max(0, next.plan.length - 1));
      s.patchSession(session.id, { ...next, current: next.plan[to] ? keyOf(next.plan[to]) : undefined, skipped: [...(y.skipped ?? []), { id: keyOf(x), at: new Date().toISOString(), reason: 'removed during the workout' }] });
      setEdit(null);
      setIndex(to);
    });
  };
  // Short on time: the plan's optional exercises not started yet can be left out, with the time saved.
  const optional = plan.filter((x, i) => x.priority === 'optional' && !setsOf(session, i).length);
  const saves = optional.length ? Math.round(sessionLeft(optional, []) / 60) : 0;
  const leaveOut = () => confirmRemove(`Leave out ${optional.length} optional exercise${optional.length === 1 ? '' : 's'}?`, `${optional.map((x) => exercise(x.exerciseId)?.name ?? x.exerciseId).join(', ')}. About ${saves} min less. The plan marks them optional; they are kept in the record as skipped.`, 'Leave out', () => {
    const at = new Date().toISOString();
    s.patchSession(session.id, { plan: plan.filter((x) => !optional.includes(x)), skipped: [...(session.skipped ?? []), ...optional.map((x) => ({ id: keyOf(x), at, reason: 'short on time' }))] });
    setSheet(null);
    open(0);
  });
  const deleteEdited = () => { if (editing) s.deleteSet(session.id, editing); setEdit(null); setSheet(null); setPad(null); };
  // The next exercise with something left, after this one or before it; -1 when the whole workout is done.
  const nextUp = (() => { const has = (i: number) => straight(setsOf(session, i)).length < plan[i].sets; const order = [...plan.keys()].map((i) => (i + idx + 1) % plan.length); return order.find(has) ?? -1; })();
  const title = editing ? 'Save changes' : draft.technique ? `Log ${STEP_LABEL[draft.technique].one} ${draft.step ?? 1} of ${draft.count ?? 1}` : draft.warmup ? 'Log warm-up' : `Complete set ${doneWork.length + 1}`;
  /** The button is its timer. */
  const timing = holding && !!view && !editing;
  const day = today(), checked = s.checks.find((c) => c.date === day);
  const noted = (what: string, answer: string) => s.set({ yond: remember(useStore.getState().yond, what, day, answer) });
  /** Pain on this exercise: kept with the workout, its sets too, and what is left of it goes. */
  /** `sides`: the pause between the two sides of a set. */
  const restNow = (seconds: number, sides = false) => { s.startRest(seconds, p!.exerciseId, session.id, sides); };
  const painHere = (id: string) => {
    setHurts(false);
    if (id === 'close') return;
    const at = new Date().toISOString();
    s.stopRest();
    setAdvice2(null);
    s.patchSession(session.id, { skipped: [...(session.skipped ?? []), { id: key, at, reason: 'pain' }],
      // Its small sets are left too.
      ...(id !== 'leave' ? {} : { drafts: Object.fromEntries(Object.entries(session.drafts ?? {}).filter(([k]) => k !== key)), plan: doneWork.length ? plan.map((x, i) => (i === idx ? { ...x, sets: doneWork.length, ...(x.setPlan ? { setPlan: x.setPlan.slice(0, doneWork.length) } : {}) } : x)) : plan.filter((_, i) => i !== idx) }) });
    if (id === 'end') router.push('/finish');
    else if (nextUp >= 0 && nextUp !== idx) open(doneWork.length || nextUp < idx ? nextUp : nextUp - 1);
  };
  // After the first warm-ups on a short night, once; the last sets of two sessions cut short by a short rest.
  const night = !hurt && warmLogged > 0 && !draft.warmup && !session.sets.some((x) => !x.warmup) ? warmLine(checked) : null;
  const longerRest = !hurt && p && !doneWork.length ? restLine(history, p, p.exerciseId) : null;
  // One thing at a time: pain, then what this set needs, then what can wait.
  // The rest has the whole screen, unless it is put aside or a logged set is being changed.
  const restOpen = resting && !folded && !editing && !!ex;
  // Nothing comes over a set you are in, numbers you are typing, the drops of a set or a rest you put aside; tapped, he answers there too.
  const busy = !restOpen && (running || !!pad || !!sheet || !!held || ((resting || !!draft.technique) && asked !== key));
  const rests = s.yond?.rests ?? 0;
  const talk: Talk | null = !p || editing ? null
    : hurts ? talkOf(PAIN, painHere)
    : hurt || busy ? null
    : night && !heard(s.yond, night.key, day) ? talkOf(night, (id) => {
      noted(night.key, id);
      if (id === 'heavy') setDraft({ kg: snap(draft.kg - stepAt(draft.kg)) });
      if (id === 'tired') router.push('/finish');
      if (id === 'pain') setHurts(true);
    })
    : coach ? talkOf(ruleLine(`${coach.rule}:${key}`, coach.text, coachChange, coach.why, coach.source === 'app'), (id) => answer(coach, id === 'take'))
    : other && (asked === key || (!settled.includes(spot) && !settled.includes(refused(other.to)))) ? talkOf(other.line, (id) => { settle(); if (id !== 'take') settle(refused(other.to)); setAsked(null); if (id !== 'close') takeAim(id === 'take' ? other.to : other.stay); })
    : asked === key && onAsk ? talkOf(onAsk, () => setAsked(null))
    : longerRest && !heard(s.yond, longerRest.key, day) ? talkOf(longerRest, (id) => {
      noted(longerRest.key, id);
      if (id === 'take') s.patchPlan(session.id, idx, { restSeconds: p.restSeconds + 60, ...(p.setPlan ? { setPlan: p.setPlan.map((t) => ({ ...t, restSeconds: t.restSeconds + 60 })) } : {}) });
    })
    // Nothing to ask, or all of it answered: a proverb, another one in every rest.
    : restOpen && moving === null && s.timer.proverbs !== false && rests !== quiet ? talkOf(proverbLine(proverbAt(rests)), () => setQuiet(rests)) : null;
  const yond = useTalk(talk);
  const nextSet = view && !editing && card ? { chip: view.chip, text: `${kgText(kgOn)}${kgText(kgOn) === formatWeight(kgOn, unit) ? ` ${unit}` : ''}${card.ask ? ` × ${card.ask}` : ''}` } : null;
  const canChain = !!doneWork.length && !draft.technique && !editing;
  /** The tiles of any exercise, for the whole workout at once: its logged sets and what is still asked. */
  const tilesOf = (i: number) => {
    const q = plan[i], own = setsOf(session, i), qe = exercise(q.exerciseId), body = loadKind(qe) === 'bodyweight';
    return deckOf(q, own, i === idx ? draft : (drafts[keyOf(q)] as Draft | undefined) ?? { kg: 0, warmup: false }, { ramp: i === idx ? ramp : [], workKg: 0, snap: (kg) => kg, stepAt: () => 0, skipped }).map((c) => {
      const x = c.set;
      return <Tile key={c.id} height={58} width={70} t={{ id: c.id, state: x ? 'done' : 'todo', editing: false, step: c.kind === 'step', tint: x && c.kind === 'set' ? colors.lime : tintOf(c), head: c.tag, rir: null,
        big: x ? (body && !setKg(x) ? 'BW' : formatWeight(setKg(x), unit)) : c.ask, small: x ? `× ${x.seconds !== undefined ? `${x.seconds}s` : repsText(x)}` : c.rir !== null ? `RIR ${c.rir}` : 'reps',
        label: `${c.name}${x ? ', done: tap to change it' : ', to do'}`, onPress: x ? () => { setIndex(i); editSet(x, keyOf(q)); setSheet(null); } : undefined }} />;
    });
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.black, paddingTop: insets.top }}>
      <Pull>
      <Row style={{ paddingHorizontal: space.lg, paddingVertical: 6, justifyContent: 'space-between' }}>
        <Press onPress={away} style={styles.round} hitSlop={8} label="Close the workout"><Icon name="chevron.down" size={18} /></Press>
        {!!p && <Press onPress={() => setHurts(true)} style={[styles.round, { marginLeft: 8 }]} hitSlop={6} label="It hurts"><Icon name="bandage.fill" size={17} color={colors.cyan} /></Press>}
        {/* Takes only the room between the two buttons, so a long name is cut short and Finish stays on screen. */}
        <View style={{ alignItems: 'center', flex: 1, minWidth: 0, paddingHorizontal: space.sm }}>
          <T v="headline" numberOfLines={1} style={{ textAlign: 'center', alignSelf: 'stretch' }}>{session.name}</T>
          {/* The clock and the weight lifted so far, side by side. */}
          <Row gap={6} style={{ flexWrap: 'wrap', justifyContent: 'center' }}>
            <T v="footnote" color={colors.cyan} style={[type.num, { fontWeight: '600' }]}>{formatClock(elapsed)}</T>
            <T v="footnote" color={colors.faint}>·</T>
            <SessionVolume kg={volumeLoad(session.sets)} unit={unit} />
          </Row>
        </View>
        <Button small kind="lime" title="Finish" style={{ flexShrink: 0 }} onPress={() => router.push('/finish')} />
      </Row>
      {optional.length > 0 && !short && (
        <Press haptic={false} onPress={leaveOut} style={{ paddingHorizontal: space.lg, paddingBottom: space.xs }}>
          <T v="footnote" color={colors.cyan}>Short on time? Leave out {optional.length} optional · ≈{saves} min</T>
        </Press>
      )}
      {/* Progress across the whole session, and the time it should still take. */}
      <Row gap={space.sm} style={{ paddingHorizontal: space.lg, paddingBottom: space.sm }}>
        <View style={[styles.progressTrack, { flex: 1 }]}>
          <View style={[styles.progressFill, { width: `${Math.min(100, timeShare * 100)}%`, transitionProperty: 'width', transitionDuration: 400 } as any]} />
        </View>
        {toGo > 0 && <T v="footnote" color={colors.faint} style={[type.num, { fontSize: 12, lineHeight: 14 }]}>≈ {Math.max(1, Math.round(toGo / 60))} min left</T>}
      </Row>
      {/* Tap to open, hold for remove and move, or hold and drag to reorder. */}
      <ExerciseStrip session={session} index={index} onSelect={open} onMove={move} onRemove={remove} onAdd={addExercise} />
      </Pull>

      {!p || !ex ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.md }}>
          <T v="title">Add an exercise</T>
          <Button title="Browse exercises" icon="plus" onPress={addExercise} />
        </View>
      ) : (
        <>
          <SetTiles key={key} tiles={tiles} height={short ? 60 : 72} onAdd={addSet} onAll={() => setSheet('overview')} at={(x) => { tileX.current = x; }} />
          {/* Turned over, the card scrolls: then it is not pulled. */}
          <Pull off={turned} style={{ flex: 1, minHeight: 200, paddingHorizontal: space.lg, paddingTop: 8, paddingBottom: 12 }}>
            <DeckCard key={key + index} view={view} covered={restOpen} logged={pulse} flyTo={() => tileX.current - space.lg} turned={turned} onTurn={setTurned}
              finished={{ name: `${ex.name}${repeated ? ` #${place + 1}` : ''}`, text: `All ${doneWork.length} sets logged. Tap one above to change it.` }}
              behind={cards.filter((c) => c.state === 'todo').map(tintOf)} onMore={() => setSheet('options')}
              back={<CardBack e={ex} attachment={attach} name={`${ex.name}${repeated ? ` #${place + 1}` : ''}`} plan={planLine(p)} width={screenW - space.lg * 2} onTurn={() => setTurned(false)}
                actions={[{ icon: 'pencil', label: 'Edit the sets', onPress: goSets }, { icon: 'arrow.left.arrow.right', label: 'Swap the exercise', onPress: () => goSwap(idx) }, { icon: 'info.circle', label: 'About the exercise', onPress: () => router.push(`/exercise/${ex.id}`) }]}
                last={last && { date: shortDate(last.date), rows: lastRows(last.sets).map(({ x, tag, tone }) => ({ id: x.id, tag, tint: tone, text: `${doneText(x)}${x.variant ? ` · ${x.variant}` : ''}`, rir: x.rir, now: then?.set.id === x.id })) }}
                lines={[...(startWith ? [startWith] : []), ...(mySetup ? [`Your setup: ${mySetup}`] : []), ...(setup.length ? [setup.join(' · ')] : [])]} />} />
          </Pull>
          {view ? wheels : (
            // Every set is logged: one more, or a chain on the last one.
            <Row gap={8} style={{ paddingHorizontal: space.lg, height: wheelH }}>
              <Extra side="left" icon="plus" title="Set" label="One more set" onPress={addSet} />
              {canChain && kind !== 'bodyweight' && <Extra icon="arrow.down.right" title={STEP_LABEL.drop.name} onPress={() => startDrop('drop')} />}
              {canChain && <Extra icon="pause.circle" title={STEP_LABEL.restPause.name} onPress={() => startDrop('restPause')} />}
              <Extra side="right" icon="chart.bar.fill" title="Numbers" onPress={() => setSheet('numbers')} />
            </Row>
          )}
          <View onTouchStart={stopWheels}><Row gap={8} style={{ paddingHorizontal: space.lg, paddingTop: 12, paddingBottom: Math.max(insets.bottom, 12) }}>
            {editing ? (
              <>
                <Square icon="trash" label="Delete this set" tint={colors.red} onPress={deleteEdited} />
                <Button side="middle" kind="secondary" title="Cancel" onPress={() => setEdit(null)} />
              </>
            ) : (
              <>
                {view && !running && <Square icon="keyboard" label="Type the numbers" onPress={() => setPad('kg')} />}
                {resting && <RestButton hidden={restOpen} onPress={() => setFolded(false)} />}
              </>
            )}
            {timing ? <HoldButton clock={clock} running={running} onPress={running ? complete : startHold} /> :
            view || editing ? <Button side="right" style={{ flex: 1, paddingHorizontal: 8 }} title={title} icon={view && !editing && resting ? undefined : 'checkmark'} onPress={complete} />
              : <Button style={{ flex: 1 }} kind="secondary" title={nextUp >= 0 ? 'Next exercise' : 'Finish the workout'} icon={nextUp >= 0 ? 'chevron.right' : 'checkmark'} onPress={() => (nextUp >= 0 ? open(nextUp) : router.push('/finish'))} />}
          </Row></View>

          <RestLevel name={`${ex.name}${repeated ? ` #${place + 1}` : ''}`} next={nextSet} folded={folded || !!editing} onFold={() => setFolded(true)} onHurt={() => { setHeld(null); setHurts(true); }} room={held ? HELD_ROOM : 0} behind={!!held || hurts}>{!held && yond && !hurts && <YondBand says={yond} />}</RestLevel>

          {held && <HeldCard key={held.id} held={held} items={held.seconds > MOST_SECONDS || longest === LONGEST ? HOUR : SECONDS} tint={colors.cyan} dim={!restOpen} onSave={saveHeld} onAgain={againHeld} />}

          {pad && view && (
            <NumberPad title={editing ? view.chip : resting ? `Next: ${card!.name}` : card!.name} sub={view.name} fields={fields} start={pad} rir={shown.rir} unknown={!!shown.rirUnknown} tint={tint} action={timing ? (running ? 'Done' : 'Start') : title}
              onSet={typed} onStep={stepBy} onRir={holding && !(editing && holdRated(p)) ? undefined : (rir, unknown) => change({ rir, rirUnknown: unknown || undefined })} onDone={() => { setPad(null); if (!timing) complete(); else if (!running) startHold(); }} onClose={() => setPad(null)} />
          )}
          {sheet === 'options' && (
            <Sheet title={ex.name} sub={planLine(p)} onClose={() => setSheet(null)}>
              <Group title={editing ? 'The set you are changing' : 'This set'}>
                <Option icon="keyboard" title="Type the numbers" onPress={() => { setSheet(null); setPad('kg'); }} />
                {timing && !running && <Option icon="checkmark" title="Log it without the timer" value={`${goFor} s`} onPress={() => { setSheet(null); complete(); }} />}
                {canChain && kind !== 'bodyweight' && <Option icon="arrow.down.right" title={STEP_LABEL.drop.name} value={`after set ${doneWork.length}`} onPress={() => { startDrop('drop'); setSheet(null); }} />}
                {canChain && <Option icon="pause.circle" title={STEP_LABEL.restPause.name} value={`after set ${doneWork.length}`} onPress={() => { startDrop('restPause'); setSheet(null); }} />}
                {!!draft.technique && !editing && <Option icon="forward.end" title="Skip this step" onPress={() => { skipStep(); setSheet(null); }} />}
                {!!draft.technique && !editing && <Option icon="xmark" title="End the chain here" onPress={() => { endChain(draft, true); setSheet(null); }} />}
                {!draft.technique && <Option icon="flame.fill" tint={colors.amber} title={shown.warmup ? 'Make it a working set' : 'Make it a warm-up set'} onPress={() => {
                  if (editing) change(shown.warmup ? { warmup: false, rir: null, rirUnknown: undefined } : { warmup: true });
                  else setDraft(draft.warmup ? toWorking() : { warmup: true, workKg: draft.kg, kg: ramp[warmLogged]?.kg ?? snap(draft.kg * 0.5), reps: ramp[warmLogged]?.reps ?? 8 });
                  setSheet(null);
                }} />}
                {paired && <Option icon="dumbbell.fill" title={kind === 'dumbbell' ? 'Dumbbells' : 'Kettlebells'} right={<Segmented<1 | 2> value={shown.implements} options={[{ value: 1, label: 'One' }, { value: 2, label: 'Two' }]} onChange={(n) => change({ implements: n })} />} />}
                {oneSide && !holding && <Option icon="arrow.left.arrow.right" title="Sides" right={<Segmented<'same' | 'own'> value={split ? 'own' : 'same'} options={[{ value: 'same', label: 'Same weight' }, { value: 'own', label: 'Each its own' }]} onChange={(v) => change(v === 'own' ? { kgR: shown.kg, side: 'r' } : { kgR: undefined, side: undefined })} />} />}
                {!!p.unilateral?.sideRestSeconds && <Option icon="timer" title="Rest between sides" value={`${p.unilateral.sideRestSeconds}s`} onPress={() => { restNow(p.unilateral!.sideRestSeconds, true); setSheet(null); }} />}
                {!!editing && <Option icon="exclamationmark.triangle.fill" title="My form broke" value="no weight or record from it" right={<Toggle value={!!done.find((x) => x.id === editing)?.loose} onChange={(v) => s.updateSet(session.id, editing, { loose: v || undefined })} />} />}
                {!!editing && plan.length > 1 && <Option icon="arrow.turn.down.right" title="Move this set to another exercise" onPress={() => setSheet('move')} />}
                {!!editing && <Option icon="trash" tint={colors.red} title="Delete this set" onPress={deleteEdited} />}
              </Group>
              <Group title="This exercise">
                <Option icon="plus" title="Add a set" value={`${p.sets} now`} onPress={addSet} />
                {p.sets > 1 && p.sets > doneWork.length && <Option icon="minus" title="Remove a set" onPress={() => s.patchPlan(session.id, idx, { sets: p.sets - 1 })} />}
                <Option icon="pencil" title="Edit the sets" value="reps, RIR, rests, steps" onPress={goSets} />
                <Option icon="arrow.left.arrow.right" title="Swap the exercise" onPress={() => goSwap(idx)} />
                <Option icon="gearshape" tint={profile?.unavailable ? colors.amber : colors.cyan} title="Machine or equipment" value={profile ? `${profile.name}${profile.unavailable ? ' · unavailable' : ''}` : 'set its weights'} onPress={goMachine} />
                {attach && <Option icon="slider.horizontal.3" title="Handle" value={attachment(attach)?.name} onPress={() => setSheet('handle')} />}
                {kind === 'barbell' && bar && <Option icon="slider.horizontal.3" title="The bar" value={bar.fixed ? 'fixed barbell' : `${formatWeight(bar.kg, unit)} ${unit}`} label="Change the bar" onPress={() => setSheet('bar')} />}
                <Option icon="doc.on.clipboard" title="Setup and notes" value={mySetup || 'seat, pad, pulley, angle'} onPress={() => setSheet('setup')} />
                {!editing && (aim || advice) && <Option icon="scope" title="Why this weight" onPress={() => { setAsked(key); setSheet(null); }} />}
                <Option icon="chart.bar.fill" title="Numbers" value="e1RM, volume, fatigue" onPress={() => setSheet('numbers')} />
                <Option icon="info.circle" title="How it is done" onPress={() => { setSheet(null); router.push(`/exercise/${ex.id}`); }} />
                {done.length > 0 && plan.length > 1 && !editing && <Option icon="arrow.turn.down.right" title="Move its sets to another exercise" onPress={() => setSheet('move')} />}
                <Option icon="trash" tint={colors.red} title="Remove from this workout" onPress={() => { setSheet(null); remove(idx); }} />
              </Group>
              <Group title="The whole workout">
                <Option icon="list.bullet" title="All exercises and sets" onPress={() => setSheet('overview')} />
                <Option icon="plus" title="Add an exercise" onPress={addExercise} />
                <Option icon="lightbulb" title="Tips today" value={String((session.adjustments ?? []).length + (coach ? 1 : 0))} onPress={() => setSheet('tips')} />
                <Option icon="timer" title="Start a rest" value={formatClock(targetAt(p, Math.min(doneWork.length, p.sets - 1)).restSeconds)} onPress={() => { restNow(targetAt(p, Math.min(doneWork.length, p.sets - 1)).restSeconds); setSheet(null); }} />
                {optional.length > 0 && <Option icon="clock" title="Short on time" value={`leave out ${optional.length} optional · ≈${saves} min`} onPress={leaveOut} />}
                <Option icon={s.timer.wheelSounds === false ? 'speaker.slash.fill' : 'speaker.wave.2.fill'} title="Wheel sounds" right={<Toggle value={s.timer.wheelSounds !== false} onChange={(v) => s.setTimer({ wheelSounds: v })} />} />
                <Option icon="scalemass.fill" title="Units" right={<Segmented<'kg' | 'lb'> value={unit} options={[{ value: 'kg', label: 'kg' }, { value: 'lb', label: 'lb' }]} onChange={(to) => {
                  // The same weight, at the nearest one the equipment has in the other unit.
                  if (to !== unit) { change(setWeight(loadRounding(kind, to, machine, bar && !bar.fixed ? bar.kg : undefined).unitSwitch(kgOn))); s.setProfile({ unit: to }); }
                }} />} />
              </Group>
            </Sheet>
          )}
          {sheet === 'overview' && (
            <Sheet title="This workout" sub={`${session.sets.filter((x) => !x.warmup && !x.technique).length} of ${plan.reduce((n, x) => n + x.sets, 0)} sets logged · hold an exercise to move it`} scroll={false} onClose={() => setSheet(null)}>
              <Overview session={session} index={idx} tiles={tilesOf} onSelect={(i) => { open(i); setSheet(null); }} onMove={move} onRemove={remove} onAdd={addExercise}
                onMenu={(i) => menu([
                  { label: 'Swap', go: () => goSwap(i) },
                  ...(i > 0 ? [{ label: 'Move earlier', go: () => move(i, i - 1) }] : []), ...(i < plan.length - 1 ? [{ label: 'Move later', go: () => move(i, i + 1) }] : []),
                  { label: 'Remove from this workout', go: () => remove(i) },
                ])} />
            </Sheet>
          )}
          {sheet === 'handle' && attach && <Sheet title="Handle" sub="Weights are compared only on the same handle" onClose={() => setSheet(null)}><AttachmentPicker value={attach} onChange={(id) => change({ attachment: id })} /></Sheet>}
          {sheet === 'numbers' && <Sheet title="Numbers" sub={ex.name} onClose={() => setSheet(null)}><Numbers sets={doneWork} draft={shown} unit={unit} body={bodyKg(ex, weighed)} bodyweight={!!share} holding={holding} /></Sheet>}
          {sheet === 'bar' && bar && (
            <Sheet title="The bar" sub={ex.equipment === 'smith' ? 'Every Smith machine exercise uses it' : ex.name} onClose={() => setSheet(null)}>
              {ex.equipment !== 'smith' && <Segmented options={[{ value: 'fixed', label: 'Fixed barbell' }, { value: 'plates', label: 'Bar and plates' }]} value={bar.fixed ? 'fixed' : 'plates'} onChange={(v) => s.set({ bars: { ...s.bars, [barKey(ex)]: { ...bar, fixed: v === 'fixed' } } })} />}
              {!bar.fixed && <Stepper label={`Bar weight, ${unit}`} value={Math.round(toDisplay(bar.kg, unit) * 10) / 10} onChange={(v) => s.set({ bars: { ...s.bars, [barKey(ex)]: { ...bar, kg: toKg(v, unit) } } })} min={0} max={unit === 'kg' ? 40 : 90} step={unit === 'kg' ? 0.5 : 1} />}
            </Sheet>
          )}
          {sheet === 'setup' && (
            <Sheet title="Setup and notes" sub={ex.name} onClose={() => setSheet(null)}>
              <Field key={`setup-${p.exerciseId}`} placeholder="Your setup · seat, pad, pulley, angle" placeholderTextColor={colors.faint} defaultValue={mySetup}
                onEndEditing={(e) => s.set({ setups: { ...s.setups, [p.exerciseId]: e.nativeEvent.text.trim() } })} style={styles.input} />
              {setup.length > 0 && <T v="footnote" color={colors.dim}>From your plan: {setup.join(' · ')}</T>}
              <Field placeholder="Notes" placeholderTextColor={colors.faint} defaultValue={session.notes} onEndEditing={(e) => s.patchSession(session.id, { notes: e.nativeEvent.text })} multiline style={[styles.input, { minHeight: 90 }]} />
              <T v="footnote" color={colors.faint}>The setup is kept for this exercise next time; the notes belong to this workout.</T>
            </Sheet>
          )}
          {sheet === 'tips' && (
            <Sheet title="Tips today" onClose={() => setSheet(null)}>
              {coach && <T v="label" color={colors.cyan}>Yond is waiting: {coach.text}</T>}
              {(session.adjustments ?? []).map((x, i) => (
                <Row key={i} gap={space.md} style={{ alignItems: 'flex-start' }}>
                  <Icon name={x.accepted ? 'checkmark.circle.fill' : 'xmark.circle.fill'} size={18} color={x.accepted ? colors.lime : colors.faint} />
                  <View style={{ flex: 1 }}><T v="label">{x.text}</T><T v="footnote" color={colors.dim}>{exercise(x.exerciseId)?.name ?? x.exerciseId} · {x.accepted ? 'done' : 'not now'}</T></View>
                </Row>
              ))}
              {!coach && !(session.adjustments ?? []).length && <T v="label" color={colors.dim}>None yet. Yond speaks up after a set, and you choose.</T>}
            </Sheet>
          )}
          {sheet === 'move' && (
            // Logged on the wrong exercise: pick the right one; times, rests, weights and reps go along.
            <Sheet title={editing ? 'Move this set to' : `Move all ${done.length} sets to`} sub={`${ex.name}${editing ? '' : ', warm-ups included'}`} onClose={() => setSheet(null)}>
              <Group title="Exercises in this workout">
                {plan.map((x, i) => ({ x, i })).filter(({ i }) => i !== idx).map(({ x, i }) => (
                  <Option key={`${keyOf(x)}-${i}`} icon="arrow.right" title={`${exercise(x.exerciseId)?.name ?? x.exerciseId}${ordinal(plan, i) ? ` #${ordinal(plan, i) + 1}` : ''}`} value={`${straight(setsOf(session, i)).length}/${x.sets}`} onPress={() => {
                    s.moveSets(session.id, editing ? [editing] : done.map((y) => y.id), x.exerciseId, x.occurrence);
                    setSheet(null);
                    open(i);
                  }} />
                ))}
              </Group>
              <T v="footnote" color={colors.faint}>Not in the list? Add the exercise with + Add at the top, then move.</T>
            </Sheet>
          )}
        </>
      )}
      {yond && (hurts || !restOpen) && <YondPop key={yond.talk.id} says={yond} />}
      <Strikes />
    </View>
  );
}

const HOUR = Array.from({ length: LONGEST + 1 }, (_, i) => `${i}`), SECONDS = HOUR.slice(0, 601);
const REPS = Array.from({ length: 101 }, (_, i) => `${i}`);

/** Last time's sets in the order they were done, each with its tag and colour. */
function lastRows(sets: WorkoutSet[]) {
  let w = 0, n = 0, k = 0;
  return sets.map((x) => {
    if (x.warmup) return { x, tag: `W${++w}`, tone: colors.amber };
    if (x.technique) return { x, tag: `${STEP_LABEL[x.technique].short}${++k}`, tone: colors.amber };
    k = 0;
    return { x, tag: `${++n}`, tone: colors.cyan };
  });
}

function Square({ icon, label, tint = colors.text, onPress }: { icon: React.ComponentProps<typeof Icon>['name']; label: string; tint?: string; onPress: () => void }) {
  return <Press onPress={onPress} label={label} side="left" style={styles.square}><Icon name={icon} size={19} color={tint} /></Press>;
}
function Extra({ icon, title, label, side = 'middle', onPress }: { side?: Side;  icon: React.ComponentProps<typeof Icon>['name']; title: string; label?: string; onPress: () => void }) {
  return <Press onPress={onPress} label={label} side={side} style={styles.extra}><Icon name={icon} size={24} color={colors.cyan} /><T v="footnote" style={{ fontWeight: '600', textAlign: 'center' }}>{title}</T></Press>;
}

const styles = StyleSheet.create({
  round: { width: 36, height: 36, borderRadius: radius.md, backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center' },
  progressTrack: { height: 3, borderRadius: 1, backgroundColor: colors.surface3, overflow: 'hidden' },
  progressFill: { height: 3, borderRadius: 1, backgroundColor: colors.lime },
  square: { width: 54, height: 52, borderRadius: radius.lg, backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center' },
  extra: { flex: 1, height: 104, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.hairline, alignItems: 'center', justifyContent: 'center', gap: 8 },
  input: { paddingVertical: 12, paddingHorizontal: space.md, borderRadius: radius.md, backgroundColor: colors.surface, color: colors.text, fontSize: 15 },
});
