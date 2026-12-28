// The end-of-workout card. Front: exercises with set counts, PRs and total weight. Swipe (or tap)
// and it turns over like a real card to show the muscles trained and the PRs.
import { useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { interpolate, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { byId, exercise } from '../catalog';
import { groupByExercise, REGION_NAMES, volumeLoad, working, type PR, type PRKind , straight} from '../domain/calc';
import { regionsOf } from '../domain/taxonomy';
import { formatClock } from '../domain/intervals';
import { formatWeight, toDisplay } from '../domain/plates';
import type { Session, Unit } from '../domain/types';
import { alpha, colors, plural, radius, space, type } from '../theme';
import { BodyMap } from './BodyMap';
import { faceAfter, settle } from './cardTurn';
import { Figure, useStage } from './Figure';
import { Icon } from './Icon';
import { YondHead } from './YondHead';
import { Box, Shape } from './Panel';
import { Row, T } from './ui';

export type { PR };

const KIND: Record<PRKind, string> = { first: 'First', weight: 'Heaviest', e1rm: 'Best max', reps: 'Most reps', volume: 'Best set' };
/** What a record says, in the units the user reads. */
export function describePR(p: PR, unit: Unit) {
  if (p.kind === 'reps') return `${p.reps} reps · ${held(p.kg, p.implements, unit)}`;
  if (p.kind === 'e1rm') return `≈${held(p.value / p.implements, p.implements, unit)} max`;
  return `${held(p.kg, p.implements, unit)} × ${p.reps}`;
}
/** A weight as the set tiles show it: "49 kg", and two dumbbells as "2×8 kg", never added together. */
const held = (kg: number, n: 1 | 2, unit: Unit) => `${n === 2 ? '2×' : ''}${formatWeight(kg, unit)} ${unit}`;
/** What the record beats, in the record's own measure: reps for most reps, a weight for heaviest, a set for best set. */
export function describeBefore(p: PR, unit: Unit) {
  if (!p.was) return null;
  if (p.kind === 'reps') return `before ${p.was.reps} reps`;
  if (p.kind === 'e1rm') return `before ≈${held((p.previous ?? 0) / p.was.implements, p.was.implements, unit)}`;
  return `before ${held(p.was.kg, p.was.implements, unit)}${p.kind === 'volume' ? ` × ${p.was.reps}` : ''}`;
}


export function SummaryCard({ session, prs, unit, width }: { session: Session; prs: PR[]; unit: Unit; width: number }) {
  const reduced = useReducedMotion();
  const him = useStage('double');
  const turn = useSharedValue(0); // 0 = front, 1 = back
  const start = useSharedValue(0);
  const height = width * 1.38;
  /** The height left for the two bodies between the title and what stands under them: they take all of it and no more. */
  const [room, setRoom] = useState(0);

  const flipTo = (to: number, velocity = 0) => {
    'worklet';
    turn.set(reduced ? withTiming(to, { duration: 1 }) : withSpring(to, { duration: 650, dampingRatio: 0.78, velocity }));
  };
  // The card follows the finger; past halfway, or with a flick, it turns over.
  const pan = Gesture.Pan()
    .activeOffsetX([-12, 12])
    .onBegin(() => start.set(turn.get()))
    .onUpdate((e) => turn.set(Math.max(-0.15, Math.min(1.15, start.get() - e.translationX / (width * 0.9)))))
    .onEnd((e) => {
      const from = start.get() > 0.5 ? 1 : 0;
      const to = faceAfter(start.get(), e);
      flipTo(to, Math.min(4, Math.abs(e.velocityX) / (width * 0.9)) * (to > from ? 1 : -1));
      scheduleOnRN(settle);
    });
  const tapG = Gesture.Tap().onEnd(() => {
    flipTo(turn.get() > 0.5 ? 0 : 1);
    scheduleOnRN(settle);
  });
  const gesture = Gesture.Exclusive(pan, tapG);

  const front = useAnimatedStyle(() => ({
    transform: [{ perspective: 1400 }, { rotateY: `${interpolate(turn.get(), [0, 1], [0, 180])}deg` }, { scale: interpolate(Math.abs(turn.get() - 0.5), [0, 0.5], [0.94, 1]) }],
  }));
  const back = useAnimatedStyle(() => ({
    transform: [{ perspective: 1400 }, { rotateY: `${interpolate(turn.get(), [0, 1], [180, 360])}deg` }, { scale: interpolate(Math.abs(turn.get() - 0.5), [0, 0.5], [0.94, 1]) }],
  }));

  const groups = groupByExercise(working(session.sets));
  const total = toDisplay(volumeLoad(session.sets), unit);
  const minutes = session.startedAt ? (Date.parse(session.finishedAt ?? new Date().toISOString()) - Date.parse(session.startedAt)) / 1000 : 0;
  const prIds = new Set(prs.map((p) => p.exerciseId));
  const { primary, secondary } = regionsOf(straight(session.sets), byId); // the one mapping

  const face = (children: ReactNode) => (
    <View style={[styles.face, { width, height }]}>
      <Shape fill={['#2A0D0B', '#0D0E12', '#050607']} line={alpha(colors.cyan, 0.3)} lit={alpha(colors.cyan, 0.9)} glow={colors.cyan} corner={20} />
      {children}
    </View>
  );

  return (
    <GestureDetector gesture={gesture}>
      <View style={{ width, height }}>
        <Animated.View style={[styles.side, front]}>
          {face(
            <>
              {/* Him behind the numbers, in the dark. */}
              <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center', opacity: 0.3 }}><Figure pic={him} width={height * 0.8 * him.w / him.h} /></View>
              {/* The name takes the room left beside the logo and wraps there: a long one never pushes the logo off the card. */}
              <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <T v="caption" color={colors.cyan}>{new Date(`${session.date}T12:00:00`).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' })}</T>
                  <T v="title" style={{ fontSize: 26 }}>{session.name}</T>
                </View>
                <YondHead size={30} />
              </Row>
              <View style={{ flex: 1, gap: 8, marginTop: space.lg }}>
                {groups.slice(0, 9).map((g) => (
                  <Row key={g.exerciseId} gap={space.sm}>
                    <T v="body" numberOfLines={1} style={{ flex: 1 }} color={colors.text}>{exercise(g.exerciseId)?.name ?? g.exerciseId}</T>
                    {prIds.has(g.exerciseId) && <Box style={styles.pr}><T style={{ fontSize: 11, fontWeight: '800' }} color={colors.black}>PR</T></Box>}
                    <T v="label" color={colors.dim} style={[type.num, { width: 52, textAlign: 'right' }]}>{straight(g.sets).length} {straight(g.sets).length === 1 ? 'set' : 'sets'}</T>
                  </Row>
                ))}
                {groups.length > 9 && <T v="label" color={colors.faint}>+{groups.length - 9} more</T>}
              </View>
              <View style={styles.rule} />
              <Row style={{ justifyContent: 'space-between', alignItems: 'flex-end' }}>
                <View>
                  <T v="caption" color={colors.faint}>Total weight</T>
                  <Row gap={4} style={{ alignItems: 'baseline' }}>
                    <T style={[type.big, { fontSize: 40 }]}>{Math.round(total).toLocaleString()}</T>
                    <T v="headline" color={colors.dim}>{unit}</T>
                  </Row>
                </View>
                <View style={{ alignItems: 'flex-end', gap: 2 }}>
                  <T v="label" color={colors.dim} style={type.num}>{plural(straight(session.sets).length, 'set')} · {formatClock(minutes)}</T>
                  <Row gap={4}><Icon name="trophy.fill" size={13} color={prs.length ? colors.lime : colors.faint} /><T v="headline" color={prs.length ? colors.lime : colors.faint}>{prs.length} PR{prs.length === 1 ? '' : 's'}</T></Row>
                </View>
              </Row>
            </>,
          )}
        </Animated.View>

        <Animated.View style={[styles.side, back]}>
          {face(
            <>
              <Row style={{ justifyContent: 'space-between' }}>
                <T v="caption" color={colors.cyan}>Muscles trained</T>
                <YondHead size={30} />
              </Row>
              <View style={{ flex: 1, minHeight: 0, alignItems: 'center', justifyContent: 'center' }} onLayout={(e) => setRoom(e.nativeEvent.layout.height)}>
                {room > 0 && <BodyMap primary={primary} secondary={secondary} showBoth legend={false} fit={[width - 2 * space.xl, room]} toggle={false} />}
              </View>
              <T v="label" color={colors.dim} style={{ textAlign: 'center', marginTop: space.sm }} numberOfLines={1}>{primary.map((r) => REGION_NAMES[r]).join(' · ')}</T>
              <View style={styles.rule} />
              {prs.length ? (
                prs.slice(0, 4).map((p) => (
                  <Row key={p.exerciseId} style={{ paddingVertical: 3 }}>
                    <Icon name="trophy.fill" size={13} color={colors.lime} />
                    <View style={{ flex: 1 }}>
                      <T v="body" numberOfLines={1}>{exercise(p.exerciseId)?.name}</T>
                      <T v="footnote" color={colors.faint}>{KIND[p.kind]}</T>
                    </View>
                    <T v="headline" color={colors.lime} style={type.num}>{describePR(p, unit)}</T>
                  </Row>
                ))
              ) : (
                <T v="label" color={colors.faint} style={{ textAlign: 'center' }}>No new records this time. Consistency builds them.</T>
              )}
            </>,
          )}
        </Animated.View>
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  side: { position: 'absolute', top: 0, left: 0, backfaceVisibility: 'hidden' },
  face: { padding: space.xl, overflow: 'hidden' },
  rule: { height: StyleSheet.hairlineWidth, backgroundColor: colors.hairlineStrong, marginVertical: space.md },
  pr: { paddingHorizontal: 6, height: 18, borderRadius: radius.md, backgroundColor: colors.lime, justifyContent: 'center' },
});
