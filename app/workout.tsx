import { useRouter } from 'expo-router';
import { useScreenOn } from '../src/keepAwake';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, LinearTransition, ZoomIn, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { defaultImplements, exercise, loadKind } from '../src/catalog';
import { ExerciseImage } from '../src/components/ExerciseImage';
import { ExerciseStrip } from '../src/components/ExerciseStrip';
import { Icon } from '../src/components/Icon';
import { AttachmentPicker } from '../src/components/AttachmentPicker';
import { motionFor, WeightControl } from '../src/components/LoadVisual';
import { MusclePanel } from '../src/components/MusclePeek';
import { SessionVolume } from '../src/components/SessionVolume';
import { RestBar } from '../src/components/RestBar';
import { Button, Card, Divider, Press, Row, Segmented, Stepper, T, thud } from '../src/components/ui';
import { defaultAttachment, takesAttachment } from '../src/domain/attachments';
import { bodyKg, bodyShare } from '../src/domain/bodyweight';
import { e1rmWithRir, estimateOf, fatigueIndex, liveAim, previousInstanceSets, repDrop, rirToRpe, sessionLeft, setKg, startFor, straight, totalLoad, volumeLoad, warmupAhead } from '../src/domain/calc';
import { comparable, profileOf } from '../src/domain/equipment';
import { dropFromPlan, keyOf, movePlan, ordinal, setsOf, STEP_LABEL, stepRowName, stepWeight, stopsAfter } from '../src/domain/steps';
import { currentExercise } from '../src/components/WorkoutDock';
import { formatClock } from '../src/domain/intervals';
import { chainAt, groupLabel, plannedLoad, roundRest, targetAt } from '../src/domain/planV2';
import { appSuggestion, metricsOf, suggest, type Suggestion } from '../src/domain/rules';
import { confirmRemove } from '../src/confirm';
import { eachSide, fromSides, repsText } from '../src/domain/sides';
import { formatWeight, toDisplay } from '../src/domain/plates';
import type { StepKind, WorkoutSet } from '../src/domain/types';
import { prepareAudio } from '../src/sound';
import { latestWeight, nowMs, restLeft, secondsSince, useStore } from '../src/store';
import { alpha, colors, radius, space, type } from '../src/theme';

// One-sided exercises: kg and reps are the left side's; repsR / kgR the right side's when they differ
// (kgR set means each side has its own weight, and `side` is the one the weight control is setting).
// A drop or rest-pause chain in progress: technique, which mini-set is next (step of count), the drop
// in percent or the pause in seconds; workKg keeps the working weight to come back to.
// A timed hold: seconds held, and when the hold timer was started (epoch ms, kept so a closed app resumes it).
// rirUnknown: effort deliberately left unrated ("?"), logged as unknown, never as the plan's RIR.
interface Draft { kg: number; reps: number; rir: number | null; warmup: boolean; implements: 1 | 2; workKg?: number; repsR?: number; kgR?: number; side?: 'l' | 'r'; attachment?: string; technique?: StepKind; step?: number; count?: number; pct?: number; pause?: number; chainOf?: number; rirUnknown?: boolean; seconds?: number; holdFrom?: number; addRest?: number; auto?: boolean }

/** An error on the workout screen shows what happened, with Try again and Close; the workout is kept. */
export { ErrorScreen as ErrorBoundary } from '../src/components/ErrorScreen';

// Rest after a warm-up set: shorter between warm-ups, a little longer before the first working set.
// App defaults; studies on warm-ups set the loads, not these rests.
const WARM_REST = 60;
const LAST_WARM_REST = 90;

/** The workout screen while a workout is open; back to where it was opened from once it is not. */
export default function Workout() {
  const router = useRouter();
  const open = useStore((s) => s.sessions.some((x) => x.id === s.activeSession));
  useEffect(() => {
    if (!open) router.back();
  }, [open]);
  return open ? <WorkoutScreen /> : <View style={{ flex: 1, backgroundColor: colors.black }} />;
}

function WorkoutScreen() {
  useScreenOn('workout');
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const s = useStore();
  // Shown only while the workout is open (Workout above).
  const session = s.sessions.find((x) => x.id === s.activeSession)!;
  const history = useMemo(() => s.sessions.filter((x) => x.finishedAt), [s.sessions]);
  // The exercise open: where the workout was left (the session keeps it), else the next one to do.
  const [index, setIndex] = useState(() => {
    const x = useStore.getState().sessions.find((y) => y.id === useStore.getState().activeSession);
    return Math.max(0, x ? currentExercise(x)?.index ?? 0 : 0);
  });
  const [editing, setEditing] = useState<string | null>(null);
  // Moving sets logged on the wrong exercise: the one being edited, or all of this exercise's.
  const [moving, setMoving] = useState<null | 'one' | 'all'>(null);
  const [pulse, setPulse] = useState(0);
  // A coach rule's suggestion after a set (plan v2 rules): taken or dismissed, never applied by itself.
  const [advice2, setAdvice2] = useState<(Suggestion & { exerciseId: string; source?: 'plan' | 'app' }) | null>(null);
  // One log per tap: a second tap within a moment (or a double tap) is ignored.
  const lastLog = useRef(0);
  const [, tick] = useState(0);
  const scroll = useRef<ScrollView>(null);
  const { width: screenW } = useWindowDimensions();
  // The exercise picture is square; the body beside it takes the rest of the row.
  const hero = Math.min(210, Math.round((screenW - space.lg * 2) * 0.54));

  useEffect(() => {
    prepareAudio();
    const id = setInterval(() => tick((n) => n + 1), 1000);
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
  const oneSide = eachSide(ex);
  const unit = s.profile.unit;
  // Bodyweight exercises count the share of body weight they move (see domain/bodyweight.ts).
  const share = bodyShare(ex);
  const weighed = latestWeight(s);
  const bodyNow = share && weighed ? Math.round(share.share * weighed * 10) / 10 : 0;
  // A set's weight as shown; a bodyweight set with nothing to count says what it is instead of 0.
  const kgText = (kg: number) => (kind === 'bodyweight' && kg <= 0 ? (ex?.equipment === 'band' ? 'Band' : 'BW') : formatWeight(kg, unit));
  // A logged set's weight: "12", or "12|14" when the two sides had their own weights.
  const weightText = (x: WorkoutSet) => (x.sides && x.sides.l.kg !== x.sides.r.kg ? `${kgText(x.sides.l.kg + (x.bodyKg ?? 0))}|${kgText(x.sides.r.kg + (x.bodyKg ?? 0))}` : kgText(setKg(x)));
  const done = p ? setsOf(session, idx) : [];
  const doneWork = straight(done);
  // The next working set's own target (plan v2 writes each set out; otherwise the exercise's one target).
  const tgt = p ? targetAt(p, Math.min(doneWork.length, Math.max(0, p.sets - 1))) : null;
  // The machine or equipment profile this exercise uses: its weights, and only sets on it are compared.
  const { use, profile } = p ? profileOf(p.exerciseId, s.profileUse, s.equipmentProfiles) : { use: undefined, profile: undefined };
  const onSame = (x: WorkoutSet) => comparable(x, profile ? use : undefined);
  const prev = p ? previousInstanceSets(history, p, place, session.id, onSame) : [];
  // Last sessions' rule: only before today's first working set; after it, the live suggestion speaks.
  // The equipment's step at a weight, in kg (the profile's weights, else plates and dumbbell steps), and a weight snapped to it.

  // Start weight, its reason and the warm-up ramp: the one path (calc.startFor) with this instance's own
  // history on the same equipment, stepping and snapping as the equipment allows.
  const start = p ? startFor(history, p, { kind, unit, use, profile, place }) : null;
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
    const last = doneWork[doneWork.length - 1];
    if (last) return last.loadKg;
    if (planned?.workKg) return planned.workKg;
    if (advice?.kind === 'increase' && advice.nextKg) return advice.nextKg;
    if (prevAt(0)) return prevAt(0).loadKg;
    if (p.loadKg !== null) return p.loadKg;
    return kind === 'barbell' ? 20 : kind === 'bodyweight' ? 0 : kind === 'kettlebell' ? 12 : 10;
  };
  const drafts = session.drafts ?? {};
  const baseKg = fallbackKg();
  const firstWarm = planned && !doneWork.length && !warmLogged ? planned.warmups[0] : undefined;
  const computedDraft: Draft = {
    kg: firstWarm ? snap(baseKg * firstWarm.share) : baseKg,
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
  const holding = !!tgt?.hold && !draft.warmup && !draft.technique;
  // The working weight, also while a warm-up is being entered; the warm-ups ramp up to it.
  // Cable pulldowns and rows: the bar or handle, as last used for this exercise unless changed.
  const attach = takesAttachment(ex)
    ? draft.attachment ?? [...[...done].reverse(), ...[...prev].reverse()].find((x) => x.attachment)?.attachment ?? p?.attachment ?? defaultAttachment(ex)
    : undefined;
  const workingKg = draft.warmup ? draft.workKg ?? baseKg : draft.kg;
  const ramp = (planned?.warmups ?? []).map((w) => ({ ...w, kg: snap(workingKg * w.share) }));
  const workReps = prevAt(doneWork.length)?.reps ?? doneWork[doneWork.length - 1]?.reps ?? p?.maxReps ?? 10;
  // The one suggestion: the working weight for the next set's reps at the program's RIR, live from the
  // latest set rated with an RIR (this session's, warm-ups included, else last time's); see liveAim.
  // During the warm-ups it updates the working weight they ramp to.
  const rirNext = tgt?.rir ?? p?.rir ?? 2;
  const aim = (() => {
    if (!p || kind === 'bodyweight' || holding) return null;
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
    return { ...a, kg, reps };
  })();
  const setDraft = (patch: Partial<Draft>) => p && s.patchSession(session.id, { drafts: { ...useStore.getState().sessions.find((x) => x.id === session.id)?.drafts, [key]: { ...draft, ...patch, auto: undefined } } });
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
  const split = draft.kgR !== undefined;
  const left = { kg: draft.kg, reps: draft.reps };
  const right = { kg: draft.kgR ?? draft.kg, reps: draft.repsR ?? draft.reps };
  const entered = oneSide ? fromSides(left, right) : { loadKg: draft.kg, reps: draft.reps };
  const settingRight = split && draft.side === 'r';

  const elapsed = session.startedAt ? (Date.now() - Date.parse(session.startedAt)) / 1000 : 0;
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
    if (first.restBeforeSeconds > 0) s.startRest(first.restBeforeSeconds, p!.exerciseId, session.id); else s.stopRest();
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
    if (pause > 0) s.startRest(pause, p!.exerciseId, session.id); else s.stopRest();
    // A series step keeps the reps just done (a cluster its planned bout); a new kind of step starts from its own target.
    const reps = ext ? (ext.kind === d.technique && ext.kind !== 'cluster' ? Math.min(ext.maxReps, d.reps) : repsFor(ext, d.reps)) : d.reps;
    setDraft({ step, technique: kindOf, pct, pause, kg: ext ? weightFor(lastKg, ext) : kindOf === 'drop' ? dropFrom(lastKg, 100 - pct) ?? lastKg : lastKg, rir: null, rirUnknown: undefined, reps });
  };

  const complete = () => {
    if (!p) return;
    // A double tap logs once.
    if (lastLog.current) return;
    lastLog.current = 1;
    setTimeout(() => { lastLog.current = 0; }, 700);
    // A hold is its seconds (a hold timer still running is stopped at now).
    const held = holding ? Math.max(0, draft.holdFrom ? secondsSince(draft.holdFrom) : draft.seconds ?? 0) : undefined;
    const effort = { rir: draft.rir, ...(draft.rir === null && draft.rirUnknown ? { rirUnknown: true as const } : {}) };
    if (editing) {
      s.updateSet(session.id, editing, { ...entered, ...(attach ? { attachment: attach } : {}), ...effort, ...(draft.rir !== null || !draft.rirUnknown ? { rirUnknown: undefined } : {}), warmup: draft.warmup, implements: draft.implements, ...(held !== undefined ? { seconds: held, reps: 0 } : {}) });
      setEditing(null);
      return;
    }
    // What the plan asked of this set, kept with it whatever the plan becomes.
    const ext = draft.technique ? stepAtNow(draft) : undefined;
    const target = draft.warmup ? undefined : draft.technique
      ? { kind: 'extension' as const, minReps: 1, maxReps: ext?.maxReps ?? 30, rir: ext?.rir ?? 0, ...(ext ? { extensionId: ext.id } : {}), ...(ext?.variant ? { variant: ext.variant } : {}) }
      : tgt ? { setId: tgt.id, kind: tgt.kind, minReps: tgt.minReps, maxReps: tgt.maxReps, rir: tgt.rir, kg: plannedLoad(p, doneWork.length, doneWork, null).kg, ...(tgt.tempo ? { tempo: tgt.tempo } : {}), ...(tgt.hold ? { holdSeconds: [tgt.hold.minSeconds, tgt.hold.maxSeconds] as [number, number] } : {}), ...(tgt.rom ? { rom: tgt.rom } : {}) } : undefined;
    s.logSet(session.id, {
      exerciseId: p.exerciseId, ...(p.occurrence ? { instanceId: p.occurrence } : {}), ...entered, ...(held !== undefined ? { reps: 0, seconds: held } : {}),
      ...(attach ? { attachment: attach } : {}), ...effort, warmup: draft.warmup, implements: kind === 'dumbbell' || kind === 'kettlebell' ? draft.implements : undefined,
      ...(draft.technique ? { technique: draft.technique } : {}), ...(ext?.variant ? { variant: ext.variant } : {}), ...(target ? { target } : {}), ...(profile ? { profileId: profile.id } : {}),
    });
    thud();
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
      // Rests between warm-ups: as the plan writes them, else the app's defaults.
      const planned = p.warmups?.[warmLogged]?.rest;
      if (s.timer.autoStart) s.startRest(planned ?? (nextWarm ? WARM_REST : LAST_WARM_REST), p.exerciseId, session.id);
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
    setDraft({ reps: prev[index0 + 1]?.reps ?? (nextT && p.setPlan ? nextT.maxReps : draft.reps), repsR: undefined, rir: null, rirUnknown: undefined, holdFrom: undefined, ...(nextT?.hold ? { seconds: prev[index0 + 1]?.seconds ?? nextT.hold.minSeconds } : {}), ...(nextKg !== null ? { kg: snap(nextKg) } : {}) });
    afterSet(index0);
  };

  // A drop set or rest-pause started by hand after the set just logged: as the plan's technique says
  // when there is one, else 20% lighter twice, or three mini-sets after 15 s.
  const startDrop = (kindOf: 'drop' | 'restPause') => {
    if (!p) return;
    const last = doneWork[doneWork.length - 1];
    if (!last) return;
    const t = p.technique?.kind === kindOf ? p.technique : undefined;
    s.stopRest();
    if (kindOf === 'restPause') s.startRest(t?.restSeconds ?? 15, p.exerciseId, session.id);
    const pct = t?.dropPercent ?? 20;
    setDraft({ technique: kindOf, step: 1, count: t?.count ?? (kindOf === 'drop' ? 2 : 3), pct, pause: t?.restSeconds ?? 15, workKg: last.loadKg, chainOf: undefined,
      kg: kindOf === 'drop' ? dropFrom(last.loadKg, 100 - pct) ?? last.loadKg : last.loadKg, reps: kindOf === 'drop' ? last.reps : Math.max(3, Math.round(last.reps / 3)), rir: null, warmup: false });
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
      if (nextIdx >= 0) setTimeout(() => setIndex(nextIdx), 350);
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
      else s.startRest(Math.max(5, Math.round(restLeft() + a.amount)), a.exerciseId, session.id);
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
  // Starts or stops the hold timer; stopping keeps the seconds held.
  const toggleHold = () => {
    if (draft.holdFrom) setDraft({ seconds: secondsSince(draft.holdFrom), holdFrom: undefined });
    else setDraft({ holdFrom: nowMs() });
  };

  const editSet = (set: WorkoutSet) => {
    setEditing(set.id);
    const sd = set.sides;
    s.patchSession(session.id, { drafts: { ...drafts, [key]: sd
      ? { kg: sd.l.kg, reps: sd.l.reps, repsR: sd.r.reps, kgR: sd.r.kg !== sd.l.kg ? sd.r.kg : undefined, rir: set.rir, rirUnknown: set.rirUnknown, warmup: set.warmup, implements: set.implements ?? 1, attachment: set.attachment }
      : { kg: set.loadKg, reps: set.reps, rir: set.rir, rirUnknown: set.rirUnknown, warmup: set.warmup, implements: set.implements ?? 1, attachment: set.attachment, ...(set.seconds !== undefined ? { seconds: set.seconds } : {}) } } });
  };

  const rows = Array.from({ length: Math.max(p?.sets ?? 0, doneWork.length) }, (_, i) => doneWork[i] ?? null);
  // Drops and rest-pause mini-sets under the working set they followed.
  const chains: Record<string, WorkoutSet[]> = {};
  { let owner: string | null = null; for (const x of done) { if (x.warmup) continue; if (!x.technique) owner = x.id; else if (owner) (chains[owner] ??= []).push(x); } }
  const lastStraight = doneWork[doneWork.length - 1];
  const warmups = done.filter((x) => x.warmup);

  return (
    <View style={{ flex: 1, backgroundColor: colors.black, paddingTop: insets.top }}>
      {/* Header */}
      <Row style={{ paddingHorizontal: space.lg, paddingVertical: space.sm, justifyContent: 'space-between' }}>
        <Press onPress={() => router.back()} style={styles.round} hitSlop={8} label="Close the workout"><Icon name="chevron.down" size={18} /></Press>
        {/* Takes only the room between the two buttons, so a long name is cut short and Finish stays on screen. */}
        <View style={{ alignItems: 'center', flex: 1, minWidth: 0, paddingHorizontal: space.sm }}>
          <T v="headline" numberOfLines={1} style={{ textAlign: 'center', alignSelf: 'stretch' }}>{session.name}</T>
          {/* The clock and the weight lifted so far, side by side. */}
          <Row gap={6} style={{ flexWrap: 'wrap', justifyContent: 'center' }}>
            <T v="footnote" color={colors.cyan} style={[type.num, { fontWeight: "600" }]}>{formatClock(elapsed)}</T>
            <T v="footnote" color={colors.faint}>·</T>
            <SessionVolume kg={volumeLoad(session.sets)} unit={unit} />
            {toGo > 0 && <T v="footnote" color={colors.faint}>· ≈ {Math.max(1, Math.round(toGo / 60))} min left</T>}
          </Row>
        </View>
        <Button small kind="lime" title="Finish" style={{ flexShrink: 0 }} onPress={() => router.push('/finish')} />
      </Row>

      {/* Short on time: the plan's optional exercises not started yet can be left out, with the time saved. */}
      {(() => {
        const optional = plan.filter((x, i) => x.priority === 'optional' && !setsOf(session, i).length);
        if (!optional.length) return null;
        const saves = Math.round(sessionLeft(optional, []) / 60);
        return (
          <Press haptic={false} onPress={() => confirmRemove(`Leave out ${optional.length} optional exercise${optional.length === 1 ? '' : 's'}?`, `${optional.map((x) => exercise(x.exerciseId)?.name ?? x.exerciseId).join(', ')}. About ${saves} min less. The plan marks them optional; they are kept in the record as skipped.`, 'Leave out', () => {
            const at = new Date().toISOString();
            const keep = plan.filter((x) => !optional.includes(x));
            s.patchSession(session.id, { plan: keep, skipped: [...(session.skipped ?? []), ...optional.map((x) => ({ id: keyOf(x), at, reason: 'short on time' }))] });
            setIndex(0);
          })} style={{ paddingHorizontal: space.lg, paddingBottom: space.xs }}>
            <T v="footnote" color={colors.cyan}>Short on time? Leave out {optional.length} optional · ≈{saves} min</T>
          </Press>
        );
      })()}

      {/* Progress across the whole session */}
      <View style={{ paddingHorizontal: space.lg, paddingBottom: space.sm }}>
        <View style={styles.progressTrack}>
          <View style={[styles.progressFill, { width: `${Math.min(100, timeShare * 100)}%`, transitionProperty: 'width', transitionDuration: 400 } as any]} />
        </View>
      </View>

      {/* Exercise strip: tap to open, hold for remove and move, or hold and drag to reorder. */}
      <ExerciseStrip session={session} index={index}
        onSelect={(i) => { setIndex(i); setEditing(null); setMoving(null); }}
        onMove={(from, to) => {
          const x = useStore.getState().sessions.find((y) => y.id === session.id);
          if (!x) return;
          const openNow = plan[idx] ? keyOf(plan[idx]) : undefined;
          const next = movePlan(x, from, to);
          // The open exercise stays open wherever it moved (kept in the same update, so the Lock Screen never shows another).
          s.patchSession(session.id, { ...next, ...(openNow ? { current: openNow } : {}) });
          const at = next.plan.findIndex((q) => keyOf(q) === openNow);
          if (at >= 0) setIndex(at);
        }}
        onRemove={(i) => {
          const x = plan[i];
          const n = setsOf(session, i).length;
          confirmRemove(`Remove ${exercise(x.exerciseId)?.name ?? x.exerciseId}?`, n ? `Its ${n} logged set${n === 1 ? '' : 's'} today are deleted with it.` : 'It is taken out of this workout only; the plan for other days is not changed.', 'Remove', () => {
            const y = useStore.getState().sessions.find((z) => z.id === session.id);
            if (!y) return;
            const openNow = plan[idx] ? keyOf(plan[idx]) : undefined;
            const next = dropFromPlan(y, i);
            const stay = next.plan.findIndex((q) => keyOf(q) === openNow);
            const open = next.plan[stay >= 0 ? stay : Math.min(i, next.plan.length - 1)];
            s.patchSession(session.id, { ...next, current: open ? keyOf(open) : undefined, skipped: [...(y.skipped ?? []), { id: keyOf(x), at: new Date().toISOString(), reason: 'removed during the workout' }] });
            setEditing(null);
            setMoving(null);
            const at = next.plan.findIndex((q) => keyOf(q) === openNow);
            setIndex(at >= 0 ? at : Math.min(i, Math.max(0, next.plan.length - 1)));
          });
        }}
        onAdd={() => router.push({ pathname: '/library', params: { pick: 'session' } })} />

      {!p || !ex ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.md }}>
          <T v="title">Add an exercise</T>
          <Button title="Browse exercises" icon="plus" onPress={() => router.push({ pathname: '/library', params: { pick: 'session' } })} />
        </View>
      ) : (
        <ScrollView ref={scroll} contentContainerStyle={{ padding: space.lg, paddingTop: 0, gap: space.lg, paddingBottom: 280 + insets.bottom }} keyboardShouldPersistTaps="handled">
          <Animated.View key={key + index} entering={reduced ? undefined : FadeIn.duration(180)} style={{ gap: space.lg }}>
            {/* A superset, giant set or circuit: its members side by side in order, this round's progress, and
                the short transition between them and the rest after the round. Tap a member to go to it. */}
            {p.superset && (() => {
              const g = session.groups?.find((x) => x.id === p.superset);
              const members = plan.map((x, i) => ({ x, i })).filter(({ x }) => x.superset === p.superset);
              if (members.length < 2) return null;
              const doneOf = (i: number) => straight(setsOf(session, i)).length;
              const rounds = g?.rounds ?? Math.max(...members.map(({ x }) => x.sets));
              const round = Math.min(rounds, Math.min(...members.map(({ i }) => doneOf(i))) + 1);
              const name = g?.type === 'giant' ? 'Giant set' : g?.type === 'circuit' ? 'Circuit' : 'Superset';
              // The rest the timer runs after the round (planV2.roundRest, as afterSet): the member that
              // finishes this round is the last one that still has a set in it.
              const finisher = [...members].reverse().find(({ x }) => x.sets >= round) ?? members[members.length - 1];
              const afterRound = roundRest(g, plan[finisher.i], round - 1);
              return (
                <View style={styles.group}>
                  {/* Name and round on one line, the rests under it: side by side they ran past the box. */}
                  <View style={{ gap: 1 }}>
                    <T v="caption" color={colors.lime} style={{ fontWeight: '700' }}>{name} {groupLabel(plan, p.superset!)} · round {round} of {rounds}</T>
                    <T v="footnote" color={colors.faint}>{g?.transitionSeconds ? `${g.transitionSeconds} s between · ` : ''}{formatClock(afterRound)} after the round</T>
                  </View>
                  <Row gap={4} style={{ alignItems: 'center' }}>
                    {members.map(({ x, i }, k) => {
                      const doneRound = doneOf(i) >= round;
                      const here = i === index;
                      const tint = here ? colors.cyan : doneRound ? colors.lime : colors.faint;
                      return (
                        <Row key={i} gap={4} style={{ flex: 1, alignItems: 'center' }}>
                          {k > 0 && <Icon name="chevron.right" size={10} color={colors.faint} />}
                          <Press haptic={false} onPress={() => setIndex(i)} label={`${groupLabel(plan, x.superset!)}${k + 1}: ${exercise(x.exerciseId)?.name ?? x.exerciseId}${doneRound ? ', done this round' : here ? ', now' : ''}`}
                            style={[styles.member, { borderColor: alpha(tint, here ? 0.9 : 0.3), backgroundColor: alpha(tint, here ? 0.12 : 0.04) }]}>
                            <Row gap={4} style={{ alignItems: 'center' }}>
                              <T v="caption" color={tint} style={{ fontWeight: '700', fontSize: 11 }}>{groupLabel(plan, x.superset!)}{k + 1}</T>
                              {doneRound && <Icon name="checkmark" size={10} color={colors.lime} />}
                            </Row>
                            <T v="footnote" color={here ? colors.text : colors.dim} numberOfLines={1}>{exercise(x.exerciseId)?.name ?? x.exerciseId}</T>
                          </Press>
                        </Row>
                      );
                    })}
                  </Row>
                </View>
              );
            })()}
            {/* Exercise hero */}
            <View>
              {/* The movement, square as the pictures are, and beside it the body it works. */}
              <Row gap={space.sm}>
                <ExerciseImage exercise={ex} style={{ width: hero, height: hero }} />
                <MusclePanel e={ex} attachment={attach} width={screenW - space.lg * 2 - space.sm - hero} height={hero} />
              </Row>
              <Row style={styles.heroBar}>
                <View style={{ flex: 1 }}>
                  <T v="title" numberOfLines={2}>{ex.name}{repeated ? <T v="headline" color={colors.faint}>  #{place + 1}</T> : null}</T>
                  <T v="label" color={colors.dim}>
                    {planLine(p)}
                  </T>
                  {(p.setup || p.notes || startSide) && (
                    <T v="footnote" color={colors.faint} numberOfLines={3}>{[startSide ? `Start with your ${startSide} side${p.unilateral!.sideRestSeconds ? ` · ${p.unilateral!.sideRestSeconds}s between sides` : ''}` : null, p.setup?.benchAngleDeg !== undefined ? `Bench ${p.setup.benchAngleDeg}°` : null, p.setup?.grip, p.setup?.equipmentProfileId, p.notes].filter(Boolean).join(' · ')}</T>
                  )}
                </View>
                <Press onPress={() => router.push({ pathname: '/prescription', params: { session: session.id, index } })} style={styles.round} hitSlop={4} label="Edit the sets"><Icon name="pencil" size={15} /></Press>
                <Press onPress={() => router.push({ pathname: '/swap', params: { session: session.id, index } })} style={styles.round} hitSlop={4} label="Swap the exercise"><Icon name="arrow.left.arrow.right" size={15} /></Press>
                <Press onPress={() => router.push(`/exercise/${ex.id}`)} style={styles.round} hitSlop={4} label="About the exercise"><Icon name="info.circle" size={16} /></Press>
              </Row>
            </View>

            {/* Your setup for this exercise (seat, pad, pulley, angle), kept for next time. */}
            {/* The machine it is done on: its weights set the steps, and only sets on it are compared. */}
            <Press haptic={false} onPress={() => router.push({ pathname: '/equipment', params: { exercise: p.exerciseId } })} label="Machine or equipment profile" style={{ marginTop: -space.sm }}>
              <Row gap={space.sm} style={[styles.machine, profile?.unavailable && { borderColor: alpha(colors.amber, 0.5) }]}>
                <Icon name="gearshape" size={13} color={profile ? (profile.unavailable ? colors.amber : colors.cyan) : colors.faint} />
                <T v="footnote" color={profile ? colors.text : colors.faint} style={{ flex: 1 }} numberOfLines={1}>
                  {profile ? `${profile.name}${profile.gym ? ` · ${profile.gym}` : ''}${profile.unavailable ? ' · unavailable: swap or pick another' : ''}` : 'Machine or equipment · set its weights'}
                </T>
                {profile && !profile.unavailable && <T v="caption" color={colors.faint} style={{ textTransform: 'none' }}>{Object.entries(profile.settings ?? {}).slice(0, 2).map(([k, v]) => `${k} ${v}`).join(' · ')}</T>}
                <Icon name="chevron.right" size={11} color={colors.faint} />
              </Row>
            </Press>

            <TextInput
              key={`setup-${p.exerciseId}`}
              placeholder="Your setup · seat, pad, pulley, angle"
              placeholderTextColor={colors.faint}
              defaultValue={s.setups[p.exerciseId] ?? ''}
              onEndEditing={(e) => s.set({ setups: { ...s.setups, [p.exerciseId]: e.nativeEvent.text.trim() } })}
              style={styles.setupNote}
            />

            {/* A coach rule from the plan: take it or leave it; either way it is kept with the session. */}
            {advice2 && (advice2.exerciseId === p.exerciseId || advice2.exerciseId === key) && (
              <Card style={{ gap: space.sm, borderColor: alpha(colors.cyan, 0.4) }}>
                <T v="caption" color={colors.faint} style={{ textTransform: 'none', letterSpacing: 0 }}>{advice2.source === 'app' ? 'App suggestion' : `Rule from your plan · ${advice2.rule}`}</T>
                <Row gap={space.sm}><Icon name="lightbulb" size={15} color={colors.cyan} /><T v="headline" style={{ flex: 1 }}>{advice2.text}</T></Row>
                <T v="footnote" color={colors.dim}>Because {advice2.why}.</T>
                {/* Exactly what changes if you take it. */}
                <T v="footnote" color={colors.text}>
                  {advice2.action === 'skipOptionalExtensions'
                    ? `Skips on ${ex.name}: ${Array.from({ length: Math.max(0, p.sets - doneWork.length) }, (_, k) => chainAt(p, doneWork.length + k).filter((x) => x.optional).map((x) => `${STEP_LABEL[x.kind].one} on set ${doneWork.length + k + 1}`)).flat().filter((x, i, a) => a.indexOf(x) === i).join(', ') || 'nothing optional is left'}. Required steps stay; other exercises are not touched.`
                    : advice2.action === 'addRestSeconds'
                      ? `Adds ${advice2.amount} s to ${draft.technique ? 'the normal rest after this chain (never to its pause)' : 'this rest only'}.`
                      : `Next set: ${formatWeight(draft.kg, unit)} → ${formatWeight(snap(draft.kg * (1 + (advice2.amount ?? 0) / 100)), unit)} ${unit}, this exercise only.`}
                </T>
                <Row gap={space.sm}>
                  <Button small kind="secondary" title="Not now" style={{ flex: 1 }} onPress={() => { answer(advice2, false); }} />
                  <Button small kind="primary" title="Do it" style={{ flex: 1 }} onPress={() => { answer(advice2, true); }} />
                </Row>
              </Card>
            )}

            {/* One suggestion: live from the latest rated set when there is one, else the double-progression rule. */}
            {aim ? (() => {
              const current = draft.warmup ? workingKg : draft.kg;
              const rirText = aim.from.rir! >= 5 ? '5+' : String(aim.from.rir);
              const source = aim.when === 'last' ? 'last time' : aim.from.warmup ? 'warm-up, just now' : 'just now';
              return (
                <Press onPress={() => setDraft(draft.warmup ? { workKg: aim.kg } : { kg: aim.kg })} haptic={aim.kg !== current} label="Use the suggested weight">
                  <Row gap={space.sm} style={{ padding: space.md, borderRadius: radius.md, backgroundColor: alpha(colors.cyan, 0.08), borderWidth: 0.5, borderColor: alpha(colors.cyan, 0.3) }}>
                    <Icon name={aim.kg > current ? 'arrow.up.right' : aim.kg < current ? 'arrow.down.right' : 'scope'} size={16} color={aim.kg > current ? colors.lime : colors.cyan} />
                    <View style={{ flex: 1 }}>
                      <T v="headline">{draft.warmup ? 'Working sets: ' : ''}{formatWeight(aim.kg, unit)} {unit}{draft.implements === 2 && (kind === 'dumbbell' || kind === 'kettlebell') ? ' each' : ''} <T v="footnote" color={colors.dim}>for {aim.reps} reps at RIR {rirNext}</T></T>
                      <T v="footnote" color={colors.faint}>From your {formatWeight(aim.from.loadKg, unit)} × {aim.from.reps} at RIR {rirText} · {source}</T>
                    </View>
                    {aim.kg !== current ? <T v="footnote" color={colors.cyan}>Use</T> : <Icon name="checkmark" size={14} color={colors.lime} />}
                  </Row>
                </Press>
              );
            })() : advice && (
              <Row gap={space.sm}>
                <Icon name={advice.kind === 'increase' ? 'arrow.up.right' : advice.kind === 'confirm' ? 'questionmark.circle' : 'wand.and.stars'} size={15} color={advice.kind === 'increase' ? colors.lime : advice.kind === 'confirm' ? colors.amber : colors.cyan} />
                <View style={{ flex: 1 }}>
                  <T v="label" color={colors.dim}>{advice.title}</T>
                  {/* Why this weight: last time's sets, reps and RIR, and the rule applied. */}
                  <T v="footnote" color={colors.faint}>{advice.basis}</T>
                </View>
                {/* A step bigger than the cap is only taken when you choose it. */}
                {advice.kind === 'confirm' && advice.nextKg !== null && draft.kg !== advice.nextKg && (
                  <Button small kind="secondary" title={`Use ${formatWeight(advice.nextKg, unit)}`} onPress={() => setDraft(draft.warmup ? { workKg: advice.nextKg! } : { kg: advice.nextKg! })} />
                )}
              </Row>
            )}

            {/* Sets */}
            <Card style={{ padding: 0, gap: 0 }}>
              <Row style={styles.setHead}>
                <T v="caption" color={colors.faint} style={{ width: 28 }}>Set</T>
                <T v="caption" color={colors.faint} style={{ flex: 1 }}>Previous</T>
                <T v="caption" color={colors.faint} style={{ width: 92, textAlign: 'right' }}>{unit} × reps</T>
                <T v="caption" color={colors.faint} style={{ width: 40, textAlign: 'right' }}>RIR</T>
                <View style={{ width: 34 }} />
              </Row>
              {warmups.map((w, wi) => (
                <Press key={w.id} onPress={() => editSet(w)} haptic={false}>
                  <Row style={[styles.setRow, editing === w.id && styles.setEditing]}>
                    <T v="label" color={colors.amber} style={{ width: 28, fontWeight: '700' }}>W{wi + 1}</T>
                    <T v="label" color={colors.faint} style={{ flex: 1 }}>Warm-up</T>
                    <T v="headline" style={[type.num, { width: 92, textAlign: 'right' }]}>{w.implements === 2 ? '2×' : ''}{weightText(w)} × {repsText(w)}</T>
                    <T v="label" color={colors.dim} style={[type.num, { width: 40, textAlign: 'right' }]}>{w.rir === null ? '' : w.rir >= 5 ? '5+' : w.rir}</T>
                    <Press onPress={() => s.deleteSet(session.id, w.id)} style={{ width: 34, alignItems: 'flex-end' }}><Icon name="xmark" size={12} color={colors.faint} /></Press>
                  </Row>
                </Press>
              ))}
              {ramp.slice(warmLogged).map((w, k) => {
                const on = k === 0 && draft.warmup;
                return (
                  <Press key={`pw${warmLogged + k}`} haptic={false} onPress={() => setDraft({ warmup: true, workKg: draft.warmup ? draft.workKg : draft.kg, kg: w.kg, reps: w.reps })}>
                    <Row style={[styles.setRow, on && { backgroundColor: alpha(colors.amber, 0.08) }]}>
                      <T v="label" color={colors.amber} style={{ width: 28, fontWeight: '700' }}>W{warmLogged + k + 1}</T>
                      <T v="label" color={colors.faint} style={{ flex: 1 }}>Warm-up · {Math.round(w.share * 100)}%</T>
                      <T v="headline" color={on ? colors.text : colors.faint} style={[type.num, { width: 92, textAlign: 'right' }]}>{formatWeight(w.kg, unit)} × {w.reps}</T>
                      <View style={{ width: 40 }} />
                      <View style={{ width: 34, alignItems: 'flex-end' }}>
                        <View style={[styles.check, { backgroundColor: 'transparent', borderWidth: 1.5, borderColor: on ? colors.amber : colors.hairlineStrong }]} />
                      </View>
                    </Row>
                  </Press>
                );
              })}
              {rows.map((set, i) => {
                const pv = prev[i];
                const next = !set && i === doneWork.length && !draft.warmup;
                // Plan v2 sets each have their own target: shown above the set when they differ.
                const t = p.setPlan?.[i];
                const varied = !!p.setPlan && p.setPlan.some((x) => x.kind !== 'working' || x.minReps !== p.setPlan![0].minReps || x.maxReps !== p.setPlan![0].maxReps || x.rir !== p.setPlan![0].rir || x.load.mode === 'relative' || !!x.extensions?.length || !!x.tempo || !!x.hold || !!x.rom);
                const rowKg = !set && !next && t && t.load.mode !== 'auto' ? plannedLoad(p, i, doneWork, null).kg : null;
                return (
                  <Animated.View key={set?.id ?? `p${i}`} layout={reduced ? undefined : LinearTransition.duration(200)}>
                    {varied && t && (
                      <T v="caption" color={next ? colors.cyan : colors.faint} style={{ paddingLeft: space.lg, paddingTop: 6, textTransform: 'none', letterSpacing: 0 }}>
                        {t.kind === 'topSet' ? 'Top set' : t.kind === 'backOff' ? `Back-off ${p.setPlan!.slice(0, i + 1).filter((x) => x.kind === 'backOff').length}` : `Set ${i + 1}`} · {t.hold ? `hold ${t.hold.minSeconds === t.hold.maxSeconds ? t.hold.minSeconds : `${t.hold.minSeconds}–${t.hold.maxSeconds}`} s` : `${t.minReps === t.maxReps ? t.minReps : `${t.minReps}–${t.maxReps}`} reps`} · target RIR {t.rir}{t.tempo ? ` · tempo ${t.tempo}` : ''}{t.rom ? ' · lengthened partials' : ''}{t.load.mode === 'relative' ? (() => { const j = p.setPlan!.findIndex((x) => x.id === (t.load as { ref: string }).ref); return ` · ${t.load.percent}% of ${p.setPlan![j]?.kind === 'topSet' ? 'the top set' : `set ${j + 1}`}${doneWork[j] ? '' : ' (provisional)'}`; })() : ''}
                      </T>
                    )}
                    <Press onPress={() => set && editSet(set)} haptic={false} disabled={!set}
                      label={`Set ${i + 1}${t ? `, ${t.kind === 'topSet' ? 'top set' : t.kind === 'backOff' ? 'back-off' : 'working'}` : ''}${set ? `, done: ${weightText(set)} ${unit} × ${set.seconds !== undefined ? `${set.seconds} seconds` : `${set.reps} reps`}, RIR ${set.rir ?? (set.rirUnknown ? 'not assessed' : 'not rated')}` : next ? ', next' : ', to do'}`}>
                      <Row style={[styles.setRow, next && styles.setNext, editing === set?.id && styles.setEditing]}>
                        {/* TOP and BO1, BO2 for top and back-off sets; the set's number otherwise. */}
                        <T v="label" color={t?.kind === 'topSet' ? colors.lime : next ? colors.cyan : colors.dim} style={{ width: 36, fontWeight: '700' }} numberOfLines={1}>{t?.kind === 'topSet' ? 'TOP' : t?.kind === 'backOff' ? `BO${p.setPlan!.slice(0, i + 1).filter((x) => x.kind === 'backOff').length}` : i + 1}</T>
                        <T v="label" color={colors.faint} style={[type.num, { flex: 1 }]}>{pv ? `${weightText(pv)}×${repsText(pv)}` : '—'}</T>
                        <T v="headline" color={set ? colors.text : colors.faint} style={[type.num, { width: 92, textAlign: 'right' }]}>
                          {set ? `${set.implements === 2 ? '2×' : ''}${weightText(set)} × ${set.seconds !== undefined ? `${set.seconds}s` : repsText(set)}` : `${draft.implements === 2 && (kind === 'dumbbell' || kind === 'kettlebell') ? '2×' : ''}${kgText((rowKg !== null ? snap(rowKg) : workingKg) + bodyNow)}${next && split ? `|${kgText(right.kg + bodyNow)}` : ''} × ${t?.hold ? `${next ? draft.seconds ?? t.hold.minSeconds : t.hold.minSeconds}s` : next ? (oneSide ? `${left.reps}|${right.reps}` : draft.reps) : pv ? repsText(pv) : p.maxReps}`}
                        </T>
                        <T v="label" color={colors.dim} style={[type.num, { width: 40, textAlign: 'right' }]}>{set ? set.rir ?? (set.rirUnknown ? '?' : '—') : ''}</T>
                        <View style={{ width: 34, alignItems: 'flex-end' }}>
                          {set ? (
                            <Animated.View entering={reduced ? undefined : ZoomIn.duration(220)} style={styles.check}><Icon name="checkmark" size={12} color={colors.black} /></Animated.View>
                          ) : (
                            <View style={[styles.check, { backgroundColor: 'transparent', borderWidth: 1.5, borderColor: next ? colors.cyan : colors.hairlineStrong }]} />
                          )}
                        </View>
                      </Row>
                    </Press>
                    {/* The chain after this set: each drop lighter, each mini-set after a short pause. */}
                    {set && (chains[set.id] ?? []).map((c, k) => (
                      <Press key={c.id} onPress={() => editSet(c)} haptic={false}>
                        <Row style={[styles.setRow, styles.chainRow, editing === c.id && styles.setEditing, { paddingLeft: space.md + 10 * (k + 1) }]}>
                          <Icon name="arrow.turn.down.right" size={12} color={colors.amber} />
                          <T v="label" color={colors.dim} style={{ flex: 1 }} numberOfLines={1}>{stepRowName(c.technique, k + 1)}{c.variant ? ` · ${c.variant}` : ''}</T>
                          <T v="headline" style={[type.num, { width: 92, textAlign: 'right' }]}>{c.implements === 2 ? '2×' : ''}{weightText(c)} × {repsText(c)}</T>
                          <T v="label" color={colors.dim} style={[type.num, { width: 40, textAlign: 'right' }]}>{c.rir ?? '—'}</T>
                          <Press onPress={() => s.deleteSet(session.id, c.id)} style={{ width: 34, alignItems: 'flex-end' }}><Icon name="xmark" size={12} color={colors.faint} /></Press>
                        </Row>
                      </Press>
                    ))}
                    {/* The steps still to come on this set, as connected cards: visible from the start, locked until
                        the set is done, then the next one is live. Weights follow the set (provisional until it is done). */}
                    {(() => {
                      const plan = chainAt(p, i);
                      if (!plan.length) return null; // shown during warm-ups too: what the set holds is clear before it starts
                      const logged = set ? chains[set.id]?.length ?? 0 : 0;
                      const live = !!set && set.id === lastStraight?.id && !!draft.technique && !editing && (draft.chainOf ?? i) === i;
                      const from = live ? (draft.step ?? 1) - 1 : logged;
                      // Skipped steps of this set (a skip, a stop rule) are not shown as still to come.
                      const skippedIds = new Set((session.skipped ?? []).map((x) => x.id));
                      const left = plan.slice(from).filter((e, k) => !(k > 0 || !live ? skippedIds.has(e.id) : false));
                      if (!left.length || (set && !live && set.id !== lastStraight?.id)) return null;
                      if (set && !live && logged >= plan.length) return null;
                      // The weight each step starts from: the set's (done, else as it stands), then step by step.
                      let w = live ? draft.kg : set ? (chains[set.id]?.slice(-1)[0]?.loadKg ?? set.loadKg) : rowKg !== null ? snap(rowKg) : next ? draft.kg : workingKg;
                      const lastDone = done[done.length - 1]?.loadKg ?? Infinity;
                      const w0 = w;
                      const cards: { e: (typeof plan)[number]; kg: number; n: number; state: 'live' | 'locked' | 'next' }[] = [];
                      left.forEach((e, k) => {
                        if (!(live && k === 0)) w = stepWeight(w, e, snap, stepAt(w)) ?? w;
                        cards.push({ e, kg: w, n: from + k + 1, state: live && k === 0 ? 'live' : set ? 'next' : 'locked' });
                      });
                      // A written series (myo-reps, cluster bouts) shows as one card with its count.
                      const shown = cards.filter((c, k) => !c.e.series || k === 0 || cards[k - 1].e.series?.id !== c.e.series.id);
                      // The chain, read at a glance: a map of the whole set (the set, each step, the rest after),
                      // then one slim card per step still to do: its badge, its weight with a bar against the
                      // set's weight (a drop reads as a staircase), and three stat tiles: reps, RIR, pause.
                      const setKgNow = set ? set.loadKg : w0;
                      const nothingLighter = cards[0]?.state === 'live' && cards[0].e.kind === 'drop' && lastDone <= draft.kg;
                      const tintOf = (state: 'live' | 'locked' | 'next') => (state === 'live' ? colors.cyan : state === 'next' ? colors.amber : colors.steel);
                      const nodes = plan.filter((e, k) => !e.series || k === 0 || plan[k - 1].series?.id !== e.series.id);
                      return (
                        <View style={styles.chainWrap}>
                          <View style={styles.chainMap} accessible accessibilityLabel={`Set ${i + 1}, then ${nodes.map((e) => STEP_LABEL[e.kind].name).join(', ')}, then ${formatClock(targetAt(p, i).restSeconds)} rest`}>
                            <View style={[styles.mapDot, { backgroundColor: set ? colors.lime : 'transparent', borderColor: set ? colors.lime : colors.hairlineStrong }]}>
                              <T v="caption" color={set ? colors.black : colors.dim} style={styles.mapText}>{i + 1}</T>
                            </View>
                            {nodes.map((e) => {
                              const k = plan.indexOf(e);
                              // A written series (myo-reps, cluster bouts) is one dot over all its mini-sets.
                              const end = e.series ? k + plan.filter((x) => x.series?.id === e.series!.id).length - 1 : k;
                              const doneStep = end < from;
                              const now = live && from >= k && from <= end;
                              const c = now ? colors.cyan : doneStep ? colors.lime : set ? colors.amber : colors.steel;
                              return (
                                <Row key={e.id} style={{ alignItems: 'center', flex: 1 }}>
                                  <View style={[styles.mapLine, { backgroundColor: doneStep || now ? c : set ? alpha(colors.amber, 0.5) : colors.hairlineStrong }]} />
                                  <View style={[styles.mapDot, { borderColor: c, backgroundColor: doneStep ? c : now ? alpha(c, 0.25) : 'transparent' }, e.optional && !doneStep && styles.dashed]}>
                                    <T v="caption" color={doneStep ? colors.black : c} style={styles.mapText}>{STEP_LABEL[e.kind].short}{k + 1}{end > k ? `–${end + 1}` : ''}</T>
                                  </View>
                                </Row>
                              );
                            })}
                            <View style={[styles.mapLine, { backgroundColor: colors.hairlineStrong }]} />
                            <Row gap={3} style={styles.mapRest}>
                              <Icon name="timer" size={11} color={colors.dim} />
                              <T v="caption" color={colors.dim} style={[styles.mapText, type.num]}>{formatClock(targetAt(p, i).restSeconds)}</T>
                            </Row>
                          </View>
                          {shown.map((c) => {
                            const e = c.e;
                            const count = e.series ? cards.filter((x) => x.e.series?.id === e.series!.id).length : 1;
                            const tint = tintOf(c.state);
                            const pct = setKgNow > 0 ? Math.max(8, Math.min(100, Math.round((c.kg / setKgNow) * 100))) : 100;
                            const change = e.loadPercent !== undefined && e.loadPercent < 100 ? `−${100 - e.loadPercent}%` : 'same';
                            return (
                              <View key={e.id} style={{ flexDirection: 'row', alignItems: 'stretch' }} accessible accessibilityLabel={`${STEP_LABEL[e.kind].name}${count > 1 ? ` times ${count}` : ''}: ${formatWeight(c.kg, unit)} ${unit}, up to ${e.maxReps} reps, RIR ${e.rir}, ${e.restBeforeSeconds ? `${e.restBeforeSeconds} seconds pause before` : 'no rest before'}${e.optional ? ', optional' : ''}${c.state === 'locked' ? ', after the set' : c.state === 'live' ? ', now' : ''}`}>
                                <View style={[styles.connector, { borderColor: alpha(tint, 0.6) }]} />
                                <View style={[styles.stepCard, { borderColor: alpha(tint, c.state === 'live' ? 0.95 : 0.35), backgroundColor: alpha(tint, c.state === 'live' ? 0.12 : 0.04) }, e.optional && c.state !== 'live' && styles.dashed]}>
                                  <View style={[styles.badge, { backgroundColor: alpha(tint, c.state === 'live' ? 0.3 : 0.14) }]}>
                                    <T v="caption" color={c.state === 'live' ? colors.text : tint} style={{ fontWeight: '800', fontSize: 12, letterSpacing: 0 }}>{STEP_LABEL[e.kind].short}{e.series ? `${c.n}${count > 1 ? `–${c.n + count - 1}` : ''}` : c.n}</T>
                                  </View>
                                  <View style={{ flex: 1, gap: 4 }}>
                                    <Row gap={6} style={{ alignItems: 'center' }}>
                                      <T v="headline" style={[type.num, c.state === 'locked' && { color: colors.dim }]} numberOfLines={1}>{e.kind === 'mechanicalDrop' && e.variant ? `${e.variant[0].toUpperCase()}${e.variant.slice(1)} · ` : ''}{kgText(c.kg + bodyNow)}{kind === 'bodyweight' && c.kg + bodyNow <= 0 ? '' : ` ${unit}`}</T>
                                      <View style={[styles.delta, { backgroundColor: alpha(tint, 0.14) }]}>
                                        {change !== 'same' && <Icon name="arrow.down.right" size={9} color={tint} />}
                                        <T v="caption" color={tint} style={{ fontSize: 10, letterSpacing: 0 }}>{change}</T>
                                      </View>
                                      {c.state === 'live' ? <T v="caption" color={colors.cyan} style={{ fontSize: 10 }}>● Now</T> : c.state === 'locked' ? <Icon name="lock" size={10} color={colors.faint} /> : null}
                                    </Row>
                                    <View style={styles.weightTrack}><View style={{ width: `${pct}%`, height: '100%', borderRadius: 2, backgroundColor: alpha(tint, c.state === 'locked' ? 0.4 : 0.85) }} /></View>
                                    <T v="caption" color={colors.faint} style={{ fontSize: 10, textTransform: 'none', letterSpacing: 0 }} numberOfLines={1}>
                                      {STEP_LABEL[e.kind].name}{count > 1 ? ` × ${count}` : ''}{e.optional ? ' · optional' : ''}{c.state === 'locked' ? ' · provisional' : ''}
                                    </T>
                                  </View>
                                  {[[`≤${e.maxReps}`, count > 1 ? 'reps each' : 'reps'], [String(e.rir), 'RIR'], [e.restBeforeSeconds ? `${e.restBeforeSeconds}s` : '0s', 'pause']].map(([v, l]) => (
                                    <View key={l} style={styles.stat}>
                                      <T v="headline" style={[type.num, { fontSize: 15 }, c.state === 'locked' && { color: colors.dim }]}>{v}</T>
                                      <T v="caption" color={colors.faint} style={{ fontSize: 9, letterSpacing: 0.2 }}>{l}</T>
                                    </View>
                                  ))}
                                </View>
                              </View>
                            );
                          })}
                          {nothingLighter && <T v="footnote" color={colors.amber} style={{ paddingLeft: 20 }}>Nothing lighter here: set a weight or skip</T>}
                        </View>
                      );
                    })()}
                  </Animated.View>
                );
              })}
              {/* Wraps to a second line on a narrow screen or a long row, never past the card's edge. */}
              <Row style={{ justifyContent: 'center', padding: space.sm, flexWrap: 'wrap', rowGap: space.sm, columnGap: space.lg }}>
                <Press onPress={() => s.patchPlan(session.id, idx, { sets: p.sets + 1 })} haptic hitSlop={12} label="Add a set"><Row gap={4}><Icon name="plus" size={13} color={colors.cyan} /><T v="label" color={colors.cyan}>Set</T></Row></Press>
                {p.sets > 1 && p.sets > doneWork.length && (
                  <Press onPress={() => s.patchPlan(session.id, idx, { sets: p.sets - 1 })} hitSlop={12} label="Remove a set"><Row gap={4}><Icon name="minus" size={13} color={colors.dim} /><T v="label" color={colors.dim}>Set</T></Row></Press>
                )}
                {editing && (
                  <Press onPress={() => { s.deleteSet(session.id, editing); setEditing(null); }}><Row gap={4}><Icon name="trash" size={13} color={colors.red} /><T v="label" color={colors.red}>Delete</T></Row></Press>
                )}
                {lastStraight && !draft.technique && !editing && kind !== 'bodyweight' && (
                  <Press onPress={() => startDrop('drop')} hitSlop={12}><Row gap={4}><Icon name="arrow.down.right" size={13} color={colors.cyan} /><T v="label" color={colors.cyan}>{STEP_LABEL.drop.name}</T></Row></Press>
                )}
                {lastStraight && !draft.technique && !editing && (
                  <Press onPress={() => startDrop('restPause')} hitSlop={12}><Row gap={4}><Icon name="pause.circle" size={13} color={colors.cyan} /><T v="label" color={colors.cyan}>{STEP_LABEL.restPause.name}</T></Row></Press>
                )}
                {draft.technique && !editing && (
                  <Press onPress={skipStep} hitSlop={12}>
                    <Row gap={4}><Icon name="forward.end" size={13} color={colors.dim} /><T v="label" color={colors.dim}>Skip step</T></Row>
                  </Press>
                )}
                {draft.technique && !editing && (
                  <Press onPress={() => endChain(draft, true)} hitSlop={12}>
                    <Row gap={4}><Icon name="xmark" size={13} color={colors.dim} /><T v="label" color={colors.dim}>End chain</T></Row>
                  </Press>
                )}
                {done.length > 0 && plan.length > 1 && (
                  <Press onPress={() => setMoving(moving ? null : editing ? 'one' : 'all')}>
                    <Row gap={4}><Icon name="arrow.turn.down.right" size={13} color={colors.cyan} /><T v="label" color={colors.cyan}>{editing ? 'Move set' : 'Move sets'}</T></Row>
                  </Press>
                )}
              </Row>
              {/* Logged on the wrong exercise: pick the right one; times, rests, weights and reps go along. */}
              {moving && (
                <Animated.View entering={reduced ? undefined : FadeIn.duration(160)} style={{ padding: space.md, paddingTop: 0, gap: space.sm }}>
                  <T v="footnote" color={colors.dim}>
                    {moving === 'one' ? 'Move this set to:' : `Move all ${done.length} sets of ${ex.name} (warm-ups included) to:`}
                  </T>
                  {plan.map((x, i) => ({ x, i })).filter(({ i }) => i !== idx).map(({ x, i }) => (
                    <Press key={`${keyOf(x)}-${i}`} onPress={() => {
                      s.moveSets(session.id, moving === 'one' && editing ? [editing] : done.map((y) => y.id), x.exerciseId, x.occurrence);
                      setMoving(null);
                      setEditing(null);
                      setIndex(i);
                    }} style={styles.moveTo}>
                      <Row gap={space.sm}>
                        <Icon name="arrow.right" size={12} color={colors.cyan} />
                        <T v="label" style={{ flex: 1 }} numberOfLines={1}>{exercise(x.exerciseId)?.name ?? x.exerciseId}{ordinal(plan, i) ? ` #${ordinal(plan, i) + 1}` : ''}</T>
                        <T v="caption" color={colors.faint}>{straight(setsOf(session, i)).length}/{x.sets}</T>
                      </Row>
                    </Press>
                  ))}
                  <T v="footnote" color={colors.faint}>Not in the list? Add the exercise with + Add at the top, then move.</T>
                </Animated.View>
              )}
            </Card>

            {/* Load + reps + effort */}
            <Card style={{ gap: space.xl }}>
              {attach && <AttachmentPicker value={attach} onChange={(id) => setDraft({ attachment: id })} />}
              <WeightControl kg={settingRight ? right.kg : draft.kg} onChange={(kg) => setDraft(settingRight ? { kgR: kg } : { kg })} unit={unit} onUnit={(u) => s.setProfile({ unit: u })} kind={kind} pulse={pulse}
                body={kind === 'bodyweight' ? { share: share?.share ?? null, weightKg: weighed, band: ex.equipment === 'band' } : undefined}
                count={draft.implements} onCount={(n) => setDraft({ implements: n })} motion={motionFor(ex.name, ex.group)} profile={profile} />
              <Divider />
              {holding ? (
                // A timed hold: start and stop the timer, or set the seconds by hand.
                <Row gap={space.md} style={{ alignItems: 'center' }}>
                  <Stepper label="Seconds" value={draft.holdFrom ? secondsSince(draft.holdFrom) : draft.seconds ?? 0} onChange={(seconds) => setDraft({ seconds, holdFrom: undefined })} min={0} max={600} big />
                  <Button small kind={draft.holdFrom ? 'lime' : 'secondary'} icon={draft.holdFrom ? 'stop.fill' : 'play.fill'} title={draft.holdFrom ? 'Stop' : 'Start hold'} onPress={toggleHold} />
                </Row>
              ) : (
                <Row>
                  {!oneSide && <Stepper label="Reps" value={draft.reps} onChange={(reps) => setDraft({ reps })} min={0} max={100} big />}
                </Row>
              )}
              {oneSide && (
                // One side at a time: reps for each; the same weight for both, or each its own (tap a side,
                // then set its weight above).
                <View style={{ gap: space.sm }}>
                  <Row style={{ justifyContent: 'space-between' }}>
                    <T v="caption" color={colors.faint}>Each side</T>
                    <Segmented<'same' | 'own'> style={{ width: 210 }} value={split ? 'own' : 'same'}
                      options={[{ value: 'same', label: 'Same weight' }, { value: 'own', label: 'Each its own' }]}
                      onChange={(v) => setDraft(v === 'own' ? { kgR: draft.kg, side: 'r' } : { kgR: undefined, side: undefined })} />
                  </Row>
                  <Row gap={space.sm} style={{ alignItems: 'stretch' }}>
                    {(['l', 'r'] as const).map((k) => {
                      const on = split && (draft.side ?? 'l') === k;
                      const v = k === 'l' ? left : right;
                      return (
                        <View key={k} style={[styles.side, on && styles.sideOn]}>
                          {/* The side's name and weight: tapped, the weight control above sets this side. */}
                          <Press onPress={() => split && setDraft({ side: k })} haptic={split} label={k === 'l' ? 'Left side' : 'Right side'} hitSlop={6}>
                            <Row style={{ justifyContent: 'space-between' }}>
                              <T v="caption" color={on ? colors.cyan : colors.faint}>{k === 'l' ? 'Left' : 'Right'}</T>
                              <T v="label" color={on ? colors.cyan : colors.dim} style={type.num}>{kgText(v.kg + bodyNow)}{kind === 'bodyweight' && v.kg + bodyNow <= 0 ? '' : ` ${unit}`}</T>
                            </Row>
                          </Press>
                          <Stepper label="Reps" value={v.reps} min={0} max={100}
                            onChange={(n) => setDraft(k === 'l' ? { reps: n, repsR: draft.repsR ?? draft.reps } : { repsR: n })} />
                        </View>
                      );
                    })}
                  </Row>
                  {split && <T v="footnote" color={colors.faint}>Tap Left or Right, then set the weight for that side above.</T>}
                  {/* The plan's rest between sides, on the same timer as any rest. */}
                  {!!p.unilateral?.sideRestSeconds && (
                    <Press onPress={() => s.startRest(p.unilateral!.sideRestSeconds, p.exerciseId, session.id)} hitSlop={10} label="Start the rest between sides">
                      <Row gap={4}><Icon name="timer" size={13} color={colors.cyan} /><T v="label" color={colors.cyan}>Rest between sides · {p.unilateral.sideRestSeconds}s</T></Row>
                    </Press>
                  )}
                </View>
              )}
              <View style={{ gap: space.sm }}>
                <Row style={{ justifyContent: 'space-between' }}>
                  <T v="caption" color={colors.faint}>Reps in reserve</T>
                  <T v="caption" color={colors.cyan}>{draft.rir === null ? (draft.rirUnknown ? 'Not assessed' : 'Not rated') : `RPE ${rirToRpe(draft.rir) ?? '≤5'}`}</T>
                </Row>
                {/* What was left in reserve, as you judge it; "?" logs it as not assessed. The plan's RIR is never filled in for you. */}
                <Row gap={6}>
                  {[0, 1, 2, 3, 4, 5].map((r) => (
                    <Press key={r} onPress={() => setDraft({ rir: draft.rir === r ? null : r, rirUnknown: undefined })} style={[styles.rir, draft.rir === r && styles.rirOn]} label={`${r === 5 ? '5 or more' : r} reps in reserve`}>
                      <T v="headline" color={draft.rir === r ? colors.black : colors.text}>{r === 5 ? '5+' : r}</T>
                    </Press>
                  ))}
                  <Press onPress={() => setDraft({ rir: null, rirUnknown: !draft.rirUnknown })} style={[styles.rir, draft.rirUnknown && draft.rir === null && styles.rirUnknown]} label="Not assessed">
                    <T v="headline" color={draft.rirUnknown && draft.rir === null ? colors.text : colors.dim}>?</T>
                  </Press>
                </Row>
              </View>
              <Row>
                <Press onPress={() => (draft.warmup
                  ? setDraft({ warmup: false, kg: draft.workKg ?? draft.kg, reps: workReps, workKg: undefined })
                  : setDraft({ warmup: true, workKg: draft.kg, kg: ramp[warmLogged]?.kg ?? snap(draft.kg * 0.5), reps: ramp[warmLogged]?.reps ?? 8 }))} style={[styles.toggle, draft.warmup && { borderColor: colors.amber, backgroundColor: alpha(colors.amber, 0.12) }]}>
                  <T v="label" color={draft.warmup ? colors.amber : colors.dim}>Warm-up set</T>
                </Press>
              </Row>
            </Card>

            <EffortNumbers sets={doneWork} draft={draft} unit={unit} body={bodyKg(ex, weighed)} bodyweight={!!bodyShare(ex)} holding={holding} />

            <TextInput
              placeholder="Notes"
              placeholderTextColor={colors.faint}
              defaultValue={session.notes}
              onEndEditing={(e) => s.patchSession(session.id, { notes: e.nativeEvent.text })}
              multiline
              style={styles.notes}
            />
          </Animated.View>
        </ScrollView>
      )}

      {/* Dock: rest timer + main action */}
      {p && (
        <View style={[styles.dock, { paddingBottom: insets.bottom + space.sm }]}>
          <RestBar />
          <Button
            title={editing ? 'Save changes' : draft.technique ? `Log ${STEP_LABEL[draft.technique].one} ${draft.step ?? 1} of ${draft.count ?? 1}` : draft.warmup ? 'Log warm-up' : `${holding ? 'Complete hold' : 'Complete set'} ${Math.min(doneWork.length + 1, Math.max(p.sets, doneWork.length + 1))}`}
            icon="checkmark"
            kind={doneWork.length >= p.sets && !editing ? 'secondary' : 'primary'}
            onPress={complete}
          />
        </View>
      )}
    </View>
  );
}

/** The calculations behind the set, shown plainly. */
function EffortNumbers({ sets, draft, unit, body, bodyweight, holding }: { sets: WorkoutSet[]; draft: Draft; unit: 'kg' | 'lb'; body: number | null; bodyweight: boolean; holding: boolean }) {
  const [open, setOpen] = useState(false);
  // The set as it would be logged (both dumbbells, the body weight a bodyweight exercise moves), so the
  // estimate here is the one every other screen shows (calc.estimateOf).
  // A warm-up, a step or a hold gets no estimate, as when logged.
  const set: WorkoutSet = { id: 'draft', exerciseId: '', reps: draft.reps, loadKg: draft.kg, implements: draft.implements, ...(body !== null ? { bodyKg: body } : {}), rir: draft.rir, warmup: draft.warmup, ...(draft.technique ? { technique: draft.technique } : {}), ...(holding ? { seconds: draft.seconds ?? 0 } : {}), completedAt: '', restSeconds: null };
  const est = estimateOf(set);
  // The effort-adjusted figure only where the estimate itself applies (not for warm-ups, steps or holds).
  const estRir = est === null ? null : e1rmWithRir(totalLoad(set), draft.reps, draft.rir);
  const drop = repDrop(sets);
  const fi = fatigueIndex(sets);
  const vol = volumeLoad(sets);
  const rests = sets.map((x) => x.restSeconds).filter((x): x is number => x !== null);
  const items: [string, string, string?][] = [
    ['e1RM', est ? `${formatWeight(est, unit)} ${unit}` : '—', draft.warmup || draft.technique || holding ? 'No estimate for warm-ups, steps or holds' : body !== null ? 'Epley on the body weight moved plus any added load, up to 10 reps' : bodyweight ? 'No body weight logged: the added load only' : draft.implements === 2 ? 'Epley on the total of both dumbbells' : 'Epley: load × (1 + reps/30), up to 10 reps'],
    ['e1RM with RIR', estRir ? `${formatWeight(estRir, unit)} ${unit}` : '—', 'Uses reps + reps in reserve'],
    ['RPE', draft.rir === null ? '—' : String(rirToRpe(draft.rir) ?? '≤5'), 'RPE = 10 − RIR'],
    ['Volume', `${Math.round(toDisplay(vol, unit)).toLocaleString()} ${unit}`, 'Working sets: total load × reps (both dumbbells counted)'],
    ['Rep drop', drop ? `${Math.round(drop.percent)}%` : '—', 'First to last set at the same load'],
    ['Fatigue index', fi === null ? '—' : `${Math.round(fi)}%`, 'Best set volume to last set volume'],
    ['Avg rest', rests.length ? formatClock(rests.reduce((a, b) => a + b, 0) / rests.length) : '—', 'Measured between logged sets'],
  ];
  return (
    <Card style={{ gap: space.sm }}>
      <Press onPress={() => setOpen(!open)} haptic={false}>
        <Row style={{ justifyContent: 'space-between' }}>
          <Row gap={space.sm}><Icon name="chart.bar.fill" size={15} color={colors.cyan} /><T v="headline">Numbers</T></Row>
          <Row gap={space.md}>
            <T v="label" color={colors.dim} style={type.num}>{est ? `e1RM ${formatWeight(est, unit)}` : ''}{drop ? ` · ${Math.round(drop.percent)}%` : ''}</T>
            <Icon name="chevron.down" size={13} color={colors.faint} style={{ transform: [{ rotate: open ? '180deg' : '0deg' }] }} />
          </Row>
        </Row>
      </Press>
      {open && (
        <Animated.View entering={FadeIn.duration(180)} style={{ gap: 2 }}>
          {items.map(([k, v, why]) => (
            <Row key={k} style={{ paddingVertical: 7, alignItems: 'flex-start' }}>
              <View style={{ flex: 1 }}>
                <T v="label">{k}</T>
                {why && <T v="caption" color={colors.faint} style={{ textTransform: 'none', letterSpacing: 0, fontWeight: '400' }}>{why}</T>}
              </View>
              <T v="headline" color={colors.cyan} style={type.num}>{v}</T>
            </Row>
          ))}
        </Animated.View>
      )}
    </Card>
  );
}

/** The plan line under an exercise: "3 × 8–12 · RIR 2 · rest 2:00", or for sets written out one by one
 * "Top 6–8 @1 · 2 back-off 8–12 @2 · rest 3:00". */
function planLine(p: import('../src/domain/types').Prescription) {
  const range = (a: number, b: number) => (a === b ? `${a}` : `${a}–${b}`);
  const first = p.setPlan?.[0];
  if (first?.hold && p.setPlan!.every((x) => x.hold && x.hold.minSeconds === first.hold!.minSeconds && x.hold.maxSeconds === first.hold!.maxSeconds))
    return `${p.sets} × ${range(first.hold.minSeconds, first.hold.maxSeconds)} s hold · rest ${formatClock(p.restSeconds)}`;
  if (!p.setPlan || p.setPlan.every((x) => x.kind === 'working' && !x.hold && x.minReps === p.minReps && x.maxReps === p.maxReps && x.rir === p.rir && x.load.mode !== 'relative'))
    return `${p.sets} × ${range(p.minReps, p.maxReps)} · RIR ${p.rir}${first?.tempo && p.setPlan!.every((x) => x.tempo === first.tempo) ? ` · tempo ${first.tempo}` : ''} · rest ${formatClock(p.restSeconds)}`;
  const parts: string[] = [];
  for (const t of p.setPlan) {
    const label = t.kind === 'topSet' ? 'top' : t.kind === 'backOff' ? 'back-off' : 'set';
    const text = `${range(t.minReps, t.maxReps)} @${t.rir}`;
    const last = parts[parts.length - 1];
    const m = last?.match(/^(\d+) (.*)$/);
    if (m && m[2] === `${label} ${text}`) parts[parts.length - 1] = `${+m[1] + 1} ${label} ${text}`;
    else if (last === `${label} ${text}`) parts[parts.length - 1] = `2 ${label} ${text}`;
    else parts.push(`${label} ${text}`);
  }
  return `${parts.join(' · ')} · rest ${formatClock(p.restSeconds)}`.replace(/^./, (c) => c.toUpperCase());
}

const styles = StyleSheet.create({
  round: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center' },
  chainRow: { paddingVertical: 8, gap: 6, backgroundColor: alpha(colors.cyan, 0.03) },
  group: { gap: 6, padding: space.sm, borderRadius: radius.md, borderWidth: 1, borderColor: alpha(colors.lime, 0.3), backgroundColor: alpha(colors.lime, 0.04) },
  member: { flex: 1, gap: 1, paddingVertical: 5, paddingHorizontal: 8, borderRadius: radius.sm, borderWidth: 1 },
  chainWrap: { paddingLeft: space.md, paddingRight: space.md, paddingBottom: space.sm, gap: 6 },
  chainMap: { flexDirection: 'row', alignItems: 'center', paddingLeft: 6, paddingVertical: 2 },
  mapDot: { minWidth: 26, height: 20, paddingHorizontal: 5, borderRadius: 10, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  mapText: { fontSize: 10, fontWeight: '800', letterSpacing: 0, textTransform: 'none' },
  mapLine: { flex: 1, height: 2, minWidth: 10, borderRadius: 1 },
  mapRest: { alignItems: 'center', paddingHorizontal: 6, height: 20, borderRadius: 10, backgroundColor: colors.surface2 },
  stepCard: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8, paddingHorizontal: 10, borderRadius: radius.md, borderWidth: 1 },
  connector: { width: 12, height: 27, marginLeft: 14, alignSelf: 'flex-start', borderLeftWidth: 1.5, borderBottomWidth: 1.5, borderBottomLeftRadius: 8 },
  dashed: { borderStyle: 'dashed' },
  badge: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  delta: { flexDirection: 'row', alignItems: 'center', gap: 2, paddingHorizontal: 5, paddingVertical: 1, borderRadius: 6 },
  weightTrack: { height: 4, borderRadius: 2, backgroundColor: colors.surface3, overflow: 'hidden' },
  stat: { width: 40, alignItems: 'center' },
  moveTo: { padding: space.sm, borderRadius: radius.sm, backgroundColor: colors.surface2 },
  progressTrack: { height: 3, borderRadius: 2, backgroundColor: colors.surface3, overflow: 'hidden' },
  progressFill: { height: 3, borderRadius: 2, backgroundColor: colors.lime },
  heroBar: { marginTop: space.md, gap: space.sm, alignItems: 'center' },
  setHead: { paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.xs },
  setRow: { paddingHorizontal: space.lg, height: 48 },
  setNext: { backgroundColor: alpha(colors.cyan, 0.06) },
  setEditing: { backgroundColor: alpha(colors.amber, 0.1) },
  check: { width: 22, height: 22, borderRadius: 11, backgroundColor: colors.lime, alignItems: 'center', justifyContent: 'center' },
  rir: { flex: 1, height: 44, borderRadius: radius.sm, backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center' },
  rirOn: { backgroundColor: colors.cyan },
  rirUnknown: { borderWidth: 1, borderColor: colors.dim },
  machine: { paddingVertical: 9, paddingHorizontal: space.md, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 0.5, borderColor: 'transparent' },
  side: { flex: 1, gap: space.sm, padding: space.md, borderRadius: radius.md, backgroundColor: colors.surface2, borderWidth: 1, borderColor: 'transparent' },
  sideOn: { borderColor: colors.cyan, backgroundColor: alpha(colors.cyan, 0.08) },
  toggle: { paddingHorizontal: space.lg, height: 36, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.hairline, justifyContent: 'center' },
  setupNote: { paddingVertical: 9, paddingHorizontal: space.md, borderRadius: radius.md, backgroundColor: colors.surface, color: colors.text, fontSize: 14, marginTop: -space.sm },
  notes: { minHeight: 70, borderRadius: radius.md, backgroundColor: colors.surface, color: colors.text, padding: space.md, fontSize: 15 },
  dock: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: space.lg, paddingTop: space.sm, gap: space.sm, backgroundColor: alpha('#000000', 0.88) },
});
