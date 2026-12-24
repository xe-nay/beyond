// The rest, over the whole workout: the screen is full of the next set's colour and it drains as the rest runs;
// empty means go. Only the time, what comes next and three buttons. The words are drawn twice, light on the
// dark and dark on the colour, so the edge of the colour runs through them: it moves with transforms alone, on
// the UI thread. Tap the time to pause it; pull the screen down, tap the next set or the arrow for the workout under
// it, while the rest goes on.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { Easing, FadeIn, FadeOut, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { formatClock } from '../../domain/intervals';
import { nowMs, useStore } from '../../store';
import { alpha, colors, radius, type } from '../../theme';
import { settle } from '../cardTurn';
import { Icon } from '../Icon';
import { Button, Press, T } from '../ui';
import { useRestClock } from './restClock';

/** Words on the colour. */
const INK = '#04171B';
/** "Go" stays this long, in ms, unless tapped. */
const GO = 4000;
/** Room kept for a coach's tip over the buttons, so it never covers what comes next. */
const TIP = 200;

interface NextSet { chip: string; text: string; tint: string }

/** "Go" for a moment once a rest has run out by itself in sight; one skipped, paused, put aside or left long ago is simply over. */
function useGo(hidden: boolean) {
  const endsAt = useStore((s) => s.rest.endsAt);
  const was = useRef(endsAt);
  const [go, setGo] = useState(false);
  useEffect(() => {
    const before = was.current;
    was.current = endsAt;
    if (hidden || endsAt !== null || before === null || useStore.getState().rest.paused !== null || nowMs() < before - 150 || nowMs() > before + GO) { setGo(false); return; }
    setGo(true);
    const t = setTimeout(() => setGo(false), GO);
    return () => clearTimeout(t);
  }, [endsAt, hidden]);
  return [go, () => setGo(false)] as const;
}

/** `folded`: the workout is open over it. `children` stands above the buttons (a coach's tip). */
export function RestLevel({ name, next, folded, onFold, children }: { name: string; next: NextSet | null; folded: boolean; onFold: () => void; children?: ReactNode }) {
  const rest = useRestClock();
  const [go, endGo] = useGo(folded);
  const reduced = useReducedMotion();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const { pauseRest, resumeRest, addRest, stopRest } = useStore.getState();
  const down = useAnimatedStyle(() => ({ transform: [{ translateY: rest.f.get() * height }] }));
  const back = useAnimatedStyle(() => ({ transform: [{ translateY: -rest.f.get() * height }] }));
  const aside = () => { onFold(); endGo(); };
  // Pulled down it follows the finger; let go far or fast enough it leaves, else it goes back up.
  const pull = useSharedValue(0);
  useEffect(() => { if (!folded) pull.set(0); }, [folded, pull]);
  const drag = Gesture.Pan().withTestId('rest-pull').activeOffsetY(14).failOffsetY(-14).failOffsetX([-28, 28])
    .onUpdate((e) => pull.set(Math.max(0, e.translationY)))
    .onEnd((e) => {
      if (e.translationY > 120 || (e.velocityY > 600 && e.translationY > 24)) {
        scheduleOnRN(settle);
        if (reduced) scheduleOnRN(aside);
        else pull.set(withTiming(height, { duration: 220, easing: Easing.bezier(0.23, 1, 0.32, 1) }, (done) => { if (done) scheduleOnRN(aside); }));
      } else pull.set(reduced ? 0 : withSpring(0, { duration: 400, dampingRatio: 0.85, velocity: e.velocityY }));
    })
    .onFinalize((_, ended) => { if (!ended) pull.set(0); });
  const pulled = useAnimatedStyle(() => ({ transform: [{ translateY: pull.get() }], borderRadius: Math.min(radius.xl, pull.get() / 4) }));
  if (folded || (!rest.active && !go)) return null;

  const color = rest.final || go ? colors.lime : next?.tint ?? colors.cyan;
  const time = go ? 'Go' : formatClock(rest.left);
  const size = Math.min(time.length > 5 ? 84 : time.length > 4 ? 104 : 128, width * 0.33);
  const face = (ink: string, on: string) => {
    const soft = { color: ink, opacity: 0.62 };
    return (
      <View style={{ flex: 1, paddingTop: insets.top + 6, paddingBottom: Math.max(insets.bottom, 12) + 8, paddingHorizontal: 20 }}>
        <View style={{ height: 44, justifyContent: 'center' }}>
          <T v="headline" numberOfLines={1} style={{ color: ink, textAlign: 'center', marginHorizontal: 48 }}>{name}</T>
          <Press onPress={aside} label={go ? 'Back to the workout' : 'Back to the workout, the rest goes on'} hitSlop={8} style={[styles.round, { position: 'absolute', left: 0, top: 2, backgroundColor: on }]}><Icon name="chevron.down" size={18} color={ink} /></Press>
        </View>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 20, paddingBottom: children ? TIP : 0 }}>
          <Press onPress={go ? endGo : () => (rest.paused ? resumeRest() : pauseRest())} label={go ? 'Rest over' : rest.paused ? `${time} left, paused. Resume the rest` : `${time} left. Pause the rest`} style={{ alignItems: 'center' }}>
            <Text allowFontScaling={false} numberOfLines={1} style={{ ...type.num, fontSize: size, lineHeight: size * 1.08, fontWeight: '700', letterSpacing: size * -0.03, color: ink, opacity: rest.paused ? 0.45 : 1 }}>{time}</Text>
            {!go && <View style={{ height: 20, justifyContent: 'center', opacity: 0.55 }}><Icon name={rest.paused ? 'play.fill' : 'pause.fill'} size={15} color={ink} /></View>}
          </Press>
          {next && (
            <Press onPress={aside} label={`Next: ${next.chip}, ${next.text}. Change it`} hitSlop={10} style={{ alignItems: 'center', gap: 3, maxWidth: width - 40 }}>
              <T v="footnote" numberOfLines={1} style={soft}>Next · {next.chip}</T>
              <T numberOfLines={1} style={{ ...type.num, fontSize: 20, lineHeight: 26, fontWeight: '700', color: ink }}>{next.text}</T>
              {!go && <T v="footnote" style={soft}>tap to change</T>}
            </Press>
          )}
        </View>
        <View style={{ flexDirection: 'row', gap: 12, height: 58 }}>
          {go ? <Button kind="lime" title={next ? `Start ${next.chip.toLowerCase()}` : 'Continue'} style={{ flex: 1, height: 58, borderRadius: 29 }} onPress={endGo} /> : (
            <>
              <Press onPress={() => addRest(-15)} label="15 seconds less" style={[styles.side, { backgroundColor: on }]}><T style={[styles.act, { color: ink }]}>−15</T></Press>
              <Press onPress={stopRest} label="Skip rest" style={[styles.skip, { backgroundColor: on }]}><T style={[styles.act, { color: ink }]}>Skip rest</T></Press>
              <Press onPress={() => addRest(15)} label="15 seconds more" style={[styles.side, { backgroundColor: on }]}><T style={[styles.act, { color: ink }]}>+15</T></Press>
            </>
          )}
        </View>
      </View>
    );
  };
  return (
    <Animated.View entering={reduced ? undefined : FadeIn.duration(180)} exiting={reduced ? undefined : FadeOut.duration(180)} style={[StyleSheet.absoluteFill, { zIndex: 60 }]} accessibilityViewIsModal onAccessibilityEscape={aside}>
      <GestureDetector gesture={drag}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: colors.black, overflow: 'hidden' }, pulled]}>
      {face(colors.text, alpha('#FFFFFF', 0.1))}
      {!go && (
        <Animated.View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.colour, { height, backgroundColor: color }, down]}>
          <Animated.View style={[{ height }, back]}>{face(INK, alpha(INK, 0.12))}</Animated.View>
        </Animated.View>
      )}
      {children && <View style={{ position: 'absolute', left: 0, right: 0, bottom: Math.max(insets.bottom, 12) + 74 }}>{children}</View>}
      </Animated.View>
      </GestureDetector>
    </Animated.View>
  );
}

/** The rest still running while the workout is open over it: its time, and the way back to it. */
export function RestButton({ onPress }: { onPress: () => void }) {
  const rest = useRestClock();
  if (!rest.active) return null;
  return <Button kind="secondary" title={formatClock(rest.left)} icon="timer" onPress={onPress} />;
}

const styles = StyleSheet.create({
  colour: { position: 'absolute', left: 0, right: 0, top: 0, overflow: 'hidden' },
  round: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  side: { width: 58, height: 58, borderRadius: 29, alignItems: 'center', justifyContent: 'center' },
  skip: { flex: 1, height: 58, borderRadius: 29, alignItems: 'center', justifyContent: 'center' },
  act: { ...type.num, fontSize: 17, fontWeight: '700' },
});
