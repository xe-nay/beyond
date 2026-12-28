// The live session on every tab until it is finished: the upper floor of the tab bar, in bright steel, with Yond's head in it,
// the exercise and set you are on and the session clock. In a rest and in cardio the strip is the level itself: its colour,
// and what is left of the time. Tapping it opens the session again (Tuck).
import { usePathname, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import Animated, { cancelAnimation, Easing, FadeInDown, FadeOutDown, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withSequence, withTiming, type AnimatedStyle } from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';

import { exercise } from '../catalog';
import { straight, warmupAhead } from '../domain/calc';
import { keyOf, setsOf, stepNow } from '../domain/steps';
import type { Session } from '../domain/types';
import { elapsed, formatClock, phaseTitle, position, timeline } from '../domain/intervals';
import { settingsText } from '../domain/machines';
import { nowMs, useStore } from '../store';
import { colors, space, type } from '../theme';
import { caught, DOCK_H, FACE, FACE_IN } from './dockPlace';
import { PHASE, restColor } from './Level';
import { Icon } from './Icon';
import { cut } from './Panel';
import { Press, T } from './ui';
import { YondHead, YondLevel } from './YondHead';

/**
 * The exercise being worked on: the one open on the workout screen while it has sets left, or small sets (a drop, a
 * cluster) after its last one; else the next one with sets left after it (as the screen moves on), from the top when
 * none is after it.
 */
export function currentExercise(session: Pick<Session, 'plan' | 'sets' | 'current' | 'drafts'>) {
  const n = session.plan.length;
  const at = session.current ? session.plan.findIndex((p) => keyOf(p) === session.current) : -1;
  const from = Math.max(0, at);
  for (let k = 0; k < n; k++) {
    const i = (from + k) % n;
    const p = session.plan[i];
    const done = straight(setsOf(session, i)).length;
    if (done < p.sets || (i === at && session.drafts?.[keyOf(p)]?.technique)) return { exerciseId: p.exerciseId, index: i, set: Math.min(done + 1, p.sets), of: p.sets };
  }
  const last = session.sets[session.sets.length - 1];
  return last ? { exerciseId: last.exerciseId, index: -1, set: 0, of: 0 } : null;
}

export function useLiveSession() {
  const session = useStore((s) => s.sessions.find((x) => x.id === s.activeSession && !x.finishedAt) ?? null);
  const run = useStore((s) => s.cardioRun);
  const rest = useStore((s) => s.rest);
  return { session, run, rest, active: !!session || !!run };
}

/** What the strip shows as a level: its colour and what is left, 0 to 1; no colour while you lift. */
function levelOf({ run, rest }: Pick<ReturnType<typeof useLiveSession>, 'run' | 'rest'>) {
  if (run) {
    const pos = position(timeline(run.plan), elapsed({ banked: run.banked, resumedAt: run.resumedAt }));
    return { color: PHASE[pos.phase?.kind ?? 'cooldown'].a, left: pos.phase ? pos.remaining / pos.phase.seconds : 1, seconds: pos.remaining };
  }
  if (rest.endsAt === null && rest.paused === null) return { color: null, left: 1, seconds: 0 };
  const seconds = Math.max(0, rest.endsAt ? rest.endsAt - nowMs() : rest.paused ?? 0) / 1000, left = rest.total ? Math.min(1, seconds / rest.total) : 0;
  return { color: restColor(1 - left), left, seconds };
}

const INK = '#07080A', SOFT_INK = 'rgba(7,8,10,0.72)';

/** The ground of the strip: bright steel, or the level with what is over of it in the shade. */
export function DockPlate({ width }: { width: number }) {
  const { color, left } = levelOf(useLiveSession()), shape = cut(width, DOCK_H, 16, 0, 'top');
  return (
    <Svg width={width} height={DOCK_H} style={StyleSheet.absoluteFill}>
      <Defs>
        <LinearGradient id="dockSteel" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor="#FFFFFF" /><Stop offset="0.38" stopColor="#E6ECF1" /><Stop offset="0.72" stopColor="#BCC6D0" /><Stop offset="1" stopColor="#8996A3" /></LinearGradient>
        <LinearGradient id="dockShine" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor="#FFFFFF" stopOpacity="0.42" /><Stop offset="0.45" stopColor="#FFFFFF" stopOpacity="0" /><Stop offset="1" stopColor="#000000" stopOpacity="0.2" /></LinearGradient>
        <LinearGradient id="dockOver" x1="0" y1="0" x2="1" y2="0"><Stop offset={left} stopColor="#000000" stopOpacity="0" /><Stop offset={left} stopColor="#000000" stopOpacity="0.2" /></LinearGradient>
      </Defs>
      <Path d={shape} fill={color ?? 'url(#dockSteel)'} />
      {!!color && <><Path d={shape} fill="url(#dockOver)" /><Path d={shape} fill="url(#dockShine)" />{left > 0.06 && left < 0.94 && <Path d={`M${width * left} 1V${DOCK_H - 1}`} stroke="#FFFFFF" strokeOpacity={0.8} strokeWidth={1.5} />}</>}
    </Svg>
  );
}

/** Yond's head in its dark box, filled up to what is left while time runs. `box` drives how much of the box is seen. */
export function DockFace({ size = FACE, box }: { size?: number; box?: AnimatedStyle<ViewStyle> }) {
  const { color, left } = levelOf(useLiveSession());
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View style={[StyleSheet.absoluteFill, box]}><Svg width={size} height={size} viewBox="0 0 40 40"><Path d={cut(40, 40, 9)} fill={INK} /></Svg></Animated.View>
      <View>{color ? <YondLevel size={size * 0.76} left={left} color={color} /> : <YondHead size={size * 0.76} />}</View>
    </View>
  );
}

/** Light running over the steel now and then, so it is seen that something is on. */
function Glint({ width }: { width: number }) {
  const at = useSharedValue(0);
  useEffect(() => {
    at.set(withRepeat(withSequence(withDelay(2600, withTiming(1, { duration: 1100, easing: Easing.bezier(0.45, 0, 0.2, 1) })), withTiming(0, { duration: 0 })), -1));
    return () => cancelAnimation(at);
  }, [at]);
  const runs = useAnimatedStyle(() => ({ transform: [{ translateX: -90 + at.get() * (width + 90) }, { skewX: '-24deg' }] }));
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 16, right: 16, top: 0, bottom: 0, overflow: 'hidden' }}>
      <Animated.View style={[{ width: 64, height: DOCK_H }, runs]}>
        <Svg width={64} height={DOCK_H}><Defs><LinearGradient id="glint" x1="0" y1="0" x2="1" y2="0"><Stop offset="0" stopColor="#FFFFFF" stopOpacity="0" /><Stop offset="0.5" stopColor="#FFFFFF" stopOpacity="0.95" /><Stop offset="1" stopColor="#FFFFFF" stopOpacity="0" /></LinearGradient></Defs><Path d={`M0 0H64V${DOCK_H}H0Z`} fill="url(#glint)" /></Svg>
      </Animated.View>
    </View>
  );
}

export function WorkoutDock({ width }: { width: number }) {
  const router = useRouter();
  const reduced = useReducedMotion();
  const live = useLiveSession(), { session, run, rest, active } = live;
  // Under the session itself it stands still.
  const under = ['/workout', '/cardio-run'].includes(usePathname()), counts = active && !under;
  const [, tick] = useState(0);
  useEffect(() => {
    if (!counts) return;
    const id = setInterval(() => tick((n) => n + 1), 500);
    return () => clearInterval(id);
  }, [counts]);
  // He catches it: the strip gives a little, his head jumps, red light runs out of his eyes.
  const gives = useAnimatedStyle(() => ({ transform: [{ translateY: 3 * caught.get() }] }));
  const jumps = useAnimatedStyle(() => ({ transform: [{ scale: 1 + 0.3 * caught.get() }] }));
  const flares = useAnimatedStyle(() => ({ opacity: caught.get() }));
  if (!active) return null;

  const level = levelOf(live);
  let over: string, name: string, time: string | null, go: '/workout' | '/cardio-run' = '/workout', skips = false;
  if (run) {
    const pos = position(timeline(run.plan), elapsed({ banked: run.banked, resumedAt: run.resumedAt })), look = PHASE[pos.phase?.kind ?? 'cooldown'], set = settingsText(pos.phase?.settings);
    go = '/cardio-run';
    over = !pos.phase ? 'Finished · tap to save' : run.resumedAt === null ? 'Paused' : pos.phase.step ? phaseTitle(run.plan, pos.phase) : `${look.label}${pos.phase.round && run.plan.rounds > 1 ? ` ${pos.phase.round}/${run.plan.rounds}` : ''}`;
    name = `${run.plan.activity}${set ? ` · ${set}` : pos.phase?.cue ? ` · ${pos.phase.cue}` : ''}`;
    time = pos.phase ? formatClock(pos.remaining) : null;
  } else {
    const s = session!, now = currentExercise(s), warm = now?.of ? warmupAhead(s, now.index, useStore.getState().sessions.filter((x) => x.finishedAt)) : null;
    const p = now?.of ? s.plan[now.index] : null, small = p && stepNow(p, s.drafts?.[keyOf(p)]);
    name = now ? exercise(now.exerciseId)?.name ?? '' : s.name;
    skips = !!level.color;
    over = skips ? `${rest.paused !== null ? 'Rest paused' : 'Rest'}${small ? ` · next ${small.words}` : warm ? ` · next warm-up ${warm.n}/${warm.of}` : now?.of ? ` · next set ${now.set}/${now.of}` : ''}`
      : small ? small.words : warm ? `Warm-up ${warm.n} of ${warm.of}` : now?.of ? `Set ${now.set} of ${now.of}` : 'In progress';
    time = formatClock(skips ? level.seconds : s.startedAt ? (nowMs() - Date.parse(s.startedAt)) / 1000 : 0);
  }

  return (
    <Animated.View entering={reduced ? undefined : FadeInDown.duration(240)} exiting={reduced ? undefined : FadeOutDown.duration(160)} style={{ height: DOCK_H }}>
      <Animated.View style={[StyleSheet.absoluteFill, gives]}>
        <DockPlate width={width} />
        {!level.color && !reduced && !under && <Glint width={width} />}
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, flares]}>
          <Svg width={width} height={DOCK_H}><Defs><LinearGradient id="dockFlare" x1="0" y1="0" x2="1" y2="0"><Stop offset="0" stopColor={colors.accent} stopOpacity="0.95" /><Stop offset="1" stopColor={colors.accent} stopOpacity="0" /></LinearGradient></Defs><Path d={cut(width, DOCK_H, 16, 0, 'top')} fill="url(#dockFlare)" /></Svg>
        </Animated.View>
        <View style={styles.row}>
          <Press onPress={() => router.push(go)} haptic={false} label={`${over}, ${name}${time ? `, ${time}` : ''}. Open it`} style={styles.open}>
            <Animated.View style={jumps}><DockFace /></Animated.View>
            <View style={{ flex: 1 }}>
              <T v="footnote" numberOfLines={1} color={SOFT_INK} style={{ fontWeight: '700' }}>{over}</T>
              <T v="headline" numberOfLines={1} color={INK}>{name}</T>
            </View>
            {time ? <T v="title3" color={INK} style={type.num}>{time}</T> : <Icon name="chevron.right" size={14} color={INK} />}
          </Press>
          {skips && <Press onPress={() => useStore.getState().stopRest()} label="Skip rest" style={styles.skip} hitSlop={8}><Icon name="forward.fill" size={13} color={colors.text} /></Press>}
        </View>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  row: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingLeft: FACE_IN, paddingRight: space.lg },
  open: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm },
  skip: { width: 36, height: 36, borderRadius: 2, backgroundColor: INK, alignItems: 'center', justifyContent: 'center', marginRight: -space.xs },
});
