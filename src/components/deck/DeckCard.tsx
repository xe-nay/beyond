// The card in the middle: the set now, its load drawn, last time's same set over the wheels. Swipe it sideways
// to turn it over (the exercise, its muscles, every set of last time); throw it up to log the set. During a rest
// its edge drains with the time left, a large clock rolls and the next load puts itself together. Logged, a copy
// flies to its tile and the next card comes forward.
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { interpolate, useAnimatedProps, useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withSpring, withTiming, Easing, type SharedValue } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { scheduleOnRN } from 'react-native-worklets';

import { formatClock } from '../../domain/intervals';
import type { Exercise, Unit } from '../../domain/types';
import { useStore } from '../../store';
import { innerSwipe, releaseInner } from '../../swipeGuard';
import { alpha, colors, radius, type } from '../../theme';
import { faceAfter, settle } from '../cardTurn';
import { Icon, type IconName } from '../Icon';
import { Press, Row, T } from '../ui';
import { SUPER } from '../WorkoutCard';
import { BodyArt } from './BodyArt';
import { LastTime } from './LastTime';
import { LoadArt, type Load } from './LoadArt';
import { useRestClock } from './restClock';

const OUT = Easing.bezier(0.23, 1, 0.32, 1);

export interface CardView {
  /** "Set 2", "Drop set 1"; the exercise; "8–12 reps · RIR 2". */
  chip: string; name: string; ask: string; tint: string;
  /** The whole set in words, for VoiceOver. */
  spoken: string;
  /** The superset it is in and its round; tapped, the next exercise of it. */
  group?: { text: string; label: string; onPress: () => void };
  facts: string; loadLine: string;
  art: { load: Load } | { body: { e: Exercise; attachment?: string; sex: 'male' | 'female'; count: number; lo: number; hi: number; per: 1 | 5; addedKg: number; unit: Unit; band: boolean } };
  /** The weight suggested, on the card: "42.5 kg", "for 12 reps at RIR 1"; `brief` ("× 12 · RIR 1") beside the clock. */
  tip?: { icon: IconName; big: string; text: string; brief?: string; use: boolean; onUse: () => void; onWhy: () => void };
  pills: { text: string; label?: string; icon?: IconName; tint?: string; onPress: () => void }[];
  last: Omit<Parameters<typeof LastTime>[0], 'onPress' | 'small'>;
  /** Seconds held so far, while the hold timer runs. */
  held: number | null;
}

/** Rolling digits: each turns to its next value as on a counter. */
function Rolling({ text, color, beat }: { text: string; color: string; beat: boolean }) {
  const pulse = useSharedValue(1);
  const reduced = useReducedMotion();
  useEffect(() => { if (beat && !reduced) pulse.set(withSequence(withTiming(1.05, { duration: 90 }), withTiming(1, { duration: 300, easing: OUT }))); }, [text, beat, reduced, pulse]);
  const s = useAnimatedStyle(() => ({ transform: [{ scale: pulse.get() }] }));
  return (
    <Animated.View style={[{ flexDirection: 'row', transformOrigin: 'left center' }, s]} accessible accessibilityRole="timer" accessibilityLabel={text}>
      {[...text].map((c, i) => (c === ':' ? <T key={`c${i}`} style={[styles.digit, { color, width: 16 }]}>:</T> : <Digit key={text.length - i} n={+c} color={color} still={reduced} />))}
    </Animated.View>
  );
}
function Digit({ n, color, still }: { n: number; color: string; still: boolean }) {
  const y = useSharedValue(-n * ROLL);
  useEffect(() => { y.set(still ? -n * ROLL : withTiming(-n * ROLL, { duration: 340, easing: OUT })); }, [n, still, y]);
  const s = useAnimatedStyle(() => ({ transform: [{ translateY: y.get() }] }));
  return (
    <View style={{ height: ROLL, width: 36, overflow: 'hidden' }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Animated.View style={s}>{[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => <T key={d} style={[styles.digit, { color }]}>{d}</T>)}</Animated.View>
    </View>
  );
}
const ROLL = 60;

const APath = Animated.createAnimatedComponent(Path);
const R = 26;
/** The card's edge as one line from the top middle around, draining as the rest runs, with a light at its end. */
function Edge({ w, h, f, color }: { w: number; h: number; f: SharedValue<number>; color: string }) {
  const x1 = w - 2, y1 = h - 2, m = w / 2;
  const d = `M${m} 2H${x1 - R}A${R} ${R} 0 0 1 ${x1} ${2 + R}V${y1 - R}A${R} ${R} 0 0 1 ${x1 - R} ${y1}H${2 + R}A${R} ${R} 0 0 1 2 ${y1 - R}V${2 + R}A${R} ${R} 0 0 1 ${2 + R} 2Z`;
  const arc = (Math.PI / 2) * R, flat = m - 2 - R, up = h - 4 - 2 * R, wide = w - 4 - 2 * R;
  const L = 2 * flat + 2 * up + wide + 4 * arc;
  const line = useAnimatedProps(() => ({ strokeDashoffset: L * f.get() }));
  const dot = useAnimatedStyle(() => {
    let s = L * (1 - f.get());
    const turn = (cx: number, cy: number, from: number) => { const a = from + s / R; return [cx + R * Math.cos(a), cy + R * Math.sin(a)]; };
    let p = [m, 2];
    const legs = [flat, arc, up, arc, wide, arc, up, arc, flat];
    let i = 0;
    while (i < 8 && s > legs[i]) { s -= legs[i]; i++; }
    if (i === 0) p = [m + s, 2];
    else if (i === 1) p = turn(x1 - R, 2 + R, -Math.PI / 2);
    else if (i === 2) p = [x1, 2 + R + s];
    else if (i === 3) p = turn(x1 - R, y1 - R, 0);
    else if (i === 4) p = [x1 - R - s, y1];
    else if (i === 5) p = turn(2 + R, y1 - R, Math.PI / 2);
    else if (i === 6) p = [2, y1 - R - s];
    else if (i === 7) p = turn(2 + R, 2 + R, Math.PI);
    else p = [2 + R + s, 2];
    return { transform: [{ translateX: p[0] - 11 }, { translateY: p[1] - 11 }] };
  });
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg width={w} height={h}>
        <Path d={d} stroke={alpha('#FFFFFF', 0.1)} strokeWidth={4} fill="none" />
        <APath d={d} stroke={color} strokeWidth={4} strokeLinecap="round" fill="none" strokeDasharray={`${L} ${L}`} animatedProps={line} />
      </Svg>
      <Animated.View style={[styles.head, { backgroundColor: alpha(color, 0.3) }, dot]}><View style={styles.headDot} /></Animated.View>
    </View>
  );
}

function Shell({ tint, children, style }: { tint: string; children?: ReactNode; style?: object }) {
  return <LinearGradient colors={['#13243F', '#0B1220', '#070B14']} locations={[0, 0.52, 1]} start={{ x: 0, y: 0 }} end={{ x: 0.75, y: 1 }} style={[styles.shell, { borderColor: alpha(tint, 0.4) }, style]}>{children}</LinearGradient>;
}

export function DeckCard({ view, finished, quiet, behind, logged, flyTo, turned, onTurn, back, onLog, onMore }: {
  /** The set to do or being changed; null once every set is logged. */
  view: CardView | null; finished: { name: string; text: string };
  /** A logged set is being changed: the rest keeps running, but not on this card. */
  quiet: boolean;
  /** The tints of the next cards, at most two. */
  behind: string[];
  /** Goes up by one with each set logged; the copy flies to `flyTo` points from the left. */
  logged: number; flyTo: () => number;
  turned: boolean; onTurn: (back: boolean) => void; back: ReactNode;
  /** Throwing the card up; undefined when that does nothing. */
  onLog?: () => void; onMore: () => void;
}) {
  const reduced = useReducedMotion();
  const rest = useRestClock(quiet);
  const { pauseRest, resumeRest, addRest } = useStore.getState();
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [art, setArt] = useState({ w: 0, h: 0 });
  const tint = view?.tint ?? colors.lime;
  const small = size.h > 0 && size.h < 262;

  // ---- turning over ----
  const turn = useSharedValue(turned ? 1 : 0);
  const from = useSharedValue(0);
  useEffect(() => { turn.set(reduced ? (turned ? 1 : 0) : withSpring(turned ? 1 : 0, { duration: 600, dampingRatio: 0.82 })); }, [turned, reduced, turn]);
  const w = size.w || 340;
  const lift = useSharedValue(0);
  const swipe = Gesture.Pan().activeOffsetX([-16, 16]).failOffsetY([-12, 12])
    .onStart(() => { innerSwipe.set(1); from.set(turn.get()); })
    .onUpdate((e) => turn.set(Math.max(-0.1, Math.min(1.1, from.get() - e.translationX / (w * 0.9)))))
    .onEnd((e) => {
      const to = faceAfter(from.get(), e);
      turn.set(reduced ? withTiming(to, { duration: 1 }) : withSpring(to, { duration: 600, dampingRatio: 0.82, velocity: -e.velocityX / (w * 0.9) }));
      scheduleOnRN(onTurn, to === 1);
      scheduleOnRN(settle);
    })
    .onFinalize(() => scheduleOnRN(releaseInner));
  // ---- throwing it up logs the set ----
  const throwUp = Gesture.Pan().enabled(!!onLog && !turned).activeOffsetY(-14).failOffsetX([-14, 14])
    .onUpdate((e) => lift.set(e.translationY < 0 ? e.translationY : e.translationY * 0.16))
    .onEnd((e) => {
      const go = e.velocityY < -450 || e.translationY < -100;
      lift.set(reduced ? 0 : withSpring(0, { duration: 420, dampingRatio: 0.85, velocity: go ? 0 : e.velocityY }));
      if (go && onLog) scheduleOnRN(onLog);
    });

  // ---- a set logged: the copy flies, the next card comes forward ----
  const [ghost, setGhost] = useState<{ n: number; chip: string; tint: string; x: number } | null>(null);
  const shown = useRef(view);
  const fly = useSharedValue(1);
  const rise = useSharedValue(1);
  const first = useRef(logged);
  useEffect(() => {
    if (first.current !== logged && !reduced) {
      first.current = logged;
      if (shown.current) { setGhost({ n: logged, chip: shown.current.chip, tint: shown.current.tint, x: flyTo() }); fly.set(0); fly.set(withTiming(1, { duration: 430, easing: Easing.bezier(0.5, 0, 0.2, 1) }, (ok) => { if (ok) scheduleOnRN(setGhost, null); })); }
      rise.set(0); rise.set(withSpring(1, { duration: 480, dampingRatio: 0.78 }));
    }
    shown.current = view;
  });
  const ghostStyle = useAnimatedStyle(() => { const p = fly.get(); return { opacity: interpolate(p, [0, 0.6, 1], [1, 0.9, 0]), transform: [{ translateX: ((ghost?.x ?? 0) - w / 2) * p }, { translateY: -(size.h / 2 + 46) * p }, { scale: 1 - 0.78 * p }] }; });
  // The rest over: a small breath, so it is seen without looking for it.
  const breath = useSharedValue(1);
  const was = useRef(rest.active);
  useEffect(() => {
    if (was.current && !rest.active && !reduced) breath.set(withSequence(withTiming(1.03, { duration: 120 }), withTiming(1, { duration: 260, easing: OUT })));
    was.current = rest.active;
  }, [rest.active, reduced, breath]);

  const stand = useAnimatedStyle(() => ({ transform: [{ translateY: lift.get() - 9 * (1 - rise.get()) }, { scale: (0.95 + 0.05 * rise.get()) * breath.get() }] }));
  const front = useAnimatedStyle(() => ({ transform: [{ perspective: 1600 }, { rotateY: `${interpolate(turn.get(), [0, 1], [0, 180])}deg` }], opacity: turn.get() < 0.5 ? 1 : 0 }));
  const rear = useAnimatedStyle(() => ({ transform: [{ perspective: 1600 }, { rotateY: `${interpolate(turn.get(), [0, 1], [-180, 0])}deg` }], opacity: turn.get() >= 0.5 ? 1 : 0 }));

  // Under the clock the load stands a little smaller, or behind it where there is little room.
  const clock = rest.active || view?.held !== null && view?.held !== undefined;
  const near = useSharedValue(clock ? 1 : 0);
  useEffect(() => { near.set(reduced ? (clock ? 1 : 0) : withTiming(clock ? 1 : 0, { duration: 400, easing: OUT })); }, [clock, reduced, near]);
  // The drawing's room: a little past its own box at the bottom, lower under a suggestion, and under the clock.
  const drawn = art.h + 22, top = view?.tip && !clock ? 16 : 0;
  const under = Math.max(0.35, (art.h + 34 - ROLL) / Math.max(1, drawn));
  const place = useAnimatedStyle(() => { const p = near.get(); return { transform: [{ translateY: top * (1 - p) + (ROLL - 4 - (drawn * (1 - under)) / 2) * p }, { scale: 1 - (1 - under) * p }] }; });
  const edge = rest.final ? colors.lime : tint;
  const body = view && 'body' in view.art ? view.art.body : null;
  // A body and a stack stand in the middle down to the bottom row, so its words keep to the left of them
  // (on one line each where the card is low).
  const tall = !small && (!!body || (!!view && 'load' in view.art && view.art.load.kind === 'stack'));
  // The weight suggested. During a rest, when the next weight is put on, it stands on the line above the clock.
  const tip = view?.tip && (
    <Row gap={6} style={styles.tip}>
      <Press onPress={view.tip.onWhy} haptic={false} label={`Why ${view.tip.big} ${view.tip.text}`} style={{ flexShrink: 1 }}>
        <Row gap={5}><Icon name={view.tip.icon} size={11} color={view.tip.use ? colors.cyan : colors.lime} />{!!view.tip.big && <T numberOfLines={1} style={{ ...type.num, fontSize: 13, fontWeight: '700', flexShrink: 0 }}>{view.tip.big}</T>}<T numberOfLines={1} style={{ ...type.num, fontSize: 13, color: colors.dim, flexShrink: 1 }}>{(rest.active && view.tip.brief) || view.tip.text}</T></Row>
      </Press>
      {view.tip.use && <Press onPress={view.tip.onUse} label="Use the suggested weight" hitSlop={10}><T style={{ fontSize: 13, fontWeight: '700', color: colors.cyan }}>Use</T></Press>}
    </Row>
  );

  return (
    <View style={{ flex: 1, marginTop: 14 }} onLayout={(e) => { const { width, height } = e.nativeEvent.layout; setSize((s) => (s.w === width && s.h === height ? s : { w: width, h: height })); }}>
      {behind.slice(0, 2).map((c, i) => <View key={i} pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: i ? 0.38 : 0.62, zIndex: -i, transformOrigin: 'top', transform: [{ translateY: -9 * (i + 1) }, { scale: 1 - 0.05 * (i + 1) }] }]}><Shell tint={c} style={{ flex: 1 }} /></View>).reverse()}
      <GestureDetector gesture={Gesture.Race(swipe, throwUp)}>
        <Animated.View style={[StyleSheet.absoluteFill, stand]}>
          <Animated.View style={[StyleSheet.absoluteFill, front]} pointerEvents={turned ? 'none' : 'auto'} accessibilityElementsHidden={turned} importantForAccessibility={turned ? 'no-hide-descendants' : 'auto'}>
            <Shell tint={tint} style={{ flex: 1 }}>
              <View style={{ paddingHorizontal: 15, paddingTop: 12, gap: 5 }}>
                <Row gap={8}>
                  <View style={[styles.chip, { backgroundColor: alpha(tint, 0.14), borderColor: alpha(tint, 0.45) }]}><T numberOfLines={1} style={{ fontSize: 13, fontWeight: '600', color: tint }}>{view?.chip ?? 'Done'}</T></View>
                  <T v="headline" numberOfLines={1} style={{ flex: 1, minWidth: 0 }}>{view?.name ?? finished.name}</T>
                  <Press onPress={onMore} label="More options" hitSlop={6} style={styles.round}><Icon name="ellipsis" size={16} /></Press>
                  <Press onPress={() => onTurn(true)} label="See the exercise and its muscles" hitSlop={6} style={styles.round}><Icon name="arrow.triangle.2.circlepath" size={14} /></Press>
                </Row>
                {view && (
                  <Row gap={8} style={{ justifyContent: 'space-between' }}>
                    <View accessible accessibilityLabel={view.spoken}><T numberOfLines={1} style={{ ...type.num, fontSize: 15, fontWeight: '600' }}>{view.ask}</T></View>
                    {rest.active && tip ? <View style={{ flexShrink: 1 }}>{tip}</View> : view.group && <Press onPress={view.group.onPress} label={view.group.label} hitSlop={8} style={{ flexShrink: 1 }}><T v="footnote" numberOfLines={1} color={SUPER} style={{ fontWeight: '600' }}>{view.group.text}</T></Press>}
                  </Row>
                )}
              </View>
              <View style={{ flex: 1, minHeight: 60 }} onLayout={(e) => { const { width, height } = e.nativeEvent.layout; setArt((s) => (s.w === width && s.h === height ? s : { w: width, h: height })); }}>
                {view && art.h > 0 && (
                  <Animated.View style={[{ position: 'absolute', left: body && !view.pills.length ? 30 : 0, top: 0, width: art.w, height: drawn }, place]} pointerEvents="none">
                    {body ? <BodyArt {...body} w={art.w} h={drawn} tint={edge} count={view.held ?? (rest.active ? Math.floor(rest.share * body.count) : body.count)} />
                      : 'load' in view.art && <LoadArt load={view.art.load} w={art.w} h={drawn} f={rest.f} tint={tint} />}
                  </Animated.View>
                )}
                {!view && !rest.active && (
                  <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 24 }}>
                    <Icon name="checkmark.circle.fill" size={44} color={colors.lime} />
                    <T v="label" color={colors.dim} style={{ textAlign: 'center' }}>{finished.text}</T>
                  </View>
                )}
                {rest.active ? (
                  <Row style={{ paddingHorizontal: 15, height: ROLL, justifyContent: 'space-between' }}>
                    <Rolling text={formatClock(rest.left)} color={rest.final ? colors.lime : colors.text} beat={rest.final} />
                    <Row gap={6}>
                      <Press onPress={() => addRest(-15)} label="15 seconds less" style={styles.rest}><T style={styles.restText}>−15</T></Press>
                      <Press onPress={() => (rest.paused ? resumeRest() : pauseRest())} label={rest.paused ? 'Resume the rest' : 'Pause the rest'} style={styles.rest}><Icon name={rest.paused ? 'play.fill' : 'pause.fill'} size={14} /></Press>
                      <Press onPress={() => addRest(15)} label="15 seconds more" style={styles.rest}><T style={styles.restText}>+15</T></Press>
                    </Row>
                  </Row>
                ) : view?.held !== null && view?.held !== undefined ? (
                  <View style={{ paddingHorizontal: 15 }}><Rolling text={formatClock(view.held)} color={view.held >= (body?.lo ?? 0) ? colors.lime : colors.text} beat={false} /></View>
                ) : tip && <View style={{ marginLeft: 13, marginTop: 6, maxWidth: '94%', alignSelf: 'flex-start' }}>{tip}</View>}
              </View>
              {view && (
                <Row gap={6} style={{ paddingHorizontal: 15, paddingVertical: 7, minHeight: 40 }}>
                  <View style={{ flex: 1, minWidth: 0 }}><View style={tall ? { maxWidth: 116 } : null}>
                    {!!view.facts && <T numberOfLines={small && !tall ? 1 : 2} style={{ ...type.num, fontSize: 12, lineHeight: 15, fontWeight: '600' }}>{view.facts}</T>}
                    <T numberOfLines={view.facts && !tall ? 1 : 2} style={{ ...type.num, fontSize: 12, lineHeight: 15, color: colors.dim }}>{rest.active && rest.short && !rest.paused ? (Math.floor(rest.left / 4) % 2 ? 'Breathe in' : 'Breathe out') : view.loadLine}</T>
                  </View></View>
                  {view.pills.slice(0, 2).map((p) => (
                    <Press key={p.text} onPress={p.onPress} label={p.label} hitSlop={4} style={{ maxWidth: view.pills.length > 1 ? 150 : 210 }}>
                      <View style={[styles.pill, p.tint ? { borderColor: alpha(p.tint, 0.5) } : null]}>{p.icon && <Icon name={p.icon} size={11} color={p.tint ?? colors.dim} />}<T numberOfLines={1} style={{ fontSize: 12, fontWeight: '600', color: p.tint ?? colors.text, flexShrink: 1 }}>{p.text}</T></View>
                    </Press>
                  ))}
                </Row>
              )}
              {view && <LastTime {...view.last} small={small} onPress={() => onTurn(true)} />}
              {rest.active && size.w > 0 && <Edge w={size.w - 1} h={size.h - 1} f={rest.f} color={edge} />}
            </Shell>
          </Animated.View>
          <Animated.View style={[StyleSheet.absoluteFill, rear]} pointerEvents={turned ? 'auto' : 'none'} accessibilityElementsHidden={!turned} importantForAccessibility={turned ? 'auto' : 'no-hide-descendants'}>
            <Shell tint={tint} style={{ flex: 1 }}>{back}</Shell>
          </Animated.View>
        </Animated.View>
      </GestureDetector>
      {ghost && (
        <Animated.View key={ghost.n} pointerEvents="none" style={[StyleSheet.absoluteFill, { zIndex: 40 }, ghostStyle]}>
          <Shell tint={ghost.tint} style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><Icon name="checkmark" size={72} color={ghost.tint} /><T v="title" color={ghost.tint}>{ghost.chip}</T></Shell>
        </Animated.View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  shell: { borderRadius: radius.xl, borderWidth: 1, overflow: 'hidden' },
  chip: { height: 26, paddingHorizontal: 10, borderRadius: 13, borderWidth: 1, justifyContent: 'center', maxWidth: 170 },
  round: { width: 32, height: 32, borderRadius: 16, backgroundColor: alpha('#FFFFFF', 0.08), alignItems: 'center', justifyContent: 'center' },
  digit: { ...type.num, fontSize: 58, lineHeight: ROLL, height: ROLL, fontWeight: '700', letterSpacing: -1.5, textAlign: 'center' },
  rest: { width: 42, height: 42, borderRadius: 21, backgroundColor: alpha('#FFFFFF', 0.12), alignItems: 'center', justifyContent: 'center' },
  restText: { ...type.num, fontSize: 14, fontWeight: '700' },
  head: { position: 'absolute', left: 0, top: 0, width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  headDot: { width: 9, height: 9, borderRadius: 4.5, backgroundColor: '#FFFFFF' },
  tip: { height: 28, paddingHorizontal: 11, borderRadius: 14, backgroundColor: alpha('#0D1A2E', 0.92), borderWidth: 1, borderColor: alpha(colors.cyan, 0.3) },
  pill: { height: 28, paddingHorizontal: 10, borderRadius: 14, flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: '#1A2536', borderWidth: StyleSheet.hairlineWidth, borderColor: colors.hairline },
});
