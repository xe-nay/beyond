// The rest, over the whole workout: the screen is full of the next set's colour and it drains as the rest runs;
// empty, it is gone and the workout is there. Only the time, what comes next and three buttons. The words are drawn twice, light on the
// dark and dark on the colour, so the edge of the colour runs through them: it moves with transforms alone, on
// the UI thread. Tap the time to pause it; pull the screen down, tap the next set or the arrow for the workout under
// it, while the rest goes on: a new rest dips once to show it. Put aside, the rest is a button that drains the same way.
import { useEffect, useRef, type ReactNode } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { Easing, FadeIn, FadeOut, interpolate, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { formatClock } from '../../domain/intervals';
import { useStore } from '../../store';
import { alpha, colors, radius, type } from '../../theme';
import { settle } from '../cardTurn';
import { Icon } from '../Icon';
import { Press, T } from '../ui';
import { useRestClock } from './restClock';

/** Words on the colour. */
const INK = '#04171B';
/** Room kept for a coach's tip over the buttons, so it never covers what comes next. */
const TIP = 200;
/** How far a new rest dips to show the workout under it, in points. */
const DIP = 44;
/** A finger already on its way finds a button where it was before the dip. */
const UP = { top: DIP };
/** The button's width: its colour runs all along it. */
const WIDE = 112;
const OUT = Easing.bezier(0.23, 1, 0.32, 1);

interface NextSet { chip: string; text: string; tint: string }

/** `folded`: the workout is open over it. `children` stands above the buttons (a coach's tip); `room` is kept free under the time for what stands
 * over the rest, and while that is there (`behind`) VoiceOver is with it, not here. */
export function RestLevel({ name, next, folded, onFold, room = 0, behind = false, children }: { name: string; next: NextSet | null; folded: boolean; onFold: () => void; room?: number; behind?: boolean; children?: ReactNode }) {
  const rest = useRestClock();
  const reduced = useReducedMotion();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const { pauseRest, resumeRest, addRest, stopRest } = useStore.getState();
  const down = useAnimatedStyle(() => ({ transform: [{ translateY: rest.f.get() * height }] }));
  const back = useAnimatedStyle(() => ({ transform: [{ translateY: -rest.f.get() * height }] }));
  // Pulled down it follows the finger; let go far or fast enough it leaves, else it goes back up.
  const pull = useSharedValue(0);
  const open = rest.active && !folded, dipped = useRef(false);
  useEffect(() => { if (!rest.active) dipped.current = false; }, [rest.active]);
  useEffect(() => {
    // Put aside, it is set back once it is out of sight, so it never opens a frame too low.
    if (!open) { const t = setTimeout(() => pull.set(0), 260); return () => clearTimeout(t); }
    if (reduced || dipped.current) { pull.set(0); return; }
    dipped.current = true;
    pull.set(withSequence(withTiming(0, { duration: 0 }), withDelay(900, withTiming(DIP, { duration: 420, easing: OUT })), withSpring(0, { duration: 520, dampingRatio: 0.6 })));
  }, [open, reduced, pull]);
  const drag = Gesture.Pan().withTestId('rest-pull').activeOffsetY(14).failOffsetY(-14).failOffsetX([-28, 28])
    .onUpdate((e) => pull.set(Math.max(0, e.translationY)))
    .onEnd((e) => {
      if (e.translationY > 120 || (e.velocityY > 600 && e.translationY > 24)) {
        scheduleOnRN(settle);
        if (reduced) scheduleOnRN(onFold);
        else pull.set(withTiming(height, { duration: 220, easing: OUT }, (done) => { if (done) scheduleOnRN(onFold); }));
      } else pull.set(reduced ? 0 : withSpring(0, { duration: 400, dampingRatio: 0.85, velocity: e.velocityY }));
    })
    .onFinalize((_, ended) => { if (!ended) pull.set(0); });
  /** One arrow after the other as it comes down. */
  const falls = (k: number) => () => { 'worklet'; return { opacity: interpolate(pull.get(), [k * 12, k * 12 + 16, 150, 220], [0, 0.9 - k * 0.2, 0.9 - k * 0.2, 0], 'clamp'), transform: [{ translateY: interpolate(pull.get(), [0, DIP], [-8, 0], 'clamp') }] }; };
  const fall = [useAnimatedStyle(falls(0)), useAnimatedStyle(falls(1)), useAnimatedStyle(falls(2))];
  const pulled = useAnimatedStyle(() => ({ transform: [{ translateY: pull.get() }], borderRadius: Math.min(radius.xl, pull.get() / 4) }));
  if (!open) return null;

  const color = rest.final ? colors.lime : next?.tint ?? colors.cyan;
  const time = formatClock(rest.left);
  const size = Math.min(time.length > 5 ? 84 : time.length > 4 ? 104 : 128, width * 0.33);
  const face = (ink: string, on: string) => {
    const soft = { color: ink, opacity: 0.62 };
    return (
      <View style={{ flex: 1, paddingTop: insets.top + 6, paddingBottom: Math.max(insets.bottom, 12) + 8, paddingHorizontal: 20 }}>
        <View style={{ height: 44, justifyContent: 'center' }}>
          <T v="headline" numberOfLines={1} style={{ color: ink, textAlign: 'center', marginHorizontal: 48 }}>{name}</T>
          <Press onPress={onFold} label="Back to the workout, the rest goes on" hitSlop={8} style={[styles.round, { position: 'absolute', left: 0, top: 2, backgroundColor: on }]}><Icon name="chevron.down" size={18} color={ink} /></Press>
        </View>
        <View style={styles.falls} pointerEvents="none">{fall.map((s, k) => <Animated.View key={k} style={[{ marginTop: k ? -7 : 0 }, s]}><Icon name="chevron.down" size={22} color={ink} /></Animated.View>)}</View>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 20, paddingBottom: Math.max(room, children ? TIP : 0) }}>
          <Press onPress={() => (rest.paused ? resumeRest() : pauseRest())} label={rest.paused ? `${time} left, paused. Resume the rest` : `${time} left. Pause the rest`} style={{ alignItems: 'center' }}>
            <Text allowFontScaling={false} numberOfLines={1} style={{ ...type.num, fontSize: size, lineHeight: size * 1.08, fontWeight: '700', letterSpacing: size * -0.03, color: ink, opacity: rest.paused ? 0.45 : 1 }}>{time}</Text>
            <View style={{ height: 20, justifyContent: 'center', opacity: 0.55 }}><Icon name={rest.paused ? 'play.fill' : 'pause.fill'} size={15} color={ink} /></View>
          </Press>
          {next && (
            <Press onPress={onFold} label={`Next: ${next.chip}, ${next.text}. Change it`} hitSlop={10} style={{ alignItems: 'center', gap: 3, maxWidth: width - 40 }}>
              <T v="footnote" numberOfLines={1} style={soft}>Next · {next.chip}</T>
              <T numberOfLines={1} style={{ ...type.num, fontSize: 20, lineHeight: 26, fontWeight: '700', color: ink }}>{next.text}</T>
              <T v="footnote" style={soft}>tap to change</T>
            </Press>
          )}
        </View>
        {/* As tall as where they take a tap: iOS asks the row first, and what is outside it never reaches a button. */}
        <View pointerEvents="box-none" style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 12, height: 58 + DIP, marginTop: -DIP }}>
          <Press onPress={() => addRest(-15)} label="15 seconds less" hitSlop={UP} style={[styles.side, { backgroundColor: on }]}><T style={[styles.act, { color: ink }]}>−15</T></Press>
          <Press onPress={stopRest} label="Skip rest" hitSlop={UP} style={[styles.skip, { backgroundColor: on }]}><T style={[styles.act, { color: ink }]}>Skip rest</T></Press>
          <Press onPress={() => addRest(15)} label="15 seconds more" hitSlop={UP} style={[styles.side, { backgroundColor: on }]}><T style={[styles.act, { color: ink }]}>+15</T></Press>
        </View>
      </View>
    );
  };
  return (
    <Animated.View entering={reduced ? undefined : FadeIn.duration(180)} exiting={reduced ? undefined : FadeOut.duration(180)} style={[StyleSheet.absoluteFill, { zIndex: 60 }]} accessibilityViewIsModal={!behind} accessibilityElementsHidden={behind} importantForAccessibility={behind ? 'no-hide-descendants' : 'auto'} onAccessibilityEscape={onFold}>
      <GestureDetector gesture={drag}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: colors.black, overflow: 'hidden' }, pulled]}>
      {face(colors.text, alpha('#FFFFFF', 0.1))}
      <Animated.View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.colour, { height, backgroundColor: color }, down]}>
        <Animated.View style={[{ height }, back]}>{face(INK, alpha(INK, 0.12))}</Animated.View>
      </Animated.View>
      {children && <View style={{ position: 'absolute', left: 0, right: 0, bottom: Math.max(insets.bottom, 12) + 74 }}>{children}</View>}
      </Animated.View>
      </GestureDetector>
    </Animated.View>
  );
}

/** The rest still running while the workout is open over it: the same level lying down, running out to the left, and the way back to it. */
export function RestButton({ onPress }: { onPress: () => void }) {
  const rest = useRestClock();
  const over = useAnimatedStyle(() => ({ transform: [{ translateX: -rest.f.get() * WIDE }] }));
  const back = useAnimatedStyle(() => ({ transform: [{ translateX: rest.f.get() * WIDE }] }));
  if (!rest.active) return null;
  const time = formatClock(rest.left);
  const face = (ink: string) => <View style={styles.face}><Icon name="timer" size={17} color={ink} /><T style={[styles.act, { color: ink, opacity: rest.paused ? 0.55 : 1 }]}>{time}</T></View>;
  return (
    <Press onPress={onPress} label={`Rest, ${time} left${rest.paused ? ', paused' : ''}. Open it`} style={styles.level}>
      {face(colors.text)}
      <Animated.View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.run, { backgroundColor: rest.final ? colors.lime : colors.cyan }, over]}>
        <Animated.View style={back}>{face(INK)}</Animated.View>
      </Animated.View>
    </Press>
  );
}

const styles = StyleSheet.create({
  colour: { position: 'absolute', left: 0, right: 0, top: 0, overflow: 'hidden' },
  round: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  falls: { position: 'absolute', left: 0, right: 0, top: '15%', alignItems: 'center' },
  level: { width: WIDE, height: 52, borderRadius: 26, overflow: 'hidden', backgroundColor: colors.surface2 },
  run: { position: 'absolute', left: 0, top: 0, width: WIDE, height: 52, overflow: 'hidden' },
  face: { width: WIDE, height: 52, flexDirection: 'row', gap: 7, alignItems: 'center', justifyContent: 'center' },
  side: { width: 58, height: 58, borderRadius: 29, alignItems: 'center', justifyContent: 'center' },
  skip: { flex: 1, height: 58, borderRadius: 29, alignItems: 'center', justifyContent: 'center' },
  act: { ...type.num, fontSize: 17, fontWeight: '700' },
});
