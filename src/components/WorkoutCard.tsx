// A workout as one card, planned or done. The body, front and back, lit by the sets each muscle gets, with
// the muscles with most sets as bars; then each exercise with its sets as tiles: reps large, RIR, effort
// marks, sets that ask the same thing stacked ×n, steps (drop, rest-pause...) as chips, rest as one clock;
// superset members numbered A1, A2 and joined by a rail. Done: each set as done (weight, reps, RIR). A
// finished card turns over (swipe it sideways) to its records. Swipe an exercise left to open it.
import { useRouter } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Alert, ScrollView, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { interpolate, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { byId, exercise } from '../catalog';
import { anatomy, PART_NAMES } from '../domain/anatomy';
import { effortOf } from '../domain/deck';
import { repsText } from '../domain/sides';
import { doneRuns, groupByExercise, personalRecords, REGION_NAMES, sessionLeft, sessionMinutes, setKg, volumeLoad, type PR, straight } from '../domain/calc';
import { ordinal, STEP_LABEL, stepLines } from '../domain/steps';
import { chainAt, groupLabel, setRuns, targetAt } from '../domain/planV2';
import { planRegionSets, regionSets } from '../domain/taxonomy';
import { formatClock, secondsSpan } from '../domain/intervals';
import { formatWeight, toDisplay } from '../domain/plates';
import type { Exercise, Extension, Prescription, Region, Session, SetTarget, WorkoutSet } from '../domain/types';
import { today, useStore } from '../store';
import { innerSwipe, releaseInner } from '../swipeGuard';
import { alpha, colors, plural, radius, space, type } from '../theme';
import { AnatomyBody, focusBox } from './AnatomyBody';
import { BodyMap } from './BodyMap';
import { Box, On, Shape } from './Panel';
import { faceAfter, settle } from './cardTurn';
import { menu } from './holdMenu';
import { Icon } from './Icon';
import { describeBefore, describePR } from './SummaryCard';
import { SwipeOpen } from './SwipeOpen';
import { Button, Press, Row, T } from './ui';

const KIND: Record<string, string> = { first: 'First time', weight: 'Heaviest', e1rm: 'Best max', reps: 'Most reps', volume: 'Best set' };

/** The picture beside an exercise: its width, and the height of a row with one line of sets, until it is measured. */
const WIDE = 66, ROW = 101;

/** A deep navy surface with a soft light from the top corner; lime-edged once done. */
export function Shell({ done, fill, children }: { done?: boolean; fill?: boolean; children: ReactNode }) {
  return (
    <View style={[styles.shell, fill && { flex: 1 }]}>
      <Shape fill={done ? ['#23282F', '#0D0F13', '#08090B'] : ['#2A1311', '#0D0F13', '#08090B']} line={alpha(done ? colors.lime : colors.cyan, 0.34)} lit={alpha(done ? colors.lime : colors.cyan, 0.9)} corner={18} />
      <On ground="#0D0F13">{children}</On>
    </View>
  );
}

/** Yond beside an exercise, cut down to what it works: as tall as its row, down to the line under its sets. */
function Works({ e, tag }: { e: Exercise; tag: string }) {
  const sex = useStore((s) => s.profile.sex) === 'female' ? 'female' : 'male';
  const [tall, setTall] = useState(ROW);
  const a = anatomy(e), at = a ? focusBox(a.parts, sex, WIDE / tall) : null;
  if (!a || !at) return null;
  return (
    <Box onLayout={(x) => setTall(Math.round(x.nativeEvent.layout.height) || ROW)} accessible accessibilityLabel={`Works ${a.parts.filter(([, l]) => l === 3).map(([p]) => PART_NAMES[p]).join(', ')}`} style={styles.works}>
      <View style={StyleSheet.absoluteFill}><AnatomyBody fine parts={a.parts} sex={sex} box={at.box} width={WIDE} height={tall} /></View>
      <T style={[type.num, styles.worksTag]}>{tag}</T>
    </Box>
  );
}

/**
 * What the workout works: the body front and back, each muscle lit by how many sets it gets, and beside it
 * the muscles with the most sets as bars (a helping set counts half). `done` tints it for a finished workout.
 */
function MuscleFocus({ items, done }: { items: { region: Region; sets: number }[]; done?: boolean }) {
  const top = items.filter((x) => x.sets > 0).slice(0, 5);
  const max = Math.max(1, ...top.map((x) => x.sets));
  const heat = Object.fromEntries(items.map((x) => [x.region, x.sets / max])) as Partial<Record<Region, number>>;
  const tint = done ? colors.lime : colors.cyan;
  return (
    <Row gap={space.md} style={styles.focus}>
      <Row gap={2} style={{ alignItems: 'flex-end' }}>
        <BodyMap heat={heat} scale={0.3} only="front" />
        <BodyMap heat={heat} scale={0.3} only="back" />
      </Row>
      <View style={{ flex: 1, minWidth: 0, gap: 8 }} accessible accessibilityLabel={`Sets per muscle: ${top.map((x) => `${REGION_NAMES[x.region]} ${fmtSets(x.sets)}`).join(', ')}`}>
        <T v="caption" color={colors.faint}>Sets per muscle</T>
        {top.map((x) => (
          <View key={x.region} style={{ gap: 4 }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <T v="footnote" numberOfLines={1} style={{ flexShrink: 1 }}>{REGION_NAMES[x.region]}</T>
              <T v="footnote" color={colors.dim} style={type.num}>{fmtSets(x.sets)}</T>
            </Row>
            <View style={styles.track}><View style={[styles.fill, { width: `${(x.sets / max) * 100}%`, backgroundColor: x.sets === max ? tint : alpha(tint, 0.55) }]} /></View>
          </View>
        ))}
      </View>
    </Row>
  );
}
/** Superset members: their own colour, apart from the cyan sets and the amber steps. */
export const SUPER = '#FFB9A6';
const fmtSets = (n: number) => (Number.isInteger(n) ? `${n}` : n.toFixed(1));

/** The number in the list, quiet. */
function Step({ n, done, tint }: { n: number | string; done?: boolean; tint?: string }) {
  return <T v="footnote" color={tint ?? (done ? colors.lime : colors.faint)} style={[type.num, { width: 22, fontWeight: '800', marginTop: 2 }]}>{n}</T>;
}

export function Head({ label, title, sub, tint, hint }: { label: string; title: string; sub: string; tint: string; hint?: string }) {
  return (
    <View style={{ gap: 4 }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Box style={[styles.chip, { backgroundColor: alpha(tint, 0.14), borderColor: alpha(tint, 0.45) }]}>
          <T v="caption" color={tint}>{label}</T>
        </Box>
        {hint && <T v="caption" color={colors.faint} style={{ textTransform: 'none', letterSpacing: 0 }}>{hint}</T>}
      </Row>
      <T v="title">{title}</T>
      <T v="footnote" color={colors.dim}>{sub}</T>
    </View>
  );
}

/**
 * A planned workout (today or ahead): what it works, then each exercise with its sets, the sets that ask
 * the same thing on one line ("3 × 10–12 · RIR 2 · 1:30"), and the steps chained to a set under it.
 * Start when it is today's.
 */
export function PlanCard({ title, label, plan, unit, onStart, notes, onRemove, removeLabel = 'Remove', coach }: {
  title: string; label: string; plan: Prescription[]; unit: 'kg' | 'lb'; onStart?: () => void; notes?: string; onRemove?: () => void; removeLabel?: string; coach?: string;
}) {
  const router = useRouter();
  const sets = plan.reduce((n, x) => n + x.sets, 0);
  // Time from each set's own rest and its steps (the same estimate the workout screen counts down).
  const minutes = Math.round(sessionLeft(plan, []) / 60);
  return (
    <Shell>
      <Head label={label} title={title} sub={`${plural(plan.length, 'exercise')} · ${plural(sets, 'set')} · about ${minutes} min`} tint={colors.cyan} />
      <MuscleFocus items={planRegionSets(plan, byId)} />
      <View style={{ gap: space.lg }}>
        {plan.map((x, i) => {
          const e = exercise(x.exerciseId);
          const warm = x.warmups?.length ?? x.warmupSets ?? 0;
          // A superset: its members numbered A1, A2... and joined by a rail, the first one headed "Superset".
          const sup = x.superset ? groupLabel(plan, x.superset) : null;
          const k = sup ? plan.slice(0, i + 1).filter((y) => y.superset === x.superset).length : 0;
          const joined = !!sup && plan[i + 1]?.superset === x.superset;
          return (
            <SwipeOpen key={`${x.exerciseId}-${i}`} onOpen={() => router.push({ pathname: '/exercise/[id]', params: { id: x.exerciseId, plan: JSON.stringify(x), place: String(ordinal(plan, i)) } })}>
              {sup && k === 1 && (
                <Row gap={6} style={{ marginBottom: 6 }}>
                  <Box style={[styles.supTag]}><T style={[type.num, { fontSize: 11, fontWeight: '800', color: SUPER }]}>SUPERSET {sup}</T></Box>
                  <T v="footnote" color={colors.faint}>back and forth, rest after the round</T>
                </Row>
              )}
              <Row style={{ alignItems: 'flex-start' }} gap={space.sm}>
                {e ? <Works e={e} tag={sup ? `${sup}${k}` : `${i + 1}`} /> : <Step n={i + 1} />}
                {sup && <View style={[styles.rail, { bottom: joined ? -space.lg : 0 }]} />}
                <View style={{ flex: 1, gap: 8 }}>
                  <Row gap={8} style={{ alignItems: 'flex-start' }}>
                    <T v="headline" style={{ flex: 1 }}>{e?.name ?? x.exerciseId}{x.unilateral ? <T v="footnote" color={colors.faint}>  L·R</T> : null}</T>
                    <RestClock seconds={Array.from({ length: x.sets }, (_, k) => targetAt(x, k).restSeconds)} />
                  </Row>
                  <Runs x={x} warm={warm} />
                </View>
              </Row>
            </SwipeOpen>
          );
        })}
      </View>
      {!!notes && <T v="footnote" color={colors.dim}>{notes}</T>}
      {!!coach && (
        <Row gap={space.sm} style={styles.coach}>
          <Icon name="wand.and.stars" size={14} color={colors.cyan} />
          <T v="footnote" color={colors.dim} style={{ flex: 1 }}>{coach}</T>
        </Row>
      )}
      {onStart && <Button title="Start workout" icon="play.fill" onPress={onStart} />}
      {onRemove && <Button kind="ghost" small icon="trash" title={removeLabel} onPress={onRemove} />}
    </Shell>
  );
}

/** Effort as five marks, lit up to 5 − RIR: RIR 0 lights all five, RIR 4 or more one. Not rated: none. */
export function Effort({ rir, color }: { rir: number | null; color: string }) {
  const lit = rir === null ? 0 : Math.max(1, 5 - Math.min(rir, 4));
  return (
    <Row gap={2}>
      {[0, 1, 2, 3, 4].map((i) => <View key={i} style={{ width: 7, height: 4, borderRadius: 1, backgroundColor: i < lit ? color : alpha('#FFFFFF', 0.14) }} />)}
    </Row>
  );
}

/**
 * The steps chained to a set, as small amber chips: D (drop), RP (rest-pause), M (myo-reps)... ×n when
 * repeated, dashed when optional. Tap them for each step in full and how the rest waits for them.
 */
function StepChips({ steps }: { steps: Extension[] }) {
  const runs: { kind: Extension['kind']; n: number; optional: boolean }[] = [];
  for (const e of steps) {
    const last = runs[runs.length - 1];
    const n = 1;
    if (last && last.kind === e.kind && last.optional === !!e.optional) last.n += n;
    else runs.push({ kind: e.kind, n, optional: !!e.optional });
  }
  const text = stepLines(steps).map((y) => `• ${y.text}${y.optional ? ' (optional)' : ''}`).join('\n');
  return (
    <Press onPress={() => Alert.alert('After this set', `${text}\n\nThe rest after the set starts once its steps are done.`)} hitSlop={8} label={`Steps after this set: ${text}`}>
      <Row gap={4} style={{ flexWrap: 'wrap', marginTop: 4 }}>
        {runs.map((r, i) => (
          <Box key={i} style={[styles.chipStep, r.optional && { borderStyle: 'dashed', backgroundColor: 'transparent' }]}>
            <T style={[type.num, { fontSize: 11, fontWeight: '800', color: colors.amber }]}>{STEP_LABEL[r.kind].short}{r.n > 1 ? `×${r.n}` : ''}</T>
          </Box>
        ))}
      </Row>
    </Press>
  );
}

/**
 * One set, or several the same, as a tile: a big number, a small line under it, the effort marks. Several
 * the same show as a stack with ×n. `ghost` for warm-ups; steps chained to it as chips underneath.
 */
function SetTile({ count = 1, big, small, corner, rir, tint, ghost, steps, label }: {
  count?: number; big: string; small?: string; corner?: string; rir: number | null; tint: string; ghost?: boolean; steps?: Extension[]; label: string;
}) {
  return (
    <View accessible accessibilityLabel={label} style={{ alignItems: 'flex-start' }}>
      <View style={{ paddingRight: 4, paddingTop: 4 }}>
        {count > 2 && <Box style={[styles.tile, styles.layer, { top: 0, left: 8, right: 0, bottom: 8, opacity: 0.35 }]} />}
        {count > 1 && <Box style={[styles.tile, styles.layer, { top: 2, left: 4, right: 2, bottom: 4, opacity: 0.6 }]} />}
        <Box style={[styles.tile, ghost && styles.ghost, !ghost && { borderColor: alpha(tint, 0.45) }]}>
          {!!corner && <T style={[type.num, { fontSize: 11, lineHeight: 13, fontWeight: '700', color: ghost ? colors.faint : alpha(tint, 0.9) }]}>{corner}</T>}
          <T style={[type.num, { fontSize: bigSize(big), fontWeight: '700', color: ghost ? colors.dim : colors.text, letterSpacing: -0.4 }]} numberOfLines={1}>{big}</T>
          {!!small && <T style={[type.num, { fontSize: 11, color: colors.dim }]} numberOfLines={1}>{small}</T>}
          {!ghost && <View style={{ marginTop: 4 }}><Effort rir={rir} color={tint} /></View>}
        </Box>
        {count > 1 && <Box style={[styles.count, { backgroundColor: ghost ? colors.surface3 : tint }]}><T style={[type.num, { fontSize: 11, fontWeight: '800', color: ghost ? colors.text : colors.black }]}>×{count}</T></Box>}
      </View>
      {!!steps?.length && <StepChips steps={steps} />}
    </View>
  );
}

/** The tile's number made to fit its width whole, never cut: "8" large, "10–12" and "30–45s" smaller. */
const bigSize = (t: string) => (t.length <= 3 ? 20 : t.length === 4 ? 18 : t.length === 5 ? 16 : 14);

/** The rest between sets of an exercise, as a small clock: one time, or the shortest to the longest. */
function RestClock({ seconds }: { seconds: number[] }) {
  const lo = Math.min(...seconds), hi = Math.max(...seconds);
  if (!Number.isFinite(lo)) return null;
  return (
    <View accessible accessibilityLabel={`Rest ${formatClock(lo)}${hi > lo ? ` to ${formatClock(hi)}` : ''}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 }}>
      <Icon name="timer" size={11} color={colors.faint} />
      <T style={[type.num, { fontSize: 12, color: colors.faint }]}>{formatClock(lo)}{hi > lo ? `–${formatClock(hi)}` : ''}</T>
    </View>
  );
}

/**
 * An exercise's sets as tiles: warm-ups faint, then the working sets, the ones that ask the same thing as one
 * stacked tile ×n. Each shows its reps (or hold), its effort (RIR), a top set or a share of another set in
 * its corner, and the steps chained to it as chips. Tempo and partials are in the exercise screen.
 */
function Runs({ x, warm }: { x: Prescription; warm: number }) {
  // A plan v1 exercise written out set by set, its technique as steps on the sets it is on.
  const sets: SetTarget[] = Array.from({ length: x.sets }, (_, i) => ({ ...targetAt(x, i), extensions: chainAt(x, i) }));
  const range = (a: number, b: number) => (a === b ? `${a}` : `${a}–${b}`);
  // For the spoken label: what a share refers to, and the kind of set ("2 back-offs").
  const of = (t: SetTarget) => {
    if (t.load.mode !== 'relative') return '';
    const ref = t.load.ref;
    const j = sets.findIndex((y) => y.id === ref);
    return `, ${t.load.percent}% of ${j >= 0 ? (sets[j].kind === 'topSet' ? 'the top set' : `set ${j + 1}`) : 'an earlier set'}`;
  };
  const kindName = (t: SetTarget, n: number) => { const k = t.kind === 'topSet' ? 'top set' : t.kind === 'backOff' ? 'back-off' : 'set'; return n > 1 ? `${n} ${k}s` : k[0].toUpperCase() + k.slice(1); };
  const corner = (t: SetTarget) => {
    if (t.kind === 'topSet') return 'TOP';
    if (t.load.mode === 'relative') return `${t.load.percent}%`;
    if (t.rom) return '½';
    return undefined;
  };
  return (
    <Row gap={6} style={{ flexWrap: 'wrap', rowGap: 6, alignItems: 'flex-start' }}>
      {warm > 0 && <SetTile count={warm} big="W" small="warm-up" rir={null} tint={colors.faint} ghost label={plural(warm, 'warm-up')} />}
      {setRuns(sets).map((r) => {
        const t = r.t;
        const reps = t.hold ? secondsSpan(t.hold.minSeconds, t.hold.maxSeconds).replace(' s', 's') : range(t.minReps, t.maxReps), rir = effortOf(x, t);
        const steps = t.extensions ?? [];
        const tint = t.kind === 'topSet' ? colors.lime : colors.cyan;
        return (
          <SetTile key={t.id} count={r.count} big={reps} small={rir === null ? 'time' : `RIR ${rir}`} corner={corner(t)} rir={rir} tint={tint} steps={steps}
            label={`${kindName(t, r.count)}: ${reps}${t.hold ? '' : ' reps'}${rir === null ? '' : `, RIR ${rir}`}${of(t)}, rest ${formatClock(t.restSeconds)}${steps.length ? `; then ${stepLines(steps).map((y) => y.text).join('; then ')}` : ''}`} />
        );
      })}
    </Row>
  );
}

export function Pill({ text, strong, muted, tint }: { text: string; strong?: boolean; muted?: boolean; tint?: string }) {
  return (
    <Box style={[styles.pill, strong && { backgroundColor: alpha(colors.cyan, 0.12), borderColor: alpha(colors.cyan, 0.35) }, tint && { backgroundColor: alpha(tint, 0.14), borderColor: alpha(tint, 0.45) }]}>
      <T v="footnote" color={tint ?? (muted ? colors.faint : strong ? colors.text : colors.dim)} style={type.num}>{text}</T>
    </Box>
  );
}

/**
 * A finished workout: the body it worked, its numbers, and each exercise set by set with its records.
 * Swipe it sideways to turn it over to the records; hold to edit.
 */
export function DoneWorkoutCard({ x }: { x: Session }) {
  const router = useRouter();
  const reduced = useReducedMotion();
  const sessions = useStore((s) => s.sessions);
  const unit = useStore((s) => s.profile.unit);
  const records = personalRecords(sessions, x);
  const groups = groupByExercise(x.sets).filter((g) => g.sets.some((y) => y.reps > 0 || !!y.seconds));
  const minutes = sessionMinutes(x);
  const worked = (Object.entries(regionSets([x], byId)) as [Region, number][]).map(([region, sets]) => ({ region, sets })).sort((a, b) => b.sets - a.sets);
  const open = () => menu([
    { label: 'Edit sets', go: () => router.push({ pathname: '/session/[id]', params: { id: x.id, edit: '1' } }) },
    { label: 'See the workout', go: () => router.push({ pathname: '/session/[id]', params: { id: x.id } }) },
  ]);

  // Turning over follows the finger; where it lands is decided by the swipe's direction and speed.
  const turn = useSharedValue(0);
  const start = useSharedValue(0);
  const [w, setW] = useState(340);
  const [back, setBack] = useState(false);
  const pan = Gesture.Pan()
    .activeOffsetX([-16, 16])
    .failOffsetY([-10, 10])
    .onStart(() => { innerSwipe.set(1); start.set(turn.get()); })
    .onUpdate((e) => turn.set(Math.max(-0.1, Math.min(1.1, start.get() - e.translationX / (w * 0.9)))))
    .onEnd((e) => {
      const to = faceAfter(start.get(), e);
      turn.set(reduced ? withTiming(to, { duration: 1 }) : withSpring(to, { duration: 600, dampingRatio: 0.82, velocity: -e.velocityX / (w * 0.9) }));
      scheduleOnRN(setBack, to === 1);
      scheduleOnRN(settle);
    })
    .onFinalize(() => scheduleOnRN(releaseInner));
  const frontStyle = useAnimatedStyle(() => ({ transform: [{ perspective: 1600 }, { rotateY: `${interpolate(turn.get(), [0, 1], [0, 180])}deg` }], opacity: turn.get() < 0.5 ? 1 : 0 }));
  const backStyle = useAnimatedStyle(() => ({ transform: [{ perspective: 1600 }, { rotateY: `${interpolate(turn.get(), [0, 1], [-180, 0])}deg` }], opacity: turn.get() >= 0.5 ? 1 : 0 }));
  const label = x.date === today() ? 'Completed today' : 'Completed';

  return (
    <GestureDetector gesture={pan}>
      <View onLayout={(e) => setW(e.nativeEvent.layout.width)}>
        <Animated.View style={frontStyle} pointerEvents={back ? 'none' : 'auto'}>
          <HoldArea onHold={open}>
            <Shell done>
              <Head label={`✓ ${label}`} title={x.name} sub={`${plural(groups.length, 'exercise')} · swipe for records · hold to edit`} tint={colors.lime} />
              <Row style={styles.stats}>
                <Figure label="Time" value={minutes ? `${Math.round(minutes)}` : '—'} unit={minutes ? 'min' : ''} />
                <Figure label="Sets" value={`${straight(x.sets).length}`} />
                <Figure label="Volume" value={Math.round(toDisplay(volumeLoad(x.sets), unit)).toLocaleString()} unit={unit} />
                <Figure label="Records" value={`${records.length}`} tint={records.length ? colors.lime : undefined} />
              </Row>
              <MuscleFocus items={worked} done />
              <View style={{ gap: space.lg }}>
                {groups.map((g, i) => {
                  const pr = records.find((r) => r.exerciseId === g.exerciseId);
                  const warm = g.sets.filter((y) => y.warmup).length;
                  return (
                    <SwipeOpen key={g.exerciseId} onOpen={() => router.push(`/exercise/${g.exerciseId}`)}>
                      <Row style={{ alignItems: 'flex-start' }} gap={space.sm}>
                        <Step n={i + 1} done />
                        <View style={{ flex: 1, gap: 8 }}>
                          <Row gap={8} style={{ alignItems: 'flex-start' }}>
                            <T v="headline" style={{ flex: 1 }}>{exercise(g.exerciseId)?.name ?? g.exerciseId}</T>
                            {pr && <Pill text={pr.kind === 'first' ? 'First' : 'PR'} tint={colors.lime} />}
                          </Row>
                          <Row gap={6} style={{ flexWrap: 'wrap', rowGap: 6, alignItems: 'flex-start' }}>
                            {warm > 0 && <SetTile count={warm} big="W" small="warm-up" rir={null} tint={colors.faint} ghost label={plural(warm, 'warm-up')} />}
                            {doneRuns(g.sets).map((r) => (
                              <SetTile key={r.s.id} count={r.count} big={`${r.s.implements === 2 ? '2×' : ''}${formatWeight(setKg(r.s), unit)}`} small={`${unit} × ${repsText(r.s)}`}
                                corner={r.s.rir !== null ? `RIR ${r.s.rir}` : r.s.technique ? 'STEP' : undefined} rir={r.s.rir} tint={r.s.technique ? colors.amber : colors.lime}
                                label={doneText(r, unit)} />
                            ))}
                          </Row>
                        </View>
                      </Row>
                    </SwipeOpen>
                  );
                })}
              </View>
            </Shell>
          </HoldArea>
        </Animated.View>

        <Animated.View style={[StyleSheet.absoluteFill, backStyle]} pointerEvents={back ? 'auto' : 'none'}>
          <HoldArea onHold={open} fill>
            <Shell done fill>
              <Head label="Records" title={x.name} sub={records.length ? `${plural(records.length, 'record')} · swipe back` : 'Swipe back'} tint={colors.lime} />
              <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: space.md }} showsVerticalScrollIndicator={false}>
                {records.length ? records.map((r) => <RecordRow key={r.exerciseId} r={r} unit={unit} />) : (
                  <T v="label" color={colors.dim}>No new records this time. Consistency builds them.</T>
                )}
              </ScrollView>
            </Shell>
          </HoldArea>
        </Animated.View>
      </View>
    </GestureDetector>
  );
}

/** A run of sets as done: "3 × 12 kg × 15 · RIR 2" (both dumbbells "2×12"). */
function doneText(r: { count: number; s: WorkoutSet }, unit: 'kg' | 'lb') {
  const s = r.s;
  const w = `${s.implements === 2 ? '2×' : ''}${formatWeight(setKg(s), unit)} ${unit}`;
  const rir = s.rir !== null ? `RIR ${s.rir}` : s.rirUnknown ? 'RIR not assessed' : null;
  return [`${r.count > 1 ? `${r.count} × ` : ''}${w} × ${repsText(s)}`, rir].filter(Boolean).join(' · ');
}

function RecordRow({ r, unit }: { r: PR; unit: 'kg' | 'lb' }) {
  return (
    <Row style={{ alignItems: 'flex-start' }}>
      <Box style={[styles.step, { borderColor: alpha(colors.lime, 0.6), backgroundColor: alpha(colors.lime, 0.12) }]}>
        <Icon name="trophy.fill" size={12} color={colors.lime} />
      </Box>
      <View style={{ flex: 1, gap: 2 }}>
        <T v="headline">{exercise(r.exerciseId)?.name ?? r.exerciseId}</T>
        <T v="footnote" color={colors.dim}>{KIND[r.kind]}{describeBefore(r, unit) ? ` · ${describeBefore(r, unit)}` : ''}</T>
      </View>
      <T v="headline" color={colors.lime} style={type.num}>{describePR(r, unit)}</T>
    </Row>
  );
}

export function Figure({ label, value, unit, tint }: { label: string; value: string; unit?: string; tint?: string }) {
  return (
    <View style={{ flex: 1, alignItems: 'center', gap: 2 }}>
      <Row gap={4} style={{ alignItems: 'baseline' }}>
        <T v="title3" color={tint ?? colors.text} style={type.num}>{value}</T>
        {!!unit && <T v="footnote" color={colors.dim}>{unit}</T>}
      </Row>
      <T v="caption" color={colors.faint}>{label}</T>
    </View>
  );
}

/** A hold anywhere on the card opens its menu. */
function HoldArea({ onHold, fill, children }: { onHold: () => void; fill?: boolean; children: ReactNode }) {
  const hold = Gesture.LongPress().minDuration(450).onStart(() => scheduleOnRN(onHold));
  return (
    <GestureDetector gesture={hold}>
      <View style={fill ? { flex: 1 } : undefined}>{children}</View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  works: { width: WIDE, minHeight: 84, alignSelf: 'stretch', borderRadius: radius.sm, overflow: 'hidden', backgroundColor: '#050608', borderWidth: StyleSheet.hairlineWidth, borderColor: colors.hairlineStrong },
  worksTag: { position: 'absolute', right: 5, top: 1, fontSize: 12, color: colors.dim },
  shell: { padding: space.lg, gap: space.lg, overflow: 'hidden' },
  focus: { padding: space.md, borderRadius: radius.lg, backgroundColor: alpha('#1B2026', 0.5), alignItems: 'center' },
  track: { height: 3, borderRadius: 1, backgroundColor: alpha('#FFFFFF', 0.08), overflow: 'hidden' },
  fill: { height: 3, borderRadius: 1 },
  coach: { padding: space.md, borderRadius: radius.md, backgroundColor: alpha(colors.cyan, 0.06), borderWidth: StyleSheet.hairlineWidth, borderColor: alpha(colors.cyan, 0.25) },
  /** On the left edge of the pictures, in one line from the first member to the last. */
  rail: { position: 'absolute', left: 0, top: 0, width: 2.5, backgroundColor: SUPER },
  supTag: { paddingHorizontal: 8, height: 18, borderRadius: radius.sm, justifyContent: 'center', backgroundColor: alpha(SUPER, 0.16) },
  tile: { width: 76, height: 68, paddingHorizontal: 8, paddingVertical: 6, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.hairline, backgroundColor: '#12151A', justifyContent: 'center' },
  layer: { position: 'absolute', minWidth: 0, height: undefined },
  ghost: { borderStyle: 'dashed', borderColor: alpha('#FFFFFF', 0.18), backgroundColor: 'transparent' },
  count: { position: 'absolute', top: -4, right: -6, minWidth: 24, height: 18, paddingHorizontal: 4, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center' },
  chipStep: { paddingHorizontal: 6, height: 17, borderRadius: radius.sm, justifyContent: 'center', borderWidth: 1, borderColor: alpha(colors.amber, 0.5), backgroundColor: alpha(colors.amber, 0.14) },
  chip: { paddingHorizontal: 12, height: 24, borderRadius: radius.sm, borderWidth: 1, justifyContent: 'center' },
  step: { width: 28, height: 28, borderRadius: radius.md, borderWidth: 1.5, borderColor: alpha(colors.cyan, 0.5), backgroundColor: alpha(colors.cyan, 0.08), alignItems: 'center', justifyContent: 'center', marginTop: 2 },
  pill: { paddingHorizontal: 8, height: 26, borderRadius: radius.sm, justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth, borderColor: colors.hairline, backgroundColor: alpha('#FFFFFF', 0.04) },
  stats: { paddingVertical: space.md, borderRadius: radius.md, backgroundColor: alpha('#FFFFFF', 0.035) },
});
