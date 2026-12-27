// The card in the middle: the set now, its load drawn, last time's same set over the wheels. Swipe it sideways
// to turn it over (the exercise, its muscles, every set of last time); throw it up to log the set. Logged, a copy
// flies to its tile and the next card comes forward. The rest has the screen to itself (RestLevel).
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { interpolate, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withSequence, withSpring, withTiming, Easing } from 'react-native-reanimated';
import Svg, { Defs, LinearGradient as SvgGradient, Path, Stop } from 'react-native-svg';
import { scheduleOnRN } from 'react-native-worklets';

import type { LoadParts } from '../../domain/deck';
import type { Exercise, Unit } from '../../domain/types';
import { innerSwipe, releaseInner } from '../../swipeGuard';
import { alpha, colors, radius, type } from '../../theme';
import { faceAfter, settle } from '../cardTurn';
import { Icon, type IconName } from '../Icon';
import { Box, cut, On, Shape } from '../Panel';
import { Press, Row, T } from '../ui';
import { SUPER } from '../WorkoutCard';
import { BodyArt, shotOf } from './BodyArt';
import type { HoldClock } from './holdClock';
import { ROLL, RollingTime } from './HoldTime';
import { LastList, LastTime } from './LastTime';
import { LoadArt, type Load } from './LoadArt';
import { Makeup } from './Makeup';
import { stopWheels } from './Wheel';

const OUT = Easing.bezier(0.23, 1, 0.32, 1);

export interface CardView {
  /** "Set 2", "Drop set 1"; the exercise; "8–12 reps · RIR 2". */
  chip: string; name: string; ask: string; tint: string;
  /** The whole set in words, for VoiceOver. */
  spoken: string;
  /** The superset it is in and its round; tapped, the next exercise of it. */
  group?: { text: string; label: string; onPress: () => void };
  /** What is particular to this set, under what it asks for: which side first, the tempo, the steps after it. */
  facts: string;
  /** What the weight is made of, and the machine it is on. */
  load: { parts: LoadParts; machine: string; /** Weight added where he does not carry it, in large: "+10 kg". */ added?: string };
  art: { load: Load } | { body: { e: Exercise; per: 1 | 5; addedKg: number; unit: Unit } };
  /** The weight suggested, beside what the set asks for: "42.5 kg", "× 12 · RIR 1"; `spoken` in full. */
  tip?: { icon: IconName; big: string; text: string; spoken: string; use: boolean; onUse: () => void; onWhy: () => void };
  pills: { text: string; label?: string; icon?: IconName; tint?: string; onPress: () => void }[];
  /** Left out where there is nothing to compare with. */
  last?: Omit<Parameters<typeof LastTime>[0], 'onPress' | 'small'>;
  /** The timer of a timed set while it runs, and its whole seconds. */
  held?: { clock: HoldClock; now: number };
}

/** How much is cut off the card. */
const CORNER = 18;
function Shell({ tint, children, style }: { tint: string; children?: ReactNode; style?: object }) {
  return <View style={[styles.shell, style]}>
    <Shape fill={['#1B2026', '#0D0F13', '#08090B']} line={alpha(tint, 0.42)} lit={alpha(tint, 0.9)} glow={tint} corner={CORNER} />
    <On ground="#14171C">{children}</On>
  </View>;
}

/** Behind the words, over what stands on the card: dark on the left, gone by the middle, inside the cut of the card. */
const Shade = ({ w, h }: { w: number; h: number }) => (
  <Svg width={w} height={h} style={StyleSheet.absoluteFill} pointerEvents="none">
    <Defs><SvgGradient id="shade" x1="0" y1="0" x2="1" y2="0"><Stop offset="0" stopColor="#0D0F13" stopOpacity={0.94} /><Stop offset="0.39" stopColor="#0D0F13" stopOpacity={0.85} /><Stop offset="0.56" stopColor="#0D0F13" stopOpacity={0} /></SvgGradient></Defs>
    <Path d={cut(w, h, CORNER, 1)} fill="url(#shade)" />
  </Svg>
);

export function DeckCard({ view, finished, behind, logged, flyTo, turned, onTurn, back, onLog, onMore, covered }: {
  /** The set to do or being changed; null once every set is logged. */
  view: CardView | null; finished: { name: string; text: string };
  /** The tints of the next cards, at most two. */
  behind: string[];
  /** Goes up by one with each set logged; the copy flies to `flyTo` points from the left. */
  logged: number; flyTo: () => number;
  turned: boolean; onTurn: (back: boolean) => void; back: ReactNode;
  /** Throwing the card up; undefined when that does nothing. */
  onLog?: () => void; onMore: () => void;
  /** The rest is over it. */
  covered: boolean;
}) {
  const reduced = useReducedMotion();
  const [size, setSize] = useState({ w: 0, h: 0 });
  const tint = view?.tint ?? colors.lime;
  const small = size.h > 0 && size.h < 262;

  // ---- turning over ----
  const turn = useSharedValue(turned ? 1 : 0);
  const from = useSharedValue(0);
  useEffect(() => { turn.set(reduced ? (turned ? 1 : 0) : withSpring(turned ? 1 : 0, { duration: 600, dampingRatio: 0.82 })); }, [turned, reduced, turn]);
  const w = size.w || 340;
  // Each exercise's card, once in sight, tips to the side twice as a finger would turn it: the exercise itself is on its back.
  const ready = !!view && !covered && size.h > 0, tipped = useRef(false);
  useEffect(() => {
    if (!ready || tipped.current || turned || reduced) return;
    tipped.current = true;
    const tip = (to: number) => [withTiming(to, { duration: 300, easing: OUT }), withSpring(0, { duration: 460, dampingRatio: 0.62 })] as const;
    turn.set(withDelay(800, withSequence(...tip(0.13), withDelay(120, tip(0.09)[0]), tip(0)[1])));
  }, [ready, turned, reduced, turn]);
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
  // Once the card is drawn anew: a wheel still rolling is stopped as the throw begins, and what it shows is in the set logged.
  const [thrown, setThrown] = useState(0);
  const throwIt = () => setThrown((n) => n + 1);
  useEffect(() => { if (thrown) onLog?.(); }, [thrown]);
  const throwUp = Gesture.Pan().enabled(!!onLog && !turned).activeOffsetY(-14).failOffsetX([-14, 14])
    .onStart(() => { scheduleOnRN(stopWheels); })
    .onUpdate((e) => lift.set(e.translationY < 0 ? e.translationY : e.translationY * 0.16))
    .onEnd((e) => {
      const go = e.velocityY < -450 || e.translationY < -100;
      lift.set(reduced ? 0 : withSpring(0, { duration: 420, dampingRatio: 0.85, velocity: go ? 0 : e.velocityY }));
      if (go) scheduleOnRN(throwIt);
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
  const stand = useAnimatedStyle(() => ({ transform: [{ translateY: lift.get() - 9 * (1 - rise.get()) }, { scale: (0.95 + 0.05 * rise.get()) }] }));
  const front = useAnimatedStyle(() => ({ transform: [{ perspective: 1600 }, { rotateY: `${interpolate(turn.get(), [0, 1], [0, 180])}deg` }], opacity: turn.get() < 0.5 ? 1 : 0 }));
  /** The arrows that go with it: they show while the card is on its way round. */
  const arrows = useAnimatedStyle(() => ({ opacity: interpolate(turn.get(), [0.02, 0.09, 0.3, 0.5], [0, 1, 1, 0], 'clamp'), transform: [{ translateX: interpolate(turn.get(), [0, 0.13, 0.5], [0, -22, -60], 'clamp') }] }));
  const spun = useAnimatedStyle(() => ({ transform: [{ rotate: `${-220 * turn.get()}deg` }] }));
  const rear = useAnimatedStyle(() => ({ transform: [{ perspective: 1600 }, { rotateY: `${interpolate(turn.get(), [0, 1], [-180, 0])}deg` }], opacity: turn.get() >= 0.5 ? 1 : 0 }));

  const clock = !!view?.held;
  const body = view && 'body' in view.art ? view.art.body : null;
  // Everything stands on the right of the card with the writing down the left; only who lies down has the whole width.
  const lying = !!body && !!shotOf(body).lies, side = !!view && !lying, last = view?.last;
  const [low, setLow] = useState(0);
  // Beside it, last time gets as many lines as are left between the words above and what the weight is made of.
  const [head, setHead] = useState(0), [makeup, setMakeup] = useState(0);
  const made = !!view && (!!view.load.parts.words || !!view.load.machine);
  const groupLine = view?.group && <Press onPress={view.group.onPress} label={view.group.label} hitSlop={8} style={{ flexShrink: 1 }}><T v="footnote" numberOfLines={1} color={SUPER} style={{ fontWeight: '600' }}>{view.group.text}</T></Press>;
  const tip = view?.tip && (
    <Row gap={8} style={{ flexShrink: 1 }}>
      <Press onPress={view.tip.onWhy} haptic={false} hitSlop={8} label={`Why ${view.tip.spoken}`} style={{ flexShrink: 1 }}>
        <Row gap={5}><Icon name={view.tip.icon} size={11} color={view.tip.use ? colors.cyan : colors.lime} />{!!view.tip.big && <T numberOfLines={1} style={{ ...type.num, fontSize: 13, fontWeight: '700', flexShrink: 0 }}>{view.tip.big}</T>}<T numberOfLines={side && !small ? 2 : 1} style={{ ...type.num, fontSize: 13, color: colors.dim, flexShrink: 1 }}>{view.tip.text}</T></Row>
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
              {body && size.h > 0 && <BodyArt {...body} hidden={covered || turned} w={size.w} h={size.h} top={lying ? (small ? 74 : 78) + (clock ? (small ? ROLL / 2 : ROLL) : 0) : 50} bottom={low} tint={tint} />}
              {view && 'load' in view.art && size.h > 0 && <LoadArt load={view.art.load} w={size.w} h={size.h} />}
              {side && size.h > 0 && <Shade w={size.w} h={size.h} />}
              <View onLayout={(e) => setHead(e.nativeEvent.layout.height)} style={{ paddingHorizontal: 15, paddingTop: 12, gap: 5 }}>
                <Row gap={8}>
                  <Box style={[styles.chip, { backgroundColor: alpha(tint, 0.14), borderColor: alpha(tint, 0.45) }]}><T numberOfLines={1} style={{ fontSize: 13, fontWeight: '600', color: tint }}>{view?.chip ?? 'Done'}</T></Box>
                  {side ? <View style={{ flex: 1 }} /> : <T v="headline" numberOfLines={1} style={{ flex: 1, minWidth: 0 }}>{view?.name ?? finished.name}</T>}
                  <Press onPress={onMore} label="More options" hitSlop={6} style={styles.round}><Icon name="ellipsis" size={16} /></Press>
                  <Press onPress={() => onTurn(true)} label="See the exercise and its muscles" hitSlop={6} style={styles.round}><Animated.View style={spun}><Icon name="arrow.triangle.2.circlepath" size={14} /></Animated.View></Press>
                </Row>
                {side && view && (
                  <View style={{ width: '46%', gap: small ? 3 : 6, paddingTop: small ? 0 : 4 }}>
                    <T numberOfLines={small ? 2 : 3} style={{ fontSize: small ? 17 : 21, lineHeight: small ? 20 : 25, fontWeight: '700' }}>{view.name}</T>
                    <View accessible accessibilityLabel={view.spoken}><T style={{ ...type.num, fontSize: 15, fontWeight: '600' }}>{view.ask}</T></View>
                    {!(small && clock) && tip}{groupLine}
                    {!!view.facts && <T numberOfLines={small ? 1 : 2} style={{ ...type.num, fontSize: 13, lineHeight: 17, color: colors.dim }}>{view.facts}</T>}
                    {!!view.load.added && !(small && clock) && <T numberOfLines={1} style={{ ...type.num, fontSize: small ? 26 : 36, lineHeight: small ? 30 : 42, fontWeight: '800', letterSpacing: -1 }}>{view.load.added}</T>}
                  </View>
                )}
                {!side && view && (
                  <Row gap={8} style={{ justifyContent: 'space-between' }}>
                    <View accessible accessibilityLabel={view.spoken} style={{ maxWidth: '65%' }}><T numberOfLines={1} style={{ ...type.num, fontSize: 15, fontWeight: '600' }}>{view.ask}</T></View>
                    {tip ?? groupLine}
                  </Row>
                )}
                {!side && tip && groupLine}
                {!side && !!view?.facts && <T numberOfLines={small ? 1 : 2} style={{ ...type.num, fontSize: 13, lineHeight: 17, color: colors.dim }}>{view.facts}</T>}
              </View>
              <View style={{ flex: 1, minHeight: side && !clock ? 0 : 60 }}>
                {!view && (
                  <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 24 }}>
                    <Icon name="checkmark.circle.fill" size={44} color={colors.lime} />
                    <T v="label" color={colors.dim} style={{ textAlign: 'center' }}>{finished.text}</T>
                  </View>
                )}
                {view?.held && <View style={{ paddingHorizontal: 15 }}><RollingTime {...view.held} /></View>}
              </View>
              <View onLayout={(e) => setLow(e.nativeEvent.layout.height)}>
              <View onLayout={(e) => setMakeup(e.nativeEvent.layout.height)}>
              {view && (made || view.pills.length > 0) && (
                <Row gap={8} style={{ paddingHorizontal: 15, paddingTop: 4, paddingBottom: view.last ? 8 : 13, minHeight: 32, justifyContent: 'space-between', ...(side ? { flexDirection: 'column', alignItems: 'flex-start', width: '52%' } : null) }}>
                  <Makeup parts={view.load.parts} more={view.load.machine} />
                  {view.pills.length > 0 && (
                    <Row gap={side ? 6 : 8} style={side ? { width: '100%', flexDirection: 'column', alignItems: 'flex-start' } : null}>
                      {view.pills.slice(0, side && small ? 1 : 2).map((p) => (
                        <Press key={p.text} onPress={p.onPress} label={p.label} hitSlop={4} style={{ flexShrink: 1, maxWidth: view.pills.length > 1 && !side ? 110 : 210 }}>
                          <Box style={[styles.pill, p.tint ? { borderColor: alpha(p.tint, 0.5) } : null]}>{p.icon && <Icon name={p.icon} size={11} color={p.tint ?? colors.dim} />}<T numberOfLines={1} style={{ fontSize: 12, fontWeight: '600', color: p.tint ?? colors.text, flexShrink: 1 }}>{p.text}</T></Box>
                        </Press>
                      ))}
                    </Row>
                  )}
                </Row>
              )}
              </View>
              {last && (side ? <LastList {...last} room={head ? size.h - head - makeup - (clock ? ROLL : 0) - 4 : 64} onPress={() => onTurn(true)} /> : <LastTime {...last} small={size.h < 330} onPress={() => onTurn(true)} />)}
              </View>
              <Animated.View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.arrows, arrows]}><Icon name="chevron.left" size={26} color={colors.text} /><Icon name="chevron.left" size={26} color={alpha(colors.text, 0.5)} /></Animated.View>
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
  shell: { overflow: 'hidden' },
  chip: { height: 26, paddingHorizontal: 10, borderRadius: radius.sm, borderWidth: 1, justifyContent: 'center', maxWidth: 170 },
  round: { width: 32, height: 32, borderRadius: radius.md, backgroundColor: alpha('#FFFFFF', 0.08), alignItems: 'center', justifyContent: 'center' },
  arrows: { position: 'absolute', right: 4, top: '46%', flexDirection: 'row' },
  pill: { height: 28, paddingHorizontal: 10, borderRadius: radius.sm, flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: '#1B2026', borderWidth: StyleSheet.hairlineWidth, borderColor: colors.hairline },
});
